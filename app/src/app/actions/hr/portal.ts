"use server"

import { getTenantDefaults } from "@/lib/tenant-defaults"
import { prisma } from "@/lib/prisma"
import { getTenantId, getTenantManagerId } from "@/lib/get-tenant-id"
import { canActForAnyEmployee, canSeeOthersPay, assertCanActForEmployee, findOwnEmployeeId } from "@/lib/employee-access"
import { compOffLeaveType, createLeaveRequest, employeeLeaveBalances, hasLeavePolicies, workCalendar, type LeaveBalance } from "@/lib/leave-types"
import { actionErrorMessage } from "@/lib/safe-action"
import { createClient } from "@/lib/supabase/server"
import { revalidatePath } from "next/cache"
import {
    EmployeeStatus,
    EmploymentType,
    AttendanceStatus,
    LeaveType,
    LeaveStatus,
    ProjectTaskStatus,
    ProjectPriority,
    PayslipStatus
} from "@prisma/client"
import { businessToday, employeeAttendance, runningBreak, workedHours } from "@/lib/attendance"
import { shiftFor } from "@/lib/shifts"
import { shiftDayFor, shiftMarks } from "@/lib/shift-rules"
import { dayDate } from "@/lib/attendance-days"
import { errorMessage } from "@/lib/utils";
import type { Prisma } from "@prisma/client"

export interface EmployeeProfileRecord {
    id: string
    employeeNumber: string
    displayName: string
    email: string
    phone: string | null
    dateOfBirth: Date | null
    joiningDate: Date
    status: EmployeeStatus
    employmentType: EmploymentType
    departmentId: string | null
    departmentName: string | null
    designationId: string | null
    designationTitle: string | null
    managerName: string | null
    /** Own pay, or someone else's for managers with Full HR or Full Payroll access; otherwise null */
    basicSalary: number | null
    currencyCode: string
    emergencyContact: Prisma.JsonValue
}

export interface TodayAttendanceRecord {
    id: string
    date: Date
    checkIn: Date | null
    checkOut: Date | null
    status: AttendanceStatus
    workingHours: number | null
    notes: string | null
    onBreak: boolean
    breakMinutes: number
}

export interface AttendanceHistoryRecord {
    id: string
    date: Date
    checkIn: Date | null
    checkOut: Date | null
    status: AttendanceStatus
    workingHours: number | null
    notes: string | null
}

export interface LeaveBalanceCategory {
    total: number
    used: number
    pending: number
    available: number
}

export type LeaveBalancesRecord = LeaveBalance[]

export interface LeaveRequestRecord {
    id: string
    type: LeaveType
    /** The business's own leave type (null on requests made before it) */
    leaveTypeName: string | null
    startDate: Date
    endDate: Date
    days: number
    reason: string
    status: LeaveStatus
    rejectionReason: string | null
    createdAt: Date
}

export interface PortalPayslipRecord {
    id: string
    slipNumber: string
    periodMonth: number
    periodYear: number
    status: PayslipStatus
    workingDays: number
    presentDays: number
    basicSalary: number
    hra: number
    conveyance: number
    medical: number
    specialAllowance: number
    totalGross: number
    unpaidLeaveDeduction: number
    pfEmployee: number
    esiEmployee: number
    professionalTax: number
    tdsDeduction: number
    totalDeductions: number
    netSalary: number
    /** Australia: employer super on top of pay */
    superRate: number
    superAmount: number
    paymentDate: Date | null
    paymentMethod: string | null
}

export interface PortalTaskRecord {
    id: string
    taskCode: string
    title: string
    status: ProjectTaskStatus
    priority: ProjectPriority
    dueDate: Date | null
    projectId: string
    projectCode: string
    projectName: string
}

export interface EmployeeSelectorItem {
    id: string
    displayName: string
    employeeNumber: string
    designationTitle: string | null
    departmentName: string | null
}

