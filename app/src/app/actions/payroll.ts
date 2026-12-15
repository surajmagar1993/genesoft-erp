"use server"

import { patchTenantSettings } from "@/lib/tenant-settings-lock"
import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { postToLedger } from "@/lib/ledger"
import { logTenantAudit } from "@/lib/tenant-audit"
import { getTenantTaxContext } from "@/lib/tenant-tax"
import { toActionResult, type ActionResult } from "@/lib/action-result"
import { ESI_GROSS_LIMIT, getPfWageCeiling, pfWage } from "@/lib/payroll-rules"
import { cappedEarnings, paydaySuperDue, superCapFor, superFor, superGuaranteeRate, superStatus, type SuperStatus } from "@/lib/australia-payroll"
import { parseLeaveDate } from "@/lib/leave-days"
import { workCalendar } from "@/lib/leave-types"
import { getCurrentUser } from "@/lib/current-user"
import { businessToday } from "@/lib/attendance"
import { assertOpenPeriod } from "@/lib/period-lock"
import { formSalaryDay, recordSalaryRevision, salaryInForce } from "@/lib/salary"
import { countLeaveDays, isWorkingDay } from "@/lib/leave-days"
import { getTenantAdminId, getTenantManagerId } from "@/lib/get-tenant-id"
import { assertTenantRefs } from "@/lib/tenant-refs"
import { createClient } from "@/lib/supabase/server"
import { revalidatePath } from "next/cache"
import {
    PayrollRunStatus,
    PayslipStatus
} from "@prisma/client"

/** Module access checked by the tenant helpers (src/lib/access.ts) */
const MODULE = "payroll" as const

export interface SalaryStructureRecord {
    id: string
    name: string
    code: string
    description: string | null
    isActive: boolean
    basicPercentage: number
    hraPercentage: number
    conveyanceMonthly: number
    medicalMonthly: number
    specialAllowancePct: number
    pfEmployeeRate: number
    pfEmployerRate: number
    esiEmployeeRate: number
    esiEmployerRate: number
    professionalTax: number
    tdsPercentage: number
    employeeCount?: number
    createdAt: Date
}

export interface PayrollRunRecord {
    id: string
    runNumber: string
    periodMonth: number
    periodYear: number
    payDate: Date
    status: PayrollRunStatus
    employeeCount: number
    totalGross: number
    totalDeductions: number
    totalNetPay: number
    paymentMethod: string | null
    paymentReference: string | null
    notes: string | null
    approvedAt: Date | null
    paidAt: Date | null
    createdAt: Date
    /** Australia: the run's employer super, the day the funds must have it (payday super) and when they did */
    superTotal: number
    superDueOn: string | null
    superReceivedOn: string | null
    superStatus: SuperStatus
}

export interface PayslipRecord {
    id: string
    payrollRunId: string
    employeeId: string
    employeeName: string
    employeeNumber: string
    departmentName: string | null
    designationTitle: string | null
    slipNumber: string
    periodMonth: number
    periodYear: number
    status: PayslipStatus
    workingDays: number
    presentDays: number
    paidLeaveDays: number
    unpaidLeaveDays: number
    basicSalary: number
    hra: number
    conveyance: number
    medical: number
    specialAllowance: number
    bonus: number
    totalGross: number
    pfEmployee: number
    esiEmployee: number
    professionalTax: number
    tdsDeduction: number
    unpaidLeaveDeduction: number
    otherDeductions: number
    totalDeductions: number
    netSalary: number
    /** Australia: employer super guarantee on this payslip (not deducted from pay) */
    superRate: number
    superAmount: number
    bankName: string | null
    bankAccountNumber: string | null
    bankIfsc: string | null
    paymentDate: Date | null
    paymentMethod: string | null
    transactionRef: string | null
}

export interface PayrollOverviewData {
    telemetry: {
        totalMonthlyPayroll: number
        staffOnPayroll: number
        pendingApprovals: number
        totalDisbursedYTD: number
    }
    payRuns: PayrollRunRecord[]
    recentPayslips: PayslipRecord[]
    salaryStructures: SalaryStructureRecord[]
    /** PF is worked out on basic up to this amount (0 = full basic) */
    pfWageCeiling: number
    /** Indian payroll parts (HRA, conveyance, medical, PF, ESI, Professional Tax) are shown only in India */
    isIndia: boolean
    /** Super guarantee and payday super are shown only in Australia */
    isAustralia: boolean
    activeEmployees: {
        id: string
        displayName: string
        employeeNumber: string
        departmentName: string | null
        designationTitle: string | null
        basicSalary: number | null
        currencyCode: string
        salaryStructureId: string | null
    }[]
}

/**
 * Get unified payroll overview telemetry, runs, payslips, and templates
 */
/**
 * Salary structure defaults by country. India gets the usual statutory
 * components (PF 12%, ESI 0.75% / 3.25%, Professional Tax, HRA, conveyance,
 * medical). Elsewhere they start at zero: basic + allowance only, and the
 * business adds its own deductions.
 */
async function salaryDefaults(tenantId: string) {
    const ctx = await getTenantTaxContext(tenantId)
    if (ctx.regime.mode === "IN_GST") {
        return {
            basicPercentage: 50, hraPercentage: 20, conveyanceMonthly: 1600, medicalMonthly: 1250, specialAllowancePct: 15,
            pfEmployeeRate: 12, pfEmployerRate: 12, esiEmployeeRate: 0.75, esiEmployerRate: 3.25, professionalTax: 200, tdsPercentage: 0,
        }
    }
    return {
        basicPercentage: 100, hraPercentage: 0, conveyanceMonthly: 0, medicalMonthly: 0, specialAllowancePct: 0,
        pfEmployeeRate: 0, pfEmployerRate: 0, esiEmployeeRate: 0, esiEmployerRate: 0, professionalTax: 0, tdsPercentage: 0,
    }
}

