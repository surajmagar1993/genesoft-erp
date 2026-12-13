import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { approvePayRun, generatePayRun, getPayrollOverview, recordSuperReceived } from "@/app/actions/payroll"
import { addSuggestedLeaveTypes } from "@/app/actions/hr/leave-types"
import { createEmployee } from "@/app/actions/hr"
import { leaveBalancesFor } from "@/lib/leave-types"
import { trialBalance } from "@/lib/accounting-reports"
import { getPnlReport } from "@/app/actions/finance/reports"
import { unwrap } from "@/lib/action-result"
import { actAs, createTestTenant } from "./helpers"

const uid = () => Math.random().toString(36).slice(2, 8)
const employee = (tenantId: string, extra: Record<string, unknown> = {}) =>
    prisma.employee.create({ data: { tenantId, employeeNumber: `E-${uid()}`, firstName: "Sam", displayName: `Sam ${uid()}`, email: `s-${uid()}@example.test`, basicSalary: 6000, status: "ACTIVE", joiningDate: new Date(Date.UTC(2024, 0, 1)), ...extra } as never })

describe("Australian payroll: super guarantee and payday super (QA AU-024, AU-025)", () => {
    it("12% super on each payslip, owed on Superannuation Payable until the funds receive it; on time or late is tracked", async () => {
        const { tenant, user } = await createTestTenant({ country: "AU", currency: "AUD" })
        actAs(user)
        const emp = await employee(tenant.id)
        unwrap(await generatePayRun(7, 2026, "2026-07-31"))
        const slip = await prisma.payslip.findFirstOrThrow({ where: { employeeId: emp.id } })
        expect([Number(slip.superRate), Number(slip.superAmount), Number(slip.netSalary)]).toEqual([12, 720, 6000]) // on top of pay, not deducted
        const run = await prisma.payrollRun.findFirstOrThrow({ where: { tenantId: tenant.id } })
        unwrap(await approvePayRun(run.id))

        const row = async (code: string, day = "2026-12-31") => (await trialBalance(tenant.id, day)).rows.find((r) => r.code === code)
        expect((await row("5220"))?.debit).toBe(720)
        expect((await row("2420"))?.credit).toBe(720)
        expect((await row("5210"))?.debit ?? 0).toBe(0) // no Indian employer PF/ESI
        expect((await getPnlReport("2026-07-01", "2026-07-31")).expenses.payroll).toBe(6720)

        const before = (await getPayrollOverview()).payRuns[0]
        expect([before.superTotal, before.superDueOn, before.superStatus]).toEqual([720, "2026-08-11", "OVERDUE"])

        // Received the day after it was due: late, and the liability is cleared from the bank
        unwrap(await recordSuperReceived(run.id, "2026-08-12"))
        expect((await getPayrollOverview()).payRuns[0].superStatus).toBe("LATE")
        expect((await row("2420"))?.credit ?? 0).toBe(0)
        expect((await trialBalance(tenant.id, "2026-12-31")).balanced).toBe(true)
        unwrap(await recordSuperReceived(run.id, "2026-08-11"))
        expect((await getPayrollOverview()).payRuns[0].superStatus).toBe("ON_TIME")
        expect((await recordSuperReceived(run.id, "2026-07-30")).success).toBe(false) // before payday
        unwrap(await recordSuperReceived(run.id, null))
        expect((await row("2420"))?.credit).toBe(720)
    })

    it("super stops at the year's maximum contribution base ($270,830 in 2026-27)", async () => {
        const { tenant, user } = await createTestTenant({ country: "AU", currency: "AUD" })
        actAs(user)
        const emp = await employee(tenant.id, { basicSalary: 100000 })
        const supers: number[] = []
        for (const [month, payDay] of [[7, "2026-07-31"], [8, "2026-08-31"], [9, "2026-09-30"], [10, "2026-10-30"]] as const) {
            unwrap(await generatePayRun(month, 2026, payDay))
            supers.push(Number((await prisma.payslip.findFirstOrThrow({ where: { employeeId: emp.id, periodMonth: month } })).superAmount))
        }
        // 100k + 100k, then 70,830 left of the base, then nothing
        expect(supers).toEqual([12000, 12000, 8499.6, 0])
        // Running a month again counts only the earlier months
        unwrap(await generatePayRun(9, 2026, "2026-09-30"))
        expect(Number((await prisma.payslip.findFirstOrThrow({ where: { employeeId: emp.id, periodMonth: 9 } })).superAmount)).toBe(8499.6)
    })

    it("Indian payroll parts are never applied outside India, even from an old structure that holds them", async () => {
        const { tenant, user } = await createTestTenant({ country: "AU", currency: "AUD" })
        actAs(user)
        const structure = await prisma.salaryStructure.create({ data: { tenantId: tenant.id, name: "Old", code: "OLD", basicPercentage: 50, hraPercentage: 20, conveyanceMonthly: 1600, medicalMonthly: 1250, pfEmployeeRate: 12, pfEmployerRate: 12, esiEmployeeRate: 0.75, esiEmployerRate: 3.25, professionalTax: 200 } })
        const emp = await employee(tenant.id, { salaryStructureId: structure.id })
        unwrap(await generatePayRun(7, 2026, "2026-07-31"))
        const slip = await prisma.payslip.findFirstOrThrow({ where: { employeeId: emp.id } })
        expect([slip.hra, slip.conveyance, slip.medical, slip.pfEmployee, slip.esiEmployee, slip.professionalTax].map(Number)).toEqual([0, 0, 0, 0, 0, 0])
        expect([Number(slip.basicSalary), Number(slip.specialAllowance), Number(slip.netSalary)]).toEqual([3000, 3000, 6000])
        unwrap(await approvePayRun((await prisma.payrollRun.findFirstOrThrow({ where: { tenantId: tenant.id } })).id))
        const tb = await trialBalance(tenant.id, "2026-12-31")
        expect(tb.rows.find((r) => r.code === "5210")?.debit ?? 0).toBe(0) // no employer PF/ESI
        expect((await getPnlReport("2026-07-01", "2026-07-31")).expenses.payroll).toBe(6720)
    })

    it("other countries get no super and can't record it", async () => {
        const { tenant, user } = await createTestTenant({ country: "IN", currency: "INR" })
        actAs(user)
        const emp = await employee(tenant.id, { basicSalary: 60000 })
        unwrap(await generatePayRun(7, 2026, "2026-07-31"))
        expect(Number((await prisma.payslip.findFirstOrThrow({ where: { employeeId: emp.id } })).superAmount)).toBe(0)
        const run = await prisma.payrollRun.findFirstOrThrow({ where: { tenantId: tenant.id } })
        unwrap(await approvePayRun(run.id))
        expect((await recordSuperReceived(run.id, "2026-08-05")).success).toBe(false)
        expect((await getPayrollOverview()).isAustralia).toBe(false)
    })
})