export interface EmployeePortalData {
    employee: EmployeeProfileRecord
    allEmployees: EmployeeSelectorItem[]
    todayAttendance: TodayAttendanceRecord | null
    monthlyStats: {
        presentDays: number
        lateDays: number
        leaveDays: number
        totalHours: number
    }
    attendanceHistory: AttendanceHistoryRecord[]
    leaveBalances: LeaveBalancesRecord
    /** Active leave types to ask for (whether each allows half days) */
    leaveTypes: { id: string; allowHalfDay: boolean }[]
    /** Weekend days and holidays from 90 days ago to a year ahead (for counting leave days on screen) */
    workCalendar: { weekend: number[]; holidays: string[]; from: string; to: string }
    /** The next holidays (within 60 days) */
    upcomingHolidays: { date: string; name: string; optional: boolean }[]
    /** For managers (Edit access to HR): what's waiting for a decision */
    approvals: { leaves: number; compOff: number; corrections: number } | null
    /** Comp-off: whether it is set up, and this employee's requests */
    compOff: { enabled: boolean; requests: { id: string; workedOn: string; days: number; reason: string; status: string }[] }
    leaveRequests: LeaveRequestRecord[]
    payslips: PortalPayslipRecord[]
    tasks: PortalTaskRecord[]
}

/**
 * Resolves current logged-in employee or target override for Employee Self-Service Portal.
 */