export async function getPayrollOverview(month?: number, year?: number): Promise<PayrollOverviewData> {
    const tenantId = await getTenantManagerId(MODULE)
    const now = new Date()
    const targetMonth = month || (now.getMonth() + 1)
    const targetYear = year || now.getFullYear()

    const [payRunsRaw, structuresRaw, payslipsRaw, employeesRaw] = await Promise.all([
        prisma.payrollRun.findMany({
            where: { tenantId },
            orderBy: [{ periodYear: "desc" }, { periodMonth: "desc" }],
            take: 20
        }),
        prisma.salaryStructure.findMany({
            where: { tenantId },
            include: {
                _count: { select: { employees: true } }
            },
            orderBy: { createdAt: "asc" }
        }),
        prisma.payslip.findMany({
            where: { tenantId },
            include: {
                employee: {
                    include: {
                        department: true,
                        designation: true
                    }
                }
            },
            orderBy: { createdAt: "desc" },
            take: 50
        }),
        prisma.employee.findMany({
            // Everyone still employed (Active, Probation, On leave): their pay follows leave and attendance
            where: { tenantId, status: { notIn: ["RESIGNED", "TERMINATED"] } },
            include: {
                department: true,
                designation: true
            },
            orderBy: { displayName: "asc" }
        })
    ])

    // Australia: each run's super, due 7 business days after payday (Monday to Friday, not the business's holidays)
    const regime = (await getTenantTaxContext(tenantId)).regime
    const isAustralia = regime.countryCode === "AU"
    const superTotals = new Map<string, number>()
    let holidays = new Set<string>()
    if (isAustralia && payRunsRaw.length) {
        const sums = await prisma.payslip.groupBy({ by: ["payrollRunId"], where: { tenantId, payrollRunId: { in: payRunsRaw.map((r) => r.id) } }, _sum: { superAmount: true } })
        for (const x of sums) superTotals.set(x.payrollRunId, Number(x._sum.superAmount ?? 0))
        const first = new Date(Math.min(...payRunsRaw.map((r) => r.payDate.getTime())))
        const last = new Date(Math.max(...payRunsRaw.map((r) => r.payDate.getTime())) + 30 * 86_400_000)
        holidays = new Set((await prisma.holiday.findMany({ where: { tenantId, isOptional: false, date: { gte: first, lte: last } }, select: { date: true } })).map((h) => h.date.toISOString().slice(0, 10)))
    }
    const { today } = await businessToday(tenantId)

    // Format pay runs
    const payRuns: PayrollRunRecord[] = (payRunsRaw).map((r) => {
        const superTotal = superTotals.get(r.id) ?? 0
        const superDueOn = isAustralia ? paydaySuperDue(r.payDate.toISOString().slice(0, 10), holidays) : null
        const superReceivedOn = r.superReceivedOn ? r.superReceivedOn.toISOString().slice(0, 10) : null
        return {
        id: r.id,
        runNumber: r.runNumber,
        periodMonth: r.periodMonth,
        periodYear: r.periodYear,
        payDate: r.payDate,
        status: r.status,
        employeeCount: r.employeeCount,
        totalGross: Number(r.totalGross),
        totalDeductions: Number(r.totalDeductions),
        totalNetPay: Number(r.totalNetPay),
        paymentMethod: r.paymentMethod,
        paymentReference: r.paymentReference,
        notes: r.notes,
        approvedAt: r.approvedAt,
        superTotal,
        superDueOn,
        superReceivedOn,
        superStatus: superDueOn ? superStatus(superTotal, superDueOn, superReceivedOn, today) : "NONE",
        paidAt: r.paidAt,
        createdAt: r.createdAt
    }})

    // Format structures
    const salaryStructures: SalaryStructureRecord[] = (structuresRaw).map((s) => ({
        id: s.id,
        name: s.name,
        code: s.code,
        description: s.description,
        isActive: s.isActive,
        basicPercentage: Number(s.basicPercentage),
        hraPercentage: Number(s.hraPercentage),
        conveyanceMonthly: Number(s.conveyanceMonthly),
        medicalMonthly: Number(s.medicalMonthly),
        specialAllowancePct: Number(s.specialAllowancePct),
        pfEmployeeRate: Number(s.pfEmployeeRate),
        pfEmployerRate: Number(s.pfEmployerRate),
        esiEmployeeRate: Number(s.esiEmployeeRate),
        esiEmployerRate: Number(s.esiEmployerRate),
        professionalTax: Number(s.professionalTax),
        tdsPercentage: Number(s.tdsPercentage),
        employeeCount: s._count.employees,
        createdAt: s.createdAt
    }))

    // Format payslips
    const recentPayslips: PayslipRecord[] = (payslipsRaw).map((p) => ({
        id: p.id,
        payrollRunId: p.payrollRunId,
        employeeId: p.employeeId,
        employeeName: p.employee.displayName,
        employeeNumber: p.employee.employeeNumber,
        departmentName: p.employee.department?.name || null,
        designationTitle: p.employee.designation?.title || null,
        slipNumber: p.slipNumber,
        periodMonth: p.periodMonth,
        periodYear: p.periodYear,
        status: p.status,
        workingDays: p.workingDays,
        presentDays: Number(p.presentDays),
        paidLeaveDays: Number(p.paidLeaveDays),
        unpaidLeaveDays: Number(p.unpaidLeaveDays),
        basicSalary: Number(p.basicSalary),
        hra: Number(p.hra),
        conveyance: Number(p.conveyance),
        medical: Number(p.medical),
        specialAllowance: Number(p.specialAllowance),
        bonus: Number(p.bonus),
        totalGross: Number(p.totalGross),
        pfEmployee: Number(p.pfEmployee),
        esiEmployee: Number(p.esiEmployee),
        professionalTax: Number(p.professionalTax),
        tdsDeduction: Number(p.tdsDeduction),
        unpaidLeaveDeduction: Number(p.unpaidLeaveDeduction),
        otherDeductions: Number(p.otherDeductions),
        totalDeductions: Number(p.totalDeductions),
        netSalary: Number(p.netSalary),
        superRate: Number(p.superRate),
        superAmount: Number(p.superAmount),
        bankName: p.bankName,
        // only the last 4 digits reach the browser (the payslip shows no more)
        bankAccountNumber: p.bankAccountNumber ? `••••${p.bankAccountNumber.slice(-4)}` : null,
        bankIfsc: p.bankIfsc,
        paymentDate: p.paymentDate,
        paymentMethod: p.paymentMethod,
        transactionRef: p.transactionRef
    }))

    // Telemetry calculations
    const latestPayRun = payRuns.find(r => r.periodMonth === targetMonth && r.periodYear === targetYear) || payRuns[0]
    const totalMonthlyPayroll = latestPayRun ? latestPayRun.totalNetPay : 0
    const pendingApprovals = payRuns.filter(r => r.status === "DRAFT").length
    const totalDisbursedYTD = payRuns
        .filter(r => r.periodYear === targetYear && (r.status === "PAID" || r.status === "PROCESSED"))
        .reduce((sum, r) => sum + r.totalNetPay, 0)

    return {
        telemetry: {
            totalMonthlyPayroll,
            staffOnPayroll: employeesRaw.length,
            pendingApprovals,
            totalDisbursedYTD
        },
        payRuns,
        recentPayslips,
        salaryStructures,
        pfWageCeiling: await getPfWageCeiling(tenantId),
        isIndia: regime.mode === "IN_GST",
        isAustralia,
        activeEmployees: (employeesRaw).map((e) => ({
            id: e.id,
            displayName: e.displayName,
            employeeNumber: e.employeeNumber,
            departmentName: e.department?.name || null,
            designationTitle: e.designation?.title || null,
            basicSalary: e.basicSalary ? Number(e.basicSalary) : null,
            currencyCode: e.currencyCode,
            salaryStructureId: e.salaryStructureId
        }))
    }
}