describe("Australian leave (QA AU-026 to AU-028)", () => {
    it("NES leave types; full time 20 + 10 days, part time pro rata by hours, casuals none", async () => {
        const { tenant, user } = await createTestTenant({ country: "AU", currency: "AUD" })
        actAs(user)
        unwrap(await addSuggestedLeaveTypes())
        const types = await prisma.leavePolicy.findMany({ where: { tenantId: tenant.id }, orderBy: { sortOrder: "asc" } })
        expect(types.map((t) => [t.code, Number(t.yearlyDays), t.accrual])).toEqual([["AL", 20, "MONTHLY"], ["PCL", 10, "MONTHLY"], ["FDV", 10, "YEARLY"], ["LOP", 0, "YEARLY"]])

        const ft = await employee(tenant.id)
        const pt = await employee(tenant.id, { employmentType: "PART_TIME", hoursPerWeek: 19 })
        const casual = await employee(tenant.id, { employmentType: "CASUAL" })
        const { balances } = await leaveBalancesFor(tenant.id, [ft.id, pt.id, casual.id], { year: 2025, startMonth: 1, policies: true })
        const given = (id: string) => balances.get(id)!.filter((b) => b.isPaid).map((b) => [b.code, b.given])
        // Family and domestic violence leave: the full 10 days for everyone, casuals included, not carried over
        expect(given(ft.id)).toEqual([["AL", 20], ["PCL", 10], ["FDV", 10]])
        expect(given(pt.id)).toEqual([["AL", 10], ["PCL", 5], ["FDV", 10]])
        expect(given(casual.id)).toEqual([["AL", 0], ["PCL", 0], ["FDV", 10]])
        expect(Number(types.find((t) => t.code === "FDV")!.carryForwardDays)).toBe(0)
        // Someone who joined in October still has all 10 days that year (annual leave is part-year)
        const joiner = await employee(tenant.id, { joiningDate: new Date(Date.UTC(2025, 9, 1)) })
        const late = (await leaveBalancesFor(tenant.id, [joiner.id], { year: 2025, startMonth: 1, policies: true })).balances.get(joiner.id)!
        expect(late.filter((b) => b.isPaid).map((b) => [b.code, b.given])).toEqual([["AL", 5], ["PCL", 2.5], ["FDV", 10]])

        // A part-timer needs their hours
        const res = await createEmployee({ firstName: "Pat", email: `p-${uid()}@example.test`, employmentType: "PART_TIME" })
        expect(res.success).toBe(false)
        expect(unwrap(await createEmployee({ firstName: "Pat", email: `p-${uid()}@example.test`, employmentType: "PART_TIME", hoursPerWeek: 22.5 }))).toBeTruthy()
    })

    it("other countries: no casual type, hours ignored, part time accrues in full as before", async () => {
        const { tenant, user } = await createTestTenant({ country: "IN", currency: "INR" })
        actAs(user)
        expect((await createEmployee({ firstName: "Ravi", email: `r-${uid()}@example.test`, employmentType: "CASUAL" })).success).toBe(false)
        unwrap(await createEmployee({ firstName: "Ravi", email: `r2-${uid()}@example.test`, employmentType: "PART_TIME", hoursPerWeek: 10 }))
        const saved = await prisma.employee.findFirstOrThrow({ where: { tenantId: tenant.id, firstName: "Ravi" } })
        expect(saved.hoursPerWeek).toBeNull()
        await prisma.leavePolicy.create({ data: { tenantId: tenant.id, name: "Earned leave", code: "EL", isPaid: true, yearlyDays: 12 } })
        // Even with hours saved (directly), a part-timer outside Australia accrues the full allowance, as before
        const pt = await employee(tenant.id, { employmentType: "PART_TIME", hoursPerWeek: 10 })
        const { balances } = await leaveBalancesFor(tenant.id, [pt.id], { year: 2025, startMonth: 1, policies: true })
        expect(balances.get(pt.id)![0].given).toBe(12)
    })
})