export async function getEmployeePortalData(overrideEmployeeId?: string): Promise<EmployeePortalData | null> {
    try {
        const tenantId = await getTenantId()
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        const isManager = await canActForAnyEmployee()
        const ownEmployeeId = isManager ? null : await findOwnEmployeeId(tenantId)
        if (!isManager && !ownEmployeeId) return null

        // Fetch roster for manager switcher (staff only see themselves)
        const allEmpList = await prisma.employee.findMany({
            where: { tenantId, status: EmployeeStatus.ACTIVE, ...(isManager ? {} : { id: ownEmployeeId! }) },
            select: {
                id: true,
                displayName: true,
                employeeNumber: true,
                designation: { select: { title: true } },
                department: { select: { name: true } }
            },
            orderBy: { displayName: "asc" }
        })

        const allEmployees: EmployeeSelectorItem[] = allEmpList.map((e) => ({
            id: e.id,
            displayName: e.displayName,
            employeeNumber: e.employeeNumber,
            designationTitle: e.designation?.title || null,
            departmentName: e.department?.name || null
        }))

        // Resolve active employee
        let targetEmployee = null
        if (overrideEmployeeId || ownEmployeeId) {
            targetEmployee = await prisma.employee.findFirst({
                where: { id: isManager ? overrideEmployeeId : ownEmployeeId!, tenantId },
                include: {
                    department: { select: { name: true } },
                    designation: { select: { title: true } },
                    manager: { select: { displayName: true } }
                }
            })
        }

        if (!targetEmployee && user) {
            targetEmployee = await prisma.employee.findFirst({
                where: {
                    tenantId,
                    OR: [
                        { userId: user.id },
                        { email: user.email }
                    ]
                },
                include: {
                    department: { select: { name: true } },
                    designation: { select: { title: true } },
                    manager: { select: { displayName: true } }
                }
            })
        }

        if (!targetEmployee && isManager) {
            // Fallback to first active employee
            targetEmployee = await prisma.employee.findFirst({
                where: { tenantId, status: EmployeeStatus.ACTIVE },
                include: {
                    department: { select: { name: true } },
                    designation: { select: { title: true } },
                    manager: { select: { displayName: true } }
                },
                orderBy: { joiningDate: "asc" }
            })
        }

        if (!targetEmployee) {
            return null
        }

        const employeeId = targetEmployee.id
        // Someone else's pay (salary, payslips) only for those allowed to see it; HR editors still act for them otherwise
        const own = ownEmployeeId ?? (await findOwnEmployeeId(tenantId))
        const seePay = employeeId === own || (await canSeeOthersPay())

        // 1. Today's Attendance (the business's calendar day)
        const { row: todayRecord } = await todayRow(tenantId, employeeId)

        const todayAttendance: TodayAttendanceRecord | null = todayRecord ? {
            id: todayRecord.id,
            date: todayRecord.date,
            checkIn: todayRecord.checkIn,
            checkOut: todayRecord.checkOut,
            status: todayRecord.status,
            workingHours: todayRecord.workingHours ? Number(todayRecord.workingHours) : null,
            notes: todayRecord.notes,
            onBreak: !!todayRecord.breakStartedAt,
            breakMinutes: todayRecord.breakMinutes,
        } : null

        // 2. This month so far, on the business's calendar
        const { today } = await businessToday(tenantId)
        const month = await employeeAttendance(tenantId, employeeId, `${today.slice(0, 8)}01`, today)
        const presentDays = month.days.filter((d) => d.kind === "PRESENT").length
        const lateDays = month.days.filter((d) => d.kind === "LATE").length
        const leaveDays = month.summary.paidLeave + month.summary.unpaidLeave
        const totalHours = month.summary.hours
        const attendanceHistory: AttendanceHistoryRecord[] = []

        // 3. Leave Requests & Balances
        const allLeaves = await prisma.leave.findMany({
            where: { tenantId, employeeId },
            include: { leaveType: { select: { name: true } } },
            orderBy: { createdAt: "desc" }
        })

        const leaveRequests: LeaveRequestRecord[] = allLeaves.map((l) => ({
            id: l.id,
            type: l.type,
            leaveTypeName: l.leaveType?.name ?? null,
            startDate: l.startDate,
            endDate: l.endDate,
            days: Number(l.days),
            reason: l.reason,
            status: l.status,
            rejectionReason: l.rejectionReason,
            createdAt: l.createdAt
        }))

        // Each of the business's leave types in the current leave year: carried, given, adjusted, approved, pending
        const leaveBalances = await employeeLeaveBalances(tenantId, employeeId)

        // 4. Payslips
        const rawPayslips = await prisma.payslip.findMany({
            where: { tenantId, employeeId, ...(seePay ? {} : { id: { in: [] } }) },
            orderBy: [{ periodYear: "desc" }, { periodMonth: "desc" }],
            take: 12
        })

        const payslips: PortalPayslipRecord[] = rawPayslips.map((p) => ({
            id: p.id,
            slipNumber: p.slipNumber,
            periodMonth: p.periodMonth,
            periodYear: p.periodYear,
            status: p.status,
            workingDays: Number(p.workingDays),
            presentDays: Number(p.presentDays),
            basicSalary: Number(p.basicSalary),
            hra: Number(p.hra),
            conveyance: Number(p.conveyance),
            medical: Number(p.medical),
            unpaidLeaveDeduction: Number(p.unpaidLeaveDeduction),
            specialAllowance: Number(p.specialAllowance),
            totalGross: Number(p.totalGross),
            pfEmployee: Number(p.pfEmployee),
            esiEmployee: Number(p.esiEmployee),
            professionalTax: Number(p.professionalTax),
            tdsDeduction: Number(p.tdsDeduction),
            totalDeductions: Number(p.totalDeductions),
            netSalary: Number(p.netSalary),
            superRate: Number(p.superRate),
            superAmount: Number(p.superAmount),
            paymentDate: p.paymentDate,
            paymentMethod: p.paymentMethod
        }))

        // 5. Assigned Tasks
        const rawTasks = await prisma.projectTask.findMany({
            where: { tenantId, assignedEmployeeId: employeeId },
            include: {
                project: { select: { id: true, projectCode: true, name: true } }
            },
            orderBy: [{ status: "asc" }, { dueDate: "asc" }],
            take: 20
        })

        const tasks: PortalTaskRecord[] = rawTasks.map((t) => ({
            id: t.id,
            taskCode: t.taskCode,
            title: t.title,
            status: t.status,
            priority: t.priority,
            dueDate: t.dueDate,
            projectId: t.projectId,
            projectCode: t.project.projectCode,
            projectName: t.project.name
        }))

        const employeeProfile: EmployeeProfileRecord = {
            id: targetEmployee.id,
            employeeNumber: targetEmployee.employeeNumber,
            displayName: targetEmployee.displayName,
            email: targetEmployee.email,
            phone: targetEmployee.phone,
            dateOfBirth: targetEmployee.dateOfBirth,
            joiningDate: targetEmployee.joiningDate,
            status: targetEmployee.status,
            employmentType: targetEmployee.employmentType,
            departmentId: targetEmployee.departmentId,
            departmentName: targetEmployee.department?.name || null,
            designationId: targetEmployee.designationId,
            designationTitle: targetEmployee.designation?.title || null,
            managerName: targetEmployee.manager?.displayName || null,
            basicSalary: seePay && targetEmployee.basicSalary ? Number(targetEmployee.basicSalary) : null,
            currencyCode: targetEmployee.currencyCode || (await getTenantDefaults(tenantId)).currencyCode,
            emergencyContact: targetEmployee.emergencyContact
        }

        return {
            employee: employeeProfile,
            allEmployees,
            todayAttendance,
            monthlyStats: {
                presentDays,
                lateDays,
                leaveDays,
                totalHours: Math.round(totalHours * 10) / 10
            },
            attendanceHistory,
            leaveBalances,
            leaveTypes: await prisma.leavePolicy.findMany({ where: { tenantId, isActive: true }, select: { id: true, allowHalfDay: true } }),
            ...(await portalCalendarAndCompOff(tenantId, employeeId)),
            leaveRequests,
            payslips,
            tasks
        }
    } catch (err) {
        console.error("Failed to load employee portal data:", err)
        return null
    }
}