/**
 * Create a new salary structure template
 */
export async function createSalaryStructure(data: {
    name: string
    code: string
    description?: string
    basicPercentage?: number
    hraPercentage?: number
    conveyanceMonthly?: number
    medicalMonthly?: number
    specialAllowancePct?: number
    pfEmployeeRate?: number
    pfEmployerRate?: number
    esiEmployeeRate?: number
    esiEmployerRate?: number
    professionalTax?: number
    tdsPercentage?: number
}) {
    const tenantId = await getTenantManagerId(MODULE)
    const defaults = await salaryDefaults(tenantId)
    // HRA, conveyance, medical, PF, ESI and Professional Tax are Indian: outside India they stay at zero, whatever the form sent
    if ((await getTenantTaxContext(tenantId)).regime.mode !== "IN_GST") {
        data = { ...data, hraPercentage: undefined, conveyanceMonthly: undefined, medicalMonthly: undefined, pfEmployeeRate: undefined, pfEmployerRate: undefined, esiEmployeeRate: undefined, esiEmployerRate: undefined, professionalTax: undefined }
    }

    const structure = await prisma.salaryStructure.create({
        data: {
            tenantId,
            name: data.name,
            code: data.code.toUpperCase(),
            description: data.description,
            basicPercentage: data.basicPercentage ?? defaults.basicPercentage,
            hraPercentage: data.hraPercentage ?? defaults.hraPercentage,
            conveyanceMonthly: data.conveyanceMonthly ?? defaults.conveyanceMonthly,
            medicalMonthly: data.medicalMonthly ?? defaults.medicalMonthly,
            specialAllowancePct: data.specialAllowancePct ?? defaults.specialAllowancePct,
            pfEmployeeRate: data.pfEmployeeRate ?? defaults.pfEmployeeRate,
            pfEmployerRate: data.pfEmployerRate ?? defaults.pfEmployerRate,
            esiEmployeeRate: data.esiEmployeeRate ?? defaults.esiEmployeeRate,
            esiEmployerRate: data.esiEmployerRate ?? defaults.esiEmployerRate,
            professionalTax: data.professionalTax ?? defaults.professionalTax,
            tdsPercentage: data.tdsPercentage ?? defaults.tdsPercentage
        }
    })

    revalidatePath("/hr")
    return { success: true, structure }
}

/**
 * Assign employee to a salary structure and set monthly compensation
 */