/** Today's attendance row for the employee, on the business's calendar day */
async function todayRow(tenantId: string, employeeId: string) {
    const { today } = await businessToday(tenantId)
    const date = dayDate(today)
    return { date, row: await prisma.attendance.findUnique({ where: { tenantId_employeeId_date: { tenantId, employeeId, date } } }) }
}

/** The day still clocked in: today's, or yesterday's for a shift past midnight */
async function openRow(tenantId: string, employeeId: string) {
    const { date, row } = await todayRow(tenantId, employeeId)
    if (row?.checkIn && !row.checkOut) return row
    // Yesterday's night shift, or tomorrow's shift clocked in just before midnight
    return prisma.attendance.findFirst({ where: { tenantId, employeeId, date: { in: [new Date(date.getTime() - 86_400_000), new Date(date.getTime() + 86_400_000)] }, checkIn: { not: null }, checkOut: null } })
}

/**
 * Clock in for today (the business's day)
 */
export async function clockInEmployee(employeeId: string, notes?: string): Promise<{ success: boolean; error?: string }> {
    try {
        const tenantId = await getTenantId()
        await assertCanActForEmployee(tenantId, employeeId)
        if (await openRow(tenantId, employeeId)) return { success: false, error: "You're already clocked in" }
        const now = new Date()
        const { today, timeZone } = await businessToday(tenantId)
        // The day is the shift's: a night-shift check-in after midnight counts for the night before
        let day = today
        let shift = await shiftFor(tenantId, employeeId, today)
        if (shift) {
            const d = shiftDayFor(shift, today, now, timeZone)
            if (d !== today) {
                const other = await shiftFor(tenantId, employeeId, d)
                if (other && shiftDayFor(other, today, now, timeZone) === d) { day = d; shift = other }
            }
        }
        const date = dayDate(day)
        const row = await prisma.attendance.findUnique({ where: { tenantId_employeeId_date: { tenantId, employeeId, date } } })
        if (row?.checkOut) return { success: false, error: "You've already clocked out for this shift. Ask for a correction if the times are wrong." }
        // Late against the employee's shift (if they have one)
        const marks = shiftMarks(shift, day, timeZone, { checkIn: now, checkOut: null, hours: null })
        const data = { checkIn: now, status: marks.status, shiftId: shift?.id ?? null, lateMinutes: marks.lateMinutes }
        await prisma.attendance.upsert({
            where: { tenantId_employeeId_date: { tenantId, employeeId, date } },
            create: { tenantId, employeeId, date, ...data, notes: notes || null },
            update: { ...data, notes: notes || row?.notes || null },
        })
        revalidatePath("/hr/portal")
        revalidatePath("/hr")
        return { success: true }
    } catch (err) {
        return { success: false, error: await actionErrorMessage(err, "Clocking in didn't work. Please try again.") }
    }
}