export async function assignEmployeeSalary(employeeId: string, salaryStructureId: string, basicSalary?: number) {
    const tenantId = await getTenantManagerId(MODULE)
    await assertTenantRefs(tenantId, { employee: employeeId, salaryStructure: salaryStructureId })

    const today = (await businessToday(tenantId)).today
    const user = await getCurrentUser()
    const changed = await prisma.$transaction(async (tx) => {
        const before = await tx.employee.findFirstOrThrow({ where: { id: employeeId, tenantId }, select: { basicSalary: true, joiningDate: true } })
        await tx.employee.update({ where: { id: employeeId, tenantId }, data: { salaryStructureId } })
        if (basicSalary !== undefined && Number(basicSalary) > 0 && Number(basicSalary) !== Number(before.basicSalary)) {
            const effectiveDate = await formSalaryDay(tx, tenantId, employeeId, before.joiningDate, today)
            await recordSalaryRevision(tx, { tenantId, employeeId, effectiveDate, monthlySalary: Number(basicSalary), reason: "Changed in payroll", createdBy: user?.id ?? null, today })
            return true
        }
        return false
    })
    if (changed) await logTenantAudit(tenantId, "SALARY_REVISED", { target: { type: "employee", id: employeeId }, metadata: { via: "payroll" } })

    revalidatePath("/hr")
    return { success: true }
}

/**
 * Generate monthly pay run with automated attendance and leave sync
 */
async function _generatePayRun(
    periodMonth: number,
    periodYear: number,
    payDateString: string,
    notes?: string
) {
    const tenantId = await getTenantManagerId(MODULE)
    if (!Number.isInteger(periodMonth) || periodMonth < 1 || periodMonth > 12) throw new Error("Choose a month from 1 to 12")
    if (!Number.isInteger(periodYear) || periodYear < 2000 || periodYear > 2100) throw new Error("Enter a valid year")
    const payDate = new Date(payDateString)
    if (Number.isNaN(payDate.getTime())) throw new Error("Enter a valid pay date")
    // The month's pay is booked on its last day
    await assertOpenPeriod(tenantId, new Date(Date.UTC(periodYear, periodMonth, 0)))

    // Check if a run already exists for this period
    const existing = await prisma.payrollRun.findUnique({
        where: {
            tenantId_periodYear_periodMonth: {
                tenantId,
                periodYear,
                periodMonth
            }
        }
    })

    if (existing && existing.status !== "DRAFT") {
        throw new Error(`A finalized pay run (${existing.runNumber}) already exists for ${periodMonth}/${periodYear}. Cannot overwrite.`)
    }

    // Days in target month (e.g., 28, 30, 31)
    const daysInMonth = new Date(periodYear, periodMonth, 0).getDate()
    const runNumber = `PAYRUN-${periodYear}-${String(periodMonth).padStart(2, "0")}`

    // Fetch active employees
    const employees = await prisma.employee.findMany({
        // Everyone still employed (Active, Probation, On leave: pay follows their leave and attendance), and people
        // who left during or after this month (paid up to their last working day)
        where: { tenantId, OR: [{ status: { notIn: ["RESIGNED", "TERMINATED"] } }, { status: { in: ["RESIGNED", "TERMINATED"] }, exitDate: { gte: new Date(Date.UTC(periodYear, periodMonth - 1, 1)) } }] },
        include: {
            salaryStructure: true,
            // Attendance and leave dates are calendar days at UTC midnight: the month's days the same way
            attendances: {
                where: {
                    date: {
                        gte: new Date(Date.UTC(periodYear, periodMonth - 1, 1)),
                        lt: new Date(Date.UTC(periodYear, periodMonth, 1))
                    }
                }
            },
            leaves: {
                where: {
                    status: "APPROVED",
                    startDate: {
                        lt: new Date(Date.UTC(periodYear, periodMonth, 1))
                    },
                    endDate: {
                        gte: new Date(Date.UTC(periodYear, periodMonth - 1, 1))
                    }
                },

            }
        }
    })

    if (employees.length === 0) {
        throw new Error("No active employees found to generate payroll.")
    }
    // Each month is paid at the salary in force on its last day (salary history, Phase 5 Step 3)
    const monthEnd = new Date(Date.UTC(periodYear, periodMonth, 0)).toISOString().slice(0, 10)
    const inForce = await salaryInForce(prisma, tenantId, employees.map((e) => e.id), monthEnd)
    // Someone with no salary history at all (added outside the app's forms) is paid their saved salary
    const withHistory = new Set((await prisma.salaryRevision.findMany({ where: { tenantId, employeeId: { in: employees.map((e) => e.id) } }, distinct: ["employeeId"], select: { employeeId: true } })).map((r) => r.employeeId))
    const salaries = new Map(employees.map((e) => [e.id, inForce.get(e.id) ?? (withHistory.has(e.id) ? 0 : Number(e.basicSalary ?? 0))]))
    // Never invent a salary: everyone on the run needs one
    const missingSalary = employees.filter((e) => !((salaries.get(e.id) ?? 0) > 0) && !(e.joiningDate && e.joiningDate.toISOString().slice(0, 10) > monthEnd))
    if (missingSalary.length > 0) {
        const names = missingSalary.slice(0, 5).map((e: { displayName: string }) => e.displayName).join(", ")
        throw new Error(`Set a monthly salary for ${names}${missingSalary.length > 5 ? ` and ${missingSalary.length - 5} more` : ""} before running payroll.`)
    }

    // Default corporate structure fallback if employee doesn't have one assigned
    let defaultStructure = await prisma.salaryStructure.findFirst({
        where: { tenantId, isActive: true }
    })

    if (!defaultStructure) {
        defaultStructure = await prisma.salaryStructure.create({
            data: {
                tenantId,
                name: "Standard Corporate Structure",
                code: "SAL-STD",
                description: "Standard compensation template",
                ...(await salaryDefaults(tenantId))
            }
        })
    }

    const pfCeiling = await getPfWageCeiling(tenantId)
    // Australia only: the employer's super guarantee on each payslip, at the rate for the month
    const payrollRegime = (await getTenantTaxContext(tenantId)).regime
    const superRate = payrollRegime.countryCode === "AU" ? superGuaranteeRate(monthEnd) : 0
    // HRA, conveyance, medical, PF, ESI and Professional Tax are Indian: never applied elsewhere, whatever a structure holds
    const india = payrollRegime.mode === "IN_GST"
    // Australia: earnings already counted towards the maximum super contribution base this year (quarter before July 2026)
    const superCap = superRate ? superCapFor(periodYear, periodMonth) : null
    const earlierEarnings = new Map<string, number>()
    if (superCap && superCap.months.length > 1) {
        const earlier = await prisma.payslip.findMany({
            where: { tenantId, employeeId: { in: employees.map((e) => e.id) }, OR: superCap.months.slice(0, -1).map(([y, m]) => ({ periodYear: y, periodMonth: m })) },
            select: { employeeId: true, totalGross: true, unpaidLeaveDeduction: true },
        })
        for (const p of earlier) earlierEarnings.set(p.employeeId, (earlierEarnings.get(p.employeeId) ?? 0) + Number(p.totalGross) - Number(p.unpaidLeaveDeduction))
    }
    // The business's weekends and holidays over all these leaves, so a leave crossing month-end is split by working days
    // The month's weekends and holidays (marked absences on them aren't docked)
    const calendarAll = await workCalendar(tenantId, new Date(Date.UTC(periodYear, periodMonth - 1, 1)), new Date(Date.UTC(periodYear, periodMonth - 1, daysInMonth)))
    const allLeaves = employees.flatMap((e) => e.leaves)
    const calendar = allLeaves.length
        ? await workCalendar(tenantId, new Date(Math.min(...allLeaves.map((l) => l.startDate.getTime()))), new Date(Math.max(...allLeaves.map((l) => l.endDate.getTime()))))
        : undefined
    let totalGrossAccum = 0
    let totalDeductionsAccum = 0
    let totalNetPayAccum = 0

    const payslipsData: Omit<Prisma.PayslipUncheckedCreateInput, "tenantId" | "payrollRunId">[] = []

    for (let i = 0; i < employees.length; i++) {
        const emp = employees[i]
        const structure = emp.salaryStructure || defaultStructure

        // Monthly gross salary in force at the month's end (never a default)
        const monthlyCtc = salaries.get(emp.id) ?? 0

        // Attendance & Leave calculations
        // Not yet joined in this month: not on this pay run
        if (emp.joiningDate && emp.joiningDate.toISOString().slice(0, 10) > new Date(Date.UTC(periodYear, periodMonth - 1, daysInMonth)).toISOString().slice(0, 10)) continue
        const attendances = emp.attendances
        const approvedLeaves = emp.leaves

        let presentDays = daysInMonth
        let paidLeaveDays = 0
        let unpaidLeaveDays = 0

        if (attendances.length > 0) {
            let actualPresent = 0
            attendances.forEach((att) => {
                if (att.status === "PRESENT" || att.status === "LATE") actualPresent += 1
                else if (att.status === "HALF_DAY") actualPresent += 0.5
            })
            presentDays = actualPresent
        }

        // Leave days that fall in this month (a leave crossing month-end is split between the months)
        const DAY_MS = 86_400_000
        const monthStartUtc = new Date(Date.UTC(periodYear, periodMonth - 1, 1))
        const monthEndUtc = new Date(Date.UTC(periodYear, periodMonth - 1, daysInMonth))
        const dayKey = (d: Date) => d.toISOString().slice(0, 10)
        const leaveDays = new Set<string>()
        approvedLeaves.forEach((lv) => {
            const total = Number(lv.days) || 1
            const start = new Date(lv.startDate)
            const end = new Date(lv.endDate)
            // Leave dates are calendar days at UTC midnight: compare with the month's days the same way
            const from = start > monthStartUtc ? start : monthStartUtc
            const to = end < monthEndUtc ? end : monthEndUtc
            for (let d = new Date(from); d <= to; d = new Date(d.getTime() + DAY_MS)) leaveDays.add(dayKey(d))
            // This month's share of the leave's saved days, by working days (weekends and holidays aren't leave)
            // A leave saved before its days became weekends or holidays still counts: then share by calendar days
            const byWorkDays = countLeaveDays(start, end, false, calendar) > 0
            const span = countLeaveDays(start, end, false, byWorkDays ? calendar : undefined)
            const overlap = from <= to ? countLeaveDays(from, to, false, byWorkDays ? calendar : undefined) : 0
            const days = span ? Math.round(total * Math.min(1, overlap / span) * 2) / 2 : 0
            // Paid or unpaid as approved: the marker comes from the leave type when the request is made and follows
            // type changes until approval, so editing a type later doesn't change leave already approved
            if (lv.type === "UNPAID") {
                unpaidLeaveDays += days
            } else {
                paidLeaveDays += days
            }
        })

        // Absences marked in attendance (not covered by an approved leave) are unpaid days. Days nobody recorded
        // aren't: a business that doesn't track attendance isn't docked for it
        let absentDays = 0
        const joinedDay = emp.joiningDate ? emp.joiningDate.toISOString().slice(0, 10) : ""
        const leftDay = emp.exitDate && (emp.status === "RESIGNED" || emp.status === "TERMINATED") ? emp.exitDate.toISOString().slice(0, 10) : ""
        attendances.forEach((att: { date: Date; status: string }) => {
            const key = dayKey(new Date(att.date))
            // Covered by leave, before joining or after leaving (counted below) or not a working day: not docked
            if (leaveDays.has(key) || key < joinedDay || (leftDay && key > leftDay) || !isWorkingDay(new Date(`${key}T00:00:00Z`), calendarAll)) return
            if (att.status === "ABSENT") absentDays += 1
            else if (att.status === "HALF_DAY") absentDays += 0.5
        })
        unpaidLeaveDays += absentDays

        // Joined during this month: the days before joining aren't paid
        const joined = emp.joiningDate ? new Date(`${emp.joiningDate.toISOString().slice(0, 10)}T00:00:00Z`) : null
        if (joined && joined > monthStartUtc && joined <= monthEndUtc) {
            const before = Math.round((joined.getTime() - monthStartUtc.getTime()) / DAY_MS)
            unpaidLeaveDays += before
            // No attendance recorded: present from the joining day, not the whole month
            if (attendances.length === 0) presentDays = Math.max(0, presentDays - before)
        }
        // Left during this month: the days after the last working day aren't paid
        const left = leftDay ? new Date(`${leftDay}T00:00:00Z`) : null
        if (left && left >= monthStartUtc && left < monthEndUtc) {
            const after = Math.round((monthEndUtc.getTime() - left.getTime()) / DAY_MS)
            unpaidLeaveDays += after
            if (attendances.length === 0) presentDays = Math.max(0, presentDays - after)
        }
        // Never more unpaid days than the month has
        unpaidLeaveDays = Math.min(unpaidLeaveDays, daysInMonth)

        // Working days count
        const workingDays = daysInMonth

        // Proration factor for unpaid leaves
        const dailyRate = monthlyCtc / workingDays
        const unpaidLeaveDeduction = Math.round(unpaidLeaveDays * dailyRate)

        // Earnings
        const basicSalary = Math.round(monthlyCtc * (Number(structure.basicPercentage) / 100))
        const hra = india ? Math.round(monthlyCtc * (Number(structure.hraPercentage) / 100)) : 0
        const conveyance = india ? Number(structure.conveyanceMonthly) : 0
        const medical = india ? Number(structure.medicalMonthly) : 0
        const specialAllowance = Math.max(0, Math.round(monthlyCtc - (basicSalary + hra + conveyance + medical)))
        const bonus = 0
        const totalGross = basicSalary + hra + conveyance + medical + specialAllowance + bonus

        // Deductions
        // PF on basic up to the PF wage ceiling (Settings; 0 = full basic)
        const pfEmployee = !india ? 0 : Math.round(pfWage(basicSalary, pfCeiling) * (Number(structure.pfEmployeeRate) / 100))
        // ESI applicable if gross <= 21,000 INR
        const esiEmployee = india && totalGross <= ESI_GROSS_LIMIT ? Math.round(totalGross * (Number(structure.esiEmployeeRate) / 100)) : 0
        const professionalTax = india ? Number(structure.professionalTax) : 0
        const tdsDeduction = Math.round(totalGross * (Number(structure.tdsPercentage) / 100))
        const otherDeductions = 0

        const totalDeductions = pfEmployee + esiEmployee + professionalTax + tdsDeduction + unpaidLeaveDeduction + otherDeductions
        const netSalary = Math.max(0, totalGross - totalDeductions)

        // Super on the earnings actually paid this month (gross less unpaid days), on top of pay
        const superAmount = superCap ? superFor(cappedEarnings(totalGross - unpaidLeaveDeduction, earlierEarnings.get(emp.id) ?? 0, superCap.base), superRate) : 0

        totalGrossAccum += totalGross
        totalDeductionsAccum += totalDeductions
        totalNetPayAccum += netSalary

        // Extract employee bank details snapshot
        const bank = ((emp.bankDetails ?? {}) as { bankName?: string; accountNumber?: string; ifscRoutingCode?: string })

        const slipNumber = `SLIP-${periodYear}${String(periodMonth).padStart(2, "0")}-${String(i + 1).padStart(3, "0")}`

        payslipsData.push({
            employeeId: emp.id,
            slipNumber,
            periodMonth,
            periodYear,
            status: "DRAFT",
            workingDays,
            presentDays,
            paidLeaveDays,
            unpaidLeaveDays,
            basicSalary,
            hra,
            conveyance,
            medical,
            specialAllowance,
            bonus,
            totalGross,
            pfEmployee,
            esiEmployee,
            professionalTax,
            tdsDeduction,
            unpaidLeaveDeduction,
            otherDeductions,
            totalDeductions,
            netSalary,
            superRate,
            superAmount,
            bankName: bank.bankName || null,
            bankAccountNumber: bank.accountNumber || null,
            bankIfsc: bank.ifscRoutingCode || null,
            paymentDate: payDate,
            paymentMethod: "DIRECT_DEPOSIT"
        })
    }

    // Execute in transaction
    const result = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        // If a draft exists, remove its old payslips
        if (existing && existing.status === "DRAFT") {
            await tx.payslip.deleteMany({
                where: { payrollRunId: existing.id }
            })
            await tx.payrollRun.delete({
                where: { id: existing.id }
            })
        }

        const run = await tx.payrollRun.create({
            data: {
                tenantId,
                runNumber,
                periodMonth,
                periodYear,
                payDate,
                status: "DRAFT",
                employeeCount: payslipsData.length,
                totalGross: totalGrossAccum,
                totalDeductions: totalDeductionsAccum,
                totalNetPay: totalNetPayAccum,
                paymentMethod: "DIRECT_DEPOSIT",
                notes
            }
        })

        // Create individual payslips
        for (const slip of payslipsData) {
            await tx.payslip.create({
                data: {
                    ...slip,
                    tenantId,
                    payrollRunId: run.id
                }
            })
        }

        return run
    })

    revalidatePath("/hr")
    return { success: true, payRunId: result.id, runNumber: result.runNumber }
}