/**
 * Clock out for today: working hours are check-in to now, less breaks
 */
export async function clockOutEmployee(employeeId: string, notes?: string): Promise<{ success: boolean; error?: string }> {
    try {
        const tenantId = await getTenantId()
        await assertCanActForEmployee(tenantId, employeeId)
        const row = await openRow(tenantId, employeeId)
        // Never invent a check-in: a missed one is fixed with a correction request
        if (!row?.checkIn) {
            const { row: today } = await todayRow(tenantId, employeeId)
            return { success: false, error: today?.checkOut ? "You've already clocked out today" : "You haven't clocked in today. Ask for a correction to record your times." }
        }
        const now = new Date()
        const breakMinutes = row.breakMinutes + runningBreak(row.breakStartedAt, now)
        const hours = workedHours(row.checkIn, now, breakMinutes)
        // The shift of the day the work started (a night shift ends the next morning)
        const day = row.date.toISOString().slice(0, 10)
        const { timeZone } = await businessToday(tenantId)
        const shift = await shiftFor(tenantId, employeeId, day)
        const marks = shiftMarks(shift, day, timeZone, { checkIn: row.checkIn, checkOut: now, hours })
        // Only once, even from two tabs
        const { count } = await prisma.attendance.updateMany({
            where: { id: row.id, tenantId, checkOut: null },
            data: {
                checkOut: now, breakMinutes, breakStartedAt: null, workingHours: hours,
                status: marks.status, shiftId: shift?.id ?? null, lateMinutes: marks.lateMinutes, earlyMinutes: marks.earlyMinutes,
                notes: notes || row.notes,
            },
        })
        if (!count) return { success: false, error: "You've already clocked out" }
        revalidatePath("/hr/portal")
        revalidatePath("/hr")
        return { success: true }
    } catch (err) {
        return { success: false, error: await actionErrorMessage(err, "Clocking out didn't work. Please try again.") }
    }
}

/** Start or end a break while clocked in (break time isn't working time) */
export async function toggleBreak(employeeId: string): Promise<{ success: boolean; error?: string; onBreak?: boolean }> {
    try {
        const tenantId = await getTenantId()
        await assertCanActForEmployee(tenantId, employeeId)
        const row = await openRow(tenantId, employeeId)
        if (!row?.checkIn) return { success: false, error: "Breaks are while you're clocked in" }
        const now = new Date()
        const onBreak = !row.breakStartedAt
        // Only if nothing changed since it was read (a double click toggles once)
        const { count } = await prisma.attendance.updateMany({
            where: { id: row.id, tenantId, checkOut: null, breakStartedAt: row.breakStartedAt },
            data: onBreak ? { breakStartedAt: now } : { breakStartedAt: null, breakMinutes: row.breakMinutes + runningBreak(row.breakStartedAt, now) },
        })
        if (!count) return { success: false, error: "Your break changed in another window. Refresh to see it." }
        revalidatePath("/hr/portal")
        return { success: true, onBreak }
    } catch (err) {
        return { success: false, error: await actionErrorMessage(err, "That didn't work. Please try again.") }
    }
}