/**
 * Approve a draft pay run
 */
async function _approvePayRun(payRunId: string) {
    const tenantId = await getTenantManagerId(MODULE)
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    const run = await prisma.payrollRun.findUnique({
        where: { id: payRunId, tenantId }
    })

    if (!run) throw new Error("Payroll run not found")
    if (run.status !== "DRAFT") throw new Error("Only draft pay runs can be approved")
    await assertOpenPeriod(tenantId, new Date(Date.UTC(run.periodYear, run.periodMonth, 0)))

    // Only a run that is still a draft changes: two approvals at once can't both go through
    const changed = await prisma.payrollRun.updateMany({
        where: { id: payRunId, tenantId, status: "DRAFT" },
        data: {
            status: "APPROVED",
            approvedAt: new Date(),
            approvedById: user?.id || null
        }
    })
    if (changed.count !== 1) throw new Error("This pay run has already been approved")
    const updated = await prisma.payrollRun.findFirstOrThrow({ where: { id: payRunId, tenantId } })

    await postToLedger(tenantId, { kind: "payrollRun", id: payRunId })
    revalidatePath("/hr")
    await logTenantAudit(tenantId, "PAYROLL_RUN_APPROVED", { target: { type: "PAYROLL_RUN", id: payRunId }, metadata: { runNumber: run.runNumber } })
    return { success: true, run: updated }
}

/**
 * Disburse / mark pay run as PAID
 */
async function _processPayRun(
    payRunId: string,
    paymentMethod: string = "DIRECT_DEPOSIT",
    paymentReference?: string
) {
    const tenantId = await getTenantManagerId(MODULE)

    const run = await prisma.payrollRun.findUnique({
        where: { id: payRunId, tenantId },
        include: { payslips: true }
    })

    if (!run) throw new Error("Payroll run not found")
    if (run.status === "PAID") throw new Error("This pay run has already been paid")
    if (run.status !== "APPROVED") throw new Error("Approve the pay run before marking it paid")
    await assertOpenPeriod(tenantId, new Date()) // the payment is booked today

    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        // Only an approved, unpaid run is paid (a second click or a second person changes nothing)
        const changed = await tx.payrollRun.updateMany({
            where: { id: payRunId, tenantId, status: "APPROVED" },
            data: {
                status: "PAID",
                paidAt: new Date(),
                paymentMethod: String(paymentMethod || "DIRECT_DEPOSIT").slice(0, 50),
                paymentReference: paymentReference ? String(paymentReference).slice(0, 200) : null
            }
        })
        if (changed.count !== 1) throw new Error("This pay run has already been paid")

        // Update all payslips
        await tx.payslip.updateMany({
            where: { payrollRunId: payRunId },
            data: {
                status: "PAID",
                paymentDate: new Date(),
                paymentMethod,
                transactionRef: paymentReference
            }
        })
    })

    await postToLedger(tenantId, { kind: "payrollRun", id: payRunId })
    revalidatePath("/hr")
    await logTenantAudit(tenantId, "PAYROLL_RUN_PAID", { target: { type: "PAYROLL_RUN", id: payRunId }, metadata: { runNumber: run.runNumber } })
    return { success: true }
}

/**
 * Delete a draft pay run
 */
async function _deletePayRun(payRunId: string) {
    const tenantId = await getTenantManagerId(MODULE)

    const run = await prisma.payrollRun.findUnique({
        where: { id: payRunId, tenantId }
    })

    if (!run) throw new Error("Payroll run not found")
    if (run.status !== "DRAFT") throw new Error("Only draft pay runs can be deleted")
    await assertOpenPeriod(tenantId, new Date(Date.UTC(run.periodYear, run.periodMonth, 0)))

    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        await tx.payslip.deleteMany({
            where: { payrollRunId: payRunId }
        })
        await tx.payrollRun.delete({
            where: { id: payRunId }
        })
    })

    revalidatePath("/hr")
    await logTenantAudit(tenantId, "PAYROLL_RUN_DELETED", { target: { type: "PAYROLL_RUN", id: payRunId }, metadata: { runNumber: run.runNumber } })
    return { success: true }
}

/**
 * Fetch detailed payslip document with organization letterhead details
 */