/** The work calendar for the leave form, and comp-off (set up? this employee's requests) */
async function portalCalendarAndCompOff(tenantId: string, employeeId: string) {
    const now = Date.now()
    const [cal, type, requests, { today }, policies, canDecide] = await Promise.all([
        workCalendar(tenantId, new Date(now - 90 * 86_400_000), new Date(now + 400 * 86_400_000)),
        compOffLeaveType(tenantId),
        prisma.compOffRequest.findMany({ where: { tenantId, employeeId }, orderBy: { workedOn: "desc" }, take: 20 }),
        businessToday(tenantId),
        hasLeavePolicies(tenantId),
        // Same check as deciding leave, comp-off and corrections (manager with Full HR access)
        getTenantManagerId("hr").then(() => true, () => false),
    ])
    const upcoming = policies
        ? await prisma.holiday.findMany({ where: { tenantId, date: { gte: dayDate(today), lte: new Date(dayDate(today).getTime() + 60 * 86_400_000) } }, orderBy: { date: "asc" }, take: 6, select: { date: true, name: true, isOptional: true } })
        : []
    // Those who can decide see what's waiting (leave, comp-off, attendance corrections)
    const approvals = canDecide
        ? await Promise.all([
              prisma.leave.count({ where: { tenantId, status: "PENDING" } }),
              prisma.compOffRequest.count({ where: { tenantId, status: "PENDING" } }),
              prisma.attendanceCorrection.count({ where: { tenantId, status: "PENDING" } }),
          ]).then(([leaves, compOff, corrections]) => ({ leaves, compOff, corrections }))
        : null
    return {
        upcomingHolidays: upcoming.map((h) => ({ date: h.date.toISOString().slice(0, 10), name: h.name, optional: h.isOptional })),
        approvals,
        // The leave form keeps its dates within from..to, the range the calendar covers
        workCalendar: { weekend: cal.weekend, holidays: [...cal.holidays], from: new Date(now - 90 * 86_400_000).toISOString().slice(0, 10), to: new Date(now + 365 * 86_400_000).toISOString().slice(0, 10) },
        compOff: {
            enabled: !!type && policies,
            requests: requests.map((r) => ({ id: r.id, workedOn: r.workedOn.toISOString().slice(0, 10), days: Number(r.days), reason: r.reason, status: r.status })),
        },
    }
}

/**
 * Submit employee leave application
 */
export async function applyEmployeeLeave(input: {
    employeeId: string
    leaveTypeId: string
    startDate: string
    endDate: string
    reason: string
    halfDay?: boolean
}): Promise<{ success: boolean; error?: string }> {
    try {
        const tenantId = await getTenantId()
        await assertCanActForEmployee(tenantId, input.employeeId)
        await createLeaveRequest(tenantId, input)
        revalidatePath("/hr/portal")
        revalidatePath("/hr")
        return { success: true }
    } catch (err) {
        return { success: false, error: await actionErrorMessage(err, "Your leave request couldn't be sent. Please try again.") }
    }
}

/**
 * Update project task status from portal
 */
export async function updatePortalTaskStatus(
    taskId: string,
    status: ProjectTaskStatus
): Promise<{ success: boolean; error?: string }> {
    try {
        const tenantId = await getTenantId()

        const task = await prisma.projectTask.findFirst({
            where: { id: taskId, tenantId },
            select: { assignedEmployeeId: true },
        })
        if (!task) return { success: false, error: "Task not found" }
        if (!(await canActForAnyEmployee())) {
            const own = await findOwnEmployeeId(tenantId)
            if (!own || task.assignedEmployeeId !== own) {
                return { success: false, error: "You can only update tasks assigned to you." }
            }
        }

        await prisma.projectTask.update({
            where: { id: taskId, tenantId },
            data: {
                status,
                completedAt: status === ProjectTaskStatus.DONE ? new Date() : undefined
            }
        })

        revalidatePath("/hr/portal")
        revalidatePath("/projects")
        return { success: true }
    } catch (err) {
        console.error("Failed to update task status:", err)
        return { success: false, error: errorMessage(err) || "Failed to update task" }
    }
}