export async function getPayslipDetails(payslipId: string) {
    const tenantId = await getTenantManagerId(MODULE)

    const [slip, tenant] = await Promise.all([
        prisma.payslip.findUnique({
            where: { id: payslipId, tenantId },
            include: {
                // Only what the slip shows: never the employee's bank details, address or contacts
                employee: {
                    select: {
                        displayName: true,
                        employeeNumber: true,
                        department: { select: { name: true } },
                        designation: { select: { title: true } }
                    }
                }
            }
        }),
        prisma.tenant.findUnique({
            where: { id: tenantId },
            select: { name: true, email: true, currencyCode: true }
        })
    ])

    if (!slip) throw new Error("Payslip record not found")

    return {
        slip: {
            id: slip.id,
            slipNumber: slip.slipNumber,
            periodMonth: slip.periodMonth,
            periodYear: slip.periodYear,
            status: slip.status,
            workingDays: Number(slip.workingDays),
            paymentMethod: slip.paymentMethod,
            paymentDate: slip.paymentDate,
            bankName: slip.bankName,
            bankAccountNumber: slip.bankAccountNumber ? `••••${slip.bankAccountNumber.slice(-4)}` : null,
            employee: slip.employee,
            presentDays: Number(slip.presentDays),
            paidLeaveDays: Number(slip.paidLeaveDays),
            unpaidLeaveDays: Number(slip.unpaidLeaveDays),
            basicSalary: Number(slip.basicSalary),
            hra: Number(slip.hra),
            conveyance: Number(slip.conveyance),
            medical: Number(slip.medical),
            specialAllowance: Number(slip.specialAllowance),
            bonus: Number(slip.bonus),
            totalGross: Number(slip.totalGross),
            pfEmployee: Number(slip.pfEmployee),
            esiEmployee: Number(slip.esiEmployee),
            professionalTax: Number(slip.professionalTax),
            tdsDeduction: Number(slip.tdsDeduction),
            unpaidLeaveDeduction: Number(slip.unpaidLeaveDeduction),
            otherDeductions: Number(slip.otherDeductions),
            totalDeductions: Number(slip.totalDeductions),
            netSalary: Number(slip.netSalary),
            superRate: Number(slip.superRate),
            superAmount: Number(slip.superAmount)
        },
        company: {
            name: tenant?.name || "",
            email: tenant?.email || "",
            currency: tenant?.currencyCode || "INR"
        }
    }
}

/**
 * Australia: records the day the super funds received a pay run's super guarantee (payday super), or clears it
 * (null). Posts the payment from the bank to the Superannuation Payable account on that day.
 */
async function _recordSuperReceived(payRunId: string, receivedOn: string | null) {
    const tenantId = await getTenantManagerId(MODULE)
    if ((await getTenantTaxContext(tenantId)).regime.countryCode !== "AU") throw new Error("Super is recorded for businesses in Australia only")
    const run = await prisma.payrollRun.findFirst({ where: { id: payRunId, tenantId }, select: { id: true, runNumber: true, status: true, payDate: true, superReceivedOn: true } })
    if (!run) throw new Error("Payroll run not found")
    if (run.status !== "APPROVED" && run.status !== "PAID") throw new Error("Approve the pay run before recording its super")
    const day = receivedOn ? parseLeaveDate(receivedOn) : null
    if (receivedOn && !day) throw new Error("Choose a valid date")
    if (day) {
        const { today } = await businessToday(tenantId)
        if (receivedOn! > today) throw new Error("The date the funds received the super can't be in the future")
        if (day < run.payDate) throw new Error("The funds can't receive the super before payday")
    }
    // The journal moves to the new day: both days must be open
    await assertOpenPeriod(tenantId, day, run.superReceivedOn)
    await prisma.payrollRun.updateMany({ where: { id: run.id, tenantId }, data: { superReceivedOn: day } })
    await postToLedger(tenantId, { kind: "payrollRun", id: run.id })
    revalidatePath("/hr")
    await logTenantAudit(tenantId, "PAYROLL_SUPER_RECEIVED", { target: { type: "PAYROLL_RUN", id: run.id }, metadata: { runNumber: run.runNumber, receivedOn } })
    return { success: true }
}

export async function recordSuperReceived(...args: Parameters<typeof _recordSuperReceived>) {
    return toActionResult(() => _recordSuperReceived(...args))
}

/** Workspace admins set the PF wage ceiling (0 = PF on full basic). */
export async function updatePfWageCeiling(ceiling: number): Promise<ActionResult<{ pfWageCeiling: number }>> {
    return toActionResult(async () => {
        const tenantId = await getTenantAdminId()
        const value = Number(ceiling)
        if (!Number.isFinite(value) || value < 0) throw new Error("Enter a ceiling of 0 or more")
        await patchTenantSettings(tenantId, (settings) => ({
            ...settings,
            payroll: { ...((settings.payroll || {}) as Record<string, unknown>), pfWageCeiling: value },
        }))
        revalidatePath("/hr")
        await logTenantAudit(tenantId, "PF_CEILING_UPDATED", { metadata: { pfWageCeiling: value } })
        return { pfWageCeiling: value }
    })
}

/* Exported as ActionResult so the user sees the real message (e.g. a missing salary) in production, and expected refusals don't raise error alerts */
export async function generatePayRun(...args: Parameters<typeof _generatePayRun>) {
    return toActionResult(() => _generatePayRun(...args))
}

export async function approvePayRun(...args: Parameters<typeof _approvePayRun>) {
    return toActionResult(() => _approvePayRun(...args))
}

export async function processPayRun(...args: Parameters<typeof _processPayRun>) {
    return toActionResult(() => _processPayRun(...args))
}

export async function deletePayRun(...args: Parameters<typeof _deletePayRun>) {
    return toActionResult(() => _deletePayRun(...args))
}
