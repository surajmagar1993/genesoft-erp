"use server"

import { getCurrentUser } from "@/lib/current-user"
import { formSalaryDay, moveFirstSalary, recordSalaryRevision } from "@/lib/salary"
import { logTenantAudit } from "@/lib/tenant-audit"
import { getTenantDefaults } from "@/lib/tenant-defaults"
import { prisma } from "@/lib/prisma"
import { tenantTimeZone, zonedDateTime } from "@/lib/timezone"
import { nextSequence } from "@/lib/sequence"
import { assertCanActForEmployee, canSeeOthersPay } from "@/lib/employee-access"
import { createLeaveRequest } from "@/lib/leave-types"
import { parseLeaveDate } from "@/lib/leave-days"
import { getTenantTaxContext } from "@/lib/tenant-tax"
import { hoursPerWeekProblem } from "@/lib/australia-payroll"
import { businessToday, runningBreak, workedHours } from "@/lib/attendance"
import { shiftFor } from "@/lib/shifts"
import { shiftMarks } from "@/lib/shift-rules"
import { dayDate } from "@/lib/attendance-days"
import { fireWorkflowEvent } from "@/lib/workflow-engine"
import { isDemoSeedEnabled } from "@/lib/demo-seed"
import { getTenantRole, getTenantId, getTenantManagerId, getTenantWriterId } from "@/lib/get-tenant-id"
import { assertTenantRefs } from "@/lib/tenant-refs"
import { createClient } from "@/lib/supabase/server"
import { revalidatePath } from "next/cache"
import { safeAction } from "@/lib/safe-action"
import {
    EmployeeStatus,
    EmploymentType,
    AttendanceStatus,
    LeaveType,
    LeaveStatus
} from "@prisma/client"
import type { AddressJson } from "@/lib/json-types"

/** Module access checked by the tenant helpers (src/lib/access.ts) */
const MODULE = "hr" as const

export interface DepartmentRecord {
    id: string
    name: string
    code: string | null
    description: string | null
    managerId: string | null
    managerName?: string | null
    employeeCount: number
    isActive: boolean
}

export interface DesignationRecord {
    id: string
    departmentId: string | null
    departmentName?: string | null
    title: string
    description: string | null
    employeeCount: number
}

export interface EmployeeRecord {
    id: string
    tenantId: string
    userId: string | null
    employeeNumber: string
    firstName: string
    lastName: string | null
    displayName: string
    email: string
    phone: string | null
    dateOfBirth: Date | null
    gender: string | null
    joiningDate: Date
    exitDate: Date | null
    status: EmployeeStatus
    employmentType: EmploymentType
    hoursPerWeek: number | null
    departmentId: string | null
    departmentName?: string | null
    designationId: string | null
    designationTitle?: string | null
    managerId: string | null
    managerName?: string | null
    /** Only for managers with Full HR or Full Payroll access (others get null) */
    basicSalary: number | null
    currencyCode: string
    address: AddressJson
    emergencyContact: Record<string, unknown> | null
    createdAt: Date
}

export interface AttendanceRecord {
    id: string
    employeeId: string
    employeeName: string
    employeeNumber: string
    departmentName: string | null
    date: Date
    checkIn: Date | null
    checkOut: Date | null
    status: AttendanceStatus
    workingHours: number | null
    notes: string | null
}

export interface LeaveRecord {
    id: string
    employeeId: string
    employeeName: string
    employeeNumber: string
    departmentName: string | null
    type: LeaveType
    /** The business's own leave type (Phase 2); null on requests made before it */
    leaveTypeName: string | null
    startDate: Date
    endDate: Date
    days: number
    reason: string
    status: LeaveStatus
    approvedAt: Date | null
    rejectionReason: string | null
    createdAt: Date
}

export interface HROverviewData {
    telemetry: {
        totalEmployees: number
        activeEmployees: number
        presentToday: number
        attendanceRate: number
        pendingLeavesCount: number
        departmentsCount: number
    }
    employees: EmployeeRecord[]
    departments: DepartmentRecord[]
    designations: DesignationRecord[]
    todayAttendance: AttendanceRecord[]
    allLeaves: LeaveRecord[]
    /** The business's active leave types (HR Settings → Leave types) */
    leaveTypes: { id: string; name: string; code: string; allowHalfDay: boolean }[]
}

export interface CreateEmployeeInput {
    firstName: string
    lastName?: string
    email: string
    phone?: string
    joiningDate?: string
    status?: EmployeeStatus
    /** Last working day (YYYY-MM-DD), needed when the status is Resigned or Terminated */
    exitDate?: string
    employmentType?: EmploymentType
    /** Australia: ordinary hours a week (needed for part time) */
    hoursPerWeek?: number | null
    departmentId?: string
    designationId?: string
    managerId?: string
    basicSalary?: number
    currencyCode?: string
    country?: string
    state?: string
    city?: string
    emergencyContactName?: string
    emergencyContactPhone?: string
}

export interface UpdateEmployeeInput {
    firstName?: string
    lastName?: string
    email?: string
    phone?: string
    joiningDate?: string
    status?: EmployeeStatus
    /** Last working day (YYYY-MM-DD), needed when the status is Resigned or Terminated */
    exitDate?: string
    employmentType?: EmploymentType
    /** Australia: ordinary hours a week (needed for part time); null clears it */
    hoursPerWeek?: number | null
    /** null clears it */
    departmentId?: string | null
    designationId?: string | null
    managerId?: string | null
    basicSalary?: number | null
    country?: string
    state?: string
    city?: string
    emergencyContactName?: string
    emergencyContactPhone?: string
}

/**
 * Standard starter departments and designations seeded if tenant has none.
 */
const DEFAULT_DEPARTMENTS = [
    {
        name: "Engineering & Technology",
        code: "ENG",
        description: "Software engineering, product development, infrastructure, and IT support.",
        designations: ["Engineering Lead", "Senior Full-Stack Developer", "QA Automation Engineer", "DevOps Engineer"]
    },
    {
        name: "Sales & Business Development",
        code: "SALES",
        description: "Direct sales, enterprise accounts, client relationship management, and partnerships.",
        designations: ["Sales Director", "Enterprise Account Executive", "Sales Development Representative"]
    },
    {
        name: "Finance & Accounts",
        code: "FIN",
        description: "Financial accounting, accounts receivable/payable, taxation, and treasury.",
        designations: ["Finance Controller", "Senior Accountant", "Billing Specialist"]
    },
    {
        name: "Operations & Logistics",
        code: "OPS",
        description: "Supply chain fulfillment, inventory warehousing, quality control, and procurement.",
        designations: ["Operations Manager", "Warehouse Supervisor", "Procurement Coordinator"]
    },
    {
        name: "Human Resources",
        code: "HR",
        description: "Workforce talent acquisition, employee relations, payroll compliance, and culture.",
        designations: ["HR Business Partner", "Talent Acquisition Specialist", "People Operations Associate"]
    }
]

/**
 * Auto-seeds standard starter departments and designations if tenant has none.
 */
async function autoSeedHRIfEmpty(tenantId: string) {
    const existingCount = await prisma.department.count({
        where: { tenantId }
    })

    if (existingCount === 0) {
        for (const dept of DEFAULT_DEPARTMENTS) {
            const createdDept = await prisma.department.create({
                data: {
                    tenantId,
                    name: dept.name,
                    code: dept.code,
                    description: dept.description,
                    isActive: true
                }
            })

            for (const title of dept.designations) {
                await prisma.designation.create({
                    data: {
                        tenantId,
                        departmentId: createdDept.id,
                        title,
                        description: `Role in ${dept.name}`
                    }
                })
            }
        }
    }
}

/**
 * Retrieves the complete HR overview, employee roster, departments, designations,
 * attendance for the specified date, and leave management records.
 */
export async function getHROverview(selectedDateStr?: string): Promise<HROverviewData> {
    const tenantId = await getTenantId(MODULE)
    // Salaries go to the browser only for those who may see other people's pay
    const seePay = await canSeeOthersPay()

    // 1. Ensure tenant has starter departments
    if (isDemoSeedEnabled()) await autoSeedHRIfEmpty(tenantId)

    // The chosen day, or today where the business is (attendance days are stored at UTC midnight)
    const day = (selectedDateStr && parseLeaveDate(selectedDateStr) ? selectedDateStr : (await businessToday(tenantId)).today)
    const startOfTargetDate = dayDate(day)
    const endOfTargetDate = new Date(startOfTargetDate.getTime() + 86_400_000 - 1)

    // 2. Fetch Employees with relations
    const rawEmployees = await prisma.employee.findMany({
        where: { tenantId },
        include: {
            department: { select: { name: true } },
            designation: { select: { title: true } },
            manager: { select: { displayName: true } }
        },
        orderBy: [{ status: "asc" }, { employeeNumber: "asc" }]
    })

    const employees: EmployeeRecord[] = rawEmployees.map((e) => ({
        id: e.id,
        tenantId: e.tenantId,
        userId: e.userId,
        employeeNumber: e.employeeNumber,
        firstName: e.firstName,
        lastName: e.lastName,
        displayName: e.displayName,
        email: e.email,
        phone: e.phone,
        dateOfBirth: e.dateOfBirth,
        gender: e.gender,
        joiningDate: e.joiningDate,
        exitDate: e.exitDate,
        status: e.status,
        employmentType: e.employmentType,
        hoursPerWeek: e.hoursPerWeek === null ? null : Number(e.hoursPerWeek),
        departmentId: e.departmentId,
        departmentName: e.department?.name || null,
        designationId: e.designationId,
        designationTitle: e.designation?.title || null,
        managerId: e.managerId,
        managerName: e.manager?.displayName || null,
        basicSalary: seePay && e.basicSalary ? Number(e.basicSalary) : null,
        currencyCode: e.currencyCode,
        address: e.address as AddressJson,
        emergencyContact: e.emergencyContact as Record<string, unknown> | null,
        createdAt: e.createdAt
    }))

    // 3. Fetch Departments with employee counts
    const rawDepartments = await prisma.department.findMany({
        where: { tenantId },
        include: {
            manager: { select: { displayName: true } },
            _count: { select: { employees: true } }
        },
        orderBy: { name: "asc" }
    })

    const departments: DepartmentRecord[] = rawDepartments.map((d) => ({
        id: d.id,
        name: d.name,
        code: d.code,
        description: d.description,
        managerId: d.managerId,
        managerName: d.manager?.displayName || null,
        employeeCount: d._count.employees,
        isActive: d.isActive
    }))

    // 4. Fetch Designations
    const rawDesignations = await prisma.designation.findMany({
        where: { tenantId },
        include: {
            department: { select: { name: true } },
            _count: { select: { employees: true } }
        },
        orderBy: { title: "asc" }
    })

    const designations: DesignationRecord[] = rawDesignations.map((des) => ({
        id: des.id,
        departmentId: des.departmentId,
        departmentName: des.department?.name || null,
        title: des.title,
        description: des.description,
        employeeCount: des._count.employees
    }))

    // 5. Fetch Attendance for Target Date
    const rawAttendance = await prisma.attendance.findMany({
        where: {
            tenantId,
            date: {
                gte: startOfTargetDate,
                lte: endOfTargetDate
            }
        },
        include: {
            employee: {
                select: {
                    displayName: true,
                    employeeNumber: true,
                    department: { select: { name: true } }
                }
            }
        }
    })

    const todayAttendance: AttendanceRecord[] = rawAttendance.map((a) => ({
        id: a.id,
        employeeId: a.employeeId,
        employeeName: a.employee.displayName,
        employeeNumber: a.employee.employeeNumber,
        departmentName: a.employee.department?.name || null,
        date: a.date,
        checkIn: a.checkIn,
        checkOut: a.checkOut,
        status: a.status,
        workingHours: a.workingHours ? Number(a.workingHours) : null,
        notes: a.notes
    }))

    // 6. Fetch Leaves
    const rawLeaves = await prisma.leave.findMany({
        where: { tenantId },
        include: {
            leaveType: { select: { name: true } },
            employee: {
                select: {
                    displayName: true,
                    employeeNumber: true,
                    department: { select: { name: true } }
                }
            }
        },
        orderBy: [{ status: "asc" }, { startDate: "desc" }]
    })

    const allLeaves: LeaveRecord[] = rawLeaves.map((l) => ({
        id: l.id,
        employeeId: l.employeeId,
        employeeName: l.employee.displayName,
        employeeNumber: l.employee.employeeNumber,
        departmentName: l.employee.department?.name || null,
        type: l.type,
        leaveTypeName: l.leaveType?.name ?? null,
        startDate: l.startDate,
        endDate: l.endDate,
        days: Number(l.days),
        reason: l.reason,
        status: l.status,
        approvedAt: l.approvedAt,
        rejectionReason: l.rejectionReason,
        createdAt: l.createdAt
    }))

    // 7. Calculate Telemetry
    const totalEmployees = employees.length
    const activeEmployees = employees.filter((e) => e.status === "ACTIVE" || e.status === "PROBATION").length
    const presentToday = todayAttendance.filter((a) => a.status === "PRESENT" || a.status === "LATE").length
    const attendanceRate = totalEmployees > 0 ? Math.round((presentToday / totalEmployees) * 100) : 0
    const pendingLeavesCount = allLeaves.filter((l) => l.status === "PENDING").length
    const departmentsCount = departments.length

    return {
        telemetry: {
            totalEmployees,
            activeEmployees,
            presentToday,
            attendanceRate,
            pendingLeavesCount,
            departmentsCount
        },
        employees,
        departments,
        designations,
        todayAttendance,
        allLeaves,
        leaveTypes: await prisma.leavePolicy.findMany({
            where: { tenantId, isActive: true },
            orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
            select: { id: true, name: true, code: true, allowHalfDay: true },
        }),
    }
}

const hasLeft = (s: string | null | undefined) => s === "RESIGNED" || s === "TERMINATED"

const EMPLOYMENT_TYPES = ["FULL_TIME", "PART_TIME", "CONTRACT", "INTERN", "CASUAL"]
/**
 * Employment type and ordinary hours to save. Casual and the hours are Australian (leave accrual): other
 * countries can't pick Casual and keep no hours.
 */
async function employmentFor(tenantId: string, type: string, hours: number | null | undefined): Promise<number | null> {
    if (!EMPLOYMENT_TYPES.includes(type)) throw new Error("Choose an employment type")
    const australia = (await getTenantTaxContext(tenantId)).regime.countryCode === "AU"
    if (!australia) {
        if (type === "CASUAL") throw new Error("Choose an employment type")
        return null
    }
    const problem = hoursPerWeekProblem(type, hours)
    if (problem) throw new Error(problem)
    return hours ?? null
}

/**
 * The last working day to save: required when someone is newly set to Resigned or Terminated, kept for
 * people who already left (older records may have none), cleared when they are active again.
 */
function exitDateFor(status: string, raw: string | undefined, saved: Date | null, required: boolean, joining: Date | null | undefined): Date | null {
    if (!hasLeft(status)) return null
    const day = raw ? parseLeaveDate(raw) : saved
    if (raw && !day) throw new Error("Choose a valid last working day")
    if (!day && required) throw new Error("Enter the last working day for someone who resigned or was terminated")
    if (day && joining && day < joining) throw new Error("The last working day can't be before the joining date")
    return day ?? null
}

/**
 * Creates a new employee with an auto-generated sequential ID (EMP-0001).
 */
async function _createEmployee(data: CreateEmployeeInput) {
    const tenantId = await getTenantManagerId(MODULE)
    await assertTenantRefs(tenantId, { department: data.departmentId, designation: data.designationId, employee: data.managerId })

    if (!data.firstName?.trim()) throw new Error("First name is required")
    if (!data.email?.trim()) throw new Error("Work email is required")

    // Check duplicate email
    const existing = await prisma.employee.findFirst({
        where: { tenantId, email: data.email.trim().toLowerCase() }
    })
    if (existing) throw new Error(`An employee with email ${data.email} already exists`)

    // Sequential EMP-XXXX
    const employeeNumber = await nextSequence(prisma, "employee", tenantId, `EMP-`, 4)

    const displayName = data.lastName?.trim()
        ? `${data.firstName.trim()} ${data.lastName.trim()}`
        : data.firstName.trim()

    const hoursPerWeek = await employmentFor(tenantId, data.employmentType || "FULL_TIME", data.hoursPerWeek)
    // One joining date for the record and the last-working-day check (none given = today)
    const { today } = await businessToday(tenantId)
    const joiningDate = parseLeaveDate(data.joiningDate ?? "") ?? dayDate(today)
    const salary = data.basicSalary ? Number(data.basicSalary) : 0
    const user = await getCurrentUser()
    // Read before the transaction (the main client inside one waits for a second connection)
    const currencyCode = data.currencyCode || (await getTenantDefaults(tenantId)).currencyCode
    // The employee and their first salary entry (from the joining day) together
    const newEmployee = await prisma.$transaction(async (tx) => { const e = await tx.employee.create({
        data: {
            tenantId,
            employeeNumber,
            firstName: data.firstName.trim(),
            lastName: data.lastName?.trim() || null,
            displayName,
            email: data.email.trim().toLowerCase(),
            phone: data.phone?.trim() || null,
            // A calendar day at UTC midnight (as attendance and leave): the chosen day, else today where the business is
            joiningDate,
            status: data.status || "ACTIVE",
            exitDate: exitDateFor(data.status || "ACTIVE", data.exitDate, null, true, joiningDate),
            employmentType: data.employmentType || "FULL_TIME",
            hoursPerWeek,
            departmentId: data.departmentId || null,
            designationId: data.designationId || null,
            managerId: data.managerId || null,
            basicSalary: data.basicSalary ? Number(data.basicSalary) : null,
            currencyCode,
            address: {
                // Never an assumed country: empty until someone enters it
                country: data.country?.trim() || "",
                state: data.state?.trim() || "",
                city: data.city?.trim() || ""
            },
            emergencyContact: {
                name: data.emergencyContactName?.trim() || "",
                phone: data.emergencyContactPhone?.trim() || ""
            }
        }
    })
        if (salary > 0) await recordSalaryRevision(tx, { tenantId, employeeId: e.id, effectiveDate: joiningDate.toISOString().slice(0, 10), monthlySalary: salary, reason: "Salary when joining", createdBy: user?.id ?? null, today })
        return tx.employee.findUniqueOrThrow({ where: { id: e.id } })
    })

    const [department, designation] = await Promise.all([
        newEmployee.departmentId ? prisma.department.findFirst({ where: { id: newEmployee.departmentId, tenantId }, select: { name: true } }) : null,
        newEmployee.designationId ? prisma.designation.findFirst({ where: { id: newEmployee.designationId, tenantId }, select: { title: true } }) : null,
    ])
    fireWorkflowEvent(tenantId, "EMPLOYEE_JOINED", {
        employeeName: newEmployee.displayName,
        department: department?.name ?? null,
        designation: designation?.title ?? null,
    }, newEmployee.id)

    revalidatePath("/hr")
    return { success: true, employee: newEmployee }
}

/**
 * Updates an employee's profile and organizational assignments.
 */
async function _updateEmployee(employeeId: string, data: UpdateEmployeeInput) {
    const tenantId = await getTenantManagerId(MODULE)
    await assertTenantRefs(tenantId, { employee: [employeeId, data.managerId ?? undefined], department: data.departmentId ?? undefined, designation: data.designationId ?? undefined })

    const existing = await prisma.employee.findFirst({
        where: { id: employeeId, tenantId }
    })
    if (!existing) throw new Error("Employee not found")
    if (data.managerId && data.managerId === employeeId) throw new Error("An employee can't report to themselves")
    if (data.firstName !== undefined && !data.firstName.trim()) throw new Error("First name is required")
    if (data.email !== undefined) {
        const email = data.email.trim().toLowerCase()
        if (!email) throw new Error("Work email is required")
        if (email !== existing.email && (await prisma.employee.count({ where: { tenantId, email, id: { not: employeeId } } }))) {
            throw new Error(`An employee with email ${email} already exists`)
        }
    }
    if (data.joiningDate !== undefined && data.joiningDate && !parseLeaveDate(data.joiningDate)) throw new Error("Choose a valid joining date")
    // Someone with an exit in progress leaves through it (clearances first), not by a status change here
    if (data.status && hasLeft(data.status) && !hasLeft(existing.status) && (await prisma.employeeExit.count({ where: { tenantId, employeeId, status: "OPEN" } }))) {
        throw new Error("An exit is in progress for this person: complete it on their employee page (or cancel it first)")
    }
    const exitDate = exitDateFor(data.status ?? existing.status, data.exitDate, existing.exitDate, data.status !== undefined && !hasLeft(existing.status), data.joiningDate ? parseLeaveDate(data.joiningDate) : existing.joiningDate)
    const existingEmergency = (existing.emergencyContact || {}) as { name?: string; phone?: string }
    // Checked together whenever either changes (a part-timer needs their hours)
    const hoursPerWeek = data.employmentType !== undefined || data.hoursPerWeek !== undefined
        ? await employmentFor(tenantId, data.employmentType ?? existing.employmentType, data.hoursPerWeek !== undefined ? data.hoursPerWeek : existing.hoursPerWeek === null ? null : Number(existing.hoursPerWeek))
        : undefined

    const firstName = data.firstName !== undefined ? data.firstName.trim() : existing.firstName
    const lastName = data.lastName !== undefined ? data.lastName.trim() : existing.lastName
    const displayName = lastName ? `${firstName} ${lastName}` : firstName
    const existingAddress = existing.address as AddressJson

    // A salary change is a revision from today (back-dated or future ones: Revise salary on the employee page)
    const newSalary = data.basicSalary !== undefined ? (data.basicSalary ? Number(data.basicSalary) : null) : undefined
    const hasHistory = (await prisma.salaryRevision.count({ where: { tenantId, employeeId } })) > 0
    if (newSalary === null && existing.basicSalary !== null && hasHistory) throw new Error("A salary can't be removed once set. Change it instead.")
    const { today } = await businessToday(tenantId)
    const user = await getCurrentUser()
    const updated = await prisma.$transaction(async (tx) => { await tx.employee.update({
        where: { id: employeeId },
        data: {
            firstName: data.firstName !== undefined ? data.firstName.trim() : undefined,
            lastName: data.lastName !== undefined ? data.lastName.trim() : undefined,
            displayName,
            email: data.email !== undefined ? data.email.trim().toLowerCase() : undefined,
            phone: data.phone !== undefined ? data.phone.trim() : undefined,
            joiningDate: data.joiningDate ? parseLeaveDate(data.joiningDate) ?? undefined : undefined,
            status: data.status,
            exitDate,
            employmentType: data.employmentType,
            hoursPerWeek,
            departmentId: data.departmentId === null ? null : data.departmentId,
            designationId: data.designationId === null ? null : data.designationId,
            managerId: data.managerId === null ? null : data.managerId,
            // Cleared with no history (never set through the forms): as before
            basicSalary: newSalary === null && !hasHistory ? null : undefined,
            emergencyContact: data.emergencyContactName !== undefined || data.emergencyContactPhone !== undefined
                ? {
                      name: data.emergencyContactName !== undefined ? data.emergencyContactName.trim() : existingEmergency.name || "",
                      phone: data.emergencyContactPhone !== undefined ? data.emergencyContactPhone.trim() : existingEmergency.phone || "",
                  }
                : undefined,
            address: {
                ...(existingAddress || {}),
                country: data.country !== undefined ? data.country.trim() : (existingAddress?.country || ""),
                state: data.state !== undefined ? data.state.trim() : existingAddress?.state,
                city: data.city !== undefined ? data.city.trim() : existingAddress?.city
            }
        }
    })
        const joining = data.joiningDate ? parseLeaveDate(data.joiningDate) ?? existing.joiningDate : existing.joiningDate
        await moveFirstSalary(tx, tenantId, employeeId, existing.joiningDate, joining)
        if (newSalary && newSalary > 0 && newSalary !== Number(existing.basicSalary)) {
            const effectiveDate = await formSalaryDay(tx, tenantId, employeeId, joining, today)
            await recordSalaryRevision(tx, { tenantId, employeeId, effectiveDate, monthlySalary: newSalary, reason: "Changed on the employee form", createdBy: user?.id ?? null, today })
        }
        return tx.employee.findUniqueOrThrow({ where: { id: employeeId } })
    })
    if (newSalary && newSalary > 0 && newSalary !== Number(existing.basicSalary)) {
        await logTenantAudit(tenantId, "SALARY_REVISED", { target: { type: "employee", id: employeeId }, metadata: { via: "employee form" } })
    }

    revalidatePath("/hr")
    return { success: true, employee: updated }
}

/**
 * Creates a department.
 */
async function _createDepartment(data: {
    name: string
    code?: string
    description?: string
    managerId?: string
}) {
    const tenantId = await getTenantManagerId(MODULE)
    await assertTenantRefs(tenantId, { employee: data.managerId })

    if (!data.name?.trim()) throw new Error("Department name is required")

    const newDept = await prisma.department.create({
        data: {
            tenantId,
            name: data.name.trim(),
            code: data.code?.trim()?.toUpperCase() || null,
            description: data.description?.trim() || null,
            managerId: data.managerId || null,
            isActive: true
        }
    })

    revalidatePath("/hr")
    return { success: true, department: newDept }
}

/**
 * Creates a designation / job title linked to a department.
 */
async function _createDesignation(data: {
    title: string
    departmentId?: string
    description?: string
}) {
    const tenantId = await getTenantManagerId(MODULE)
    await assertTenantRefs(tenantId, { department: data.departmentId })

    if (!data.title?.trim()) throw new Error("Designation title is required")

    const newDes = await prisma.designation.create({
        data: {
            tenantId,
            title: data.title.trim(),
            departmentId: data.departmentId || null,
            description: data.description?.trim() || null
        }
    })

    revalidatePath("/hr")
    return { success: true, designation: newDes }
}

/**
 * Records or updates attendance for an employee on a given date.
 */
export async function recordAttendance(data: {
    employeeId: string
    date: string
    status: AttendanceStatus
    checkIn?: string
    checkOut?: string
    notes?: string
}) {
    const tenantId = await getTenantManagerId(MODULE)
    await assertTenantRefs(tenantId, { employee: data.employeeId })

    // The calendar day as chosen (stored at UTC midnight, like leave dates), whatever the server's zone
    const parsed = parseLeaveDate(data.date ?? "")
    if (!parsed) throw new Error("Choose a valid date")
    const normalizedDate = parsed

    let checkInDate: Date | null = null
    let checkOutDate: Date | null = null
    let workingHours: number | null = null

    // Times are typed in the business's local time
    const tz = data.checkIn || data.checkOut ? await tenantTimeZone(tenantId) : "UTC"
    if (data.checkIn) {
        checkInDate = zonedDateTime(data.date, data.checkIn, tz)
    }
    if (data.checkOut) {
        checkOutDate = zonedDateTime(data.date, data.checkOut, tz)
    }
    // Hours only from real times (none are made up when times aren't given)
    if (checkInDate && checkOutDate) {
        if (checkOutDate <= checkInDate) throw new Error("Check-out must be after check-in")
    }

    // Times left empty keep what was clocked; hours always come off breaks; a running break ends with the day
    const existing = await prisma.attendance.findUnique({ where: { tenantId_employeeId_date: { tenantId, employeeId: data.employeeId, date: normalizedDate } } })
    const checkIn = checkInDate ?? existing?.checkIn ?? null
    const checkOut = checkOutDate ?? existing?.checkOut ?? null
    if (checkIn && checkOut && checkOut <= checkIn) throw new Error("Check-out must be after check-in")
    const now = new Date()
    const breakMinutes = (existing?.breakMinutes ?? 0) + (checkOut && existing?.breakStartedAt ? runningBreak(existing.breakStartedAt, now) : 0)
    workingHours = checkIn && checkOut ? workedHours(checkIn, checkOut, breakMinutes) : null
    // Late / early minutes against the shift (the manager's chosen status stays)
    const shift = await shiftFor(tenantId, data.employeeId, data.date)
    const marks = shiftMarks(shift, data.date, await tenantTimeZone(tenantId), { checkIn, checkOut, hours: workingHours })
    const shiftData = { shiftId: shift?.id ?? null, lateMinutes: marks.lateMinutes, earlyMinutes: marks.earlyMinutes }

    const attendance = await prisma.attendance.upsert({
        where: {
            tenantId_employeeId_date: {
                tenantId,
                employeeId: data.employeeId,
                date: normalizedDate
            }
        },
        create: {
            tenantId,
            employeeId: data.employeeId,
            date: normalizedDate,
            status: data.status,
            checkIn: checkInDate,
            checkOut: checkOutDate,
            workingHours,
            ...shiftData,
            notes: data.notes?.trim() || null
        },
        update: {
            status: data.status,
            checkIn,
            checkOut,
            workingHours,
            breakMinutes,
            ...shiftData,
            ...(checkOut ? { breakStartedAt: null } : {}),
            notes: data.notes?.trim() || existing?.notes || null
        }
    })

    revalidatePath("/hr")
    return { success: true, attendance }
}

/**
 * Submits a new leave request.
 */
async function _submitLeaveRequest(data: {
    employeeId: string
    leaveTypeId: string
    startDate: string
    endDate: string
    reason: string
    halfDay?: boolean
}) {
    // Self-service: anyone may request their own leave (HR access is checked for others)
    const tenantId = await getTenantWriterId()
    await assertCanActForEmployee(tenantId, data.employeeId)
    const leave = await createLeaveRequest(tenantId, data)
    revalidatePath("/hr")
    return { success: true, leave }
}

/**
 * Updates leave request status (Approve / Reject).
 */
async function _updateLeaveStatus(data: {
    leaveId: string
    status: LeaveStatus
    rejectionReason?: string
}) {
    const tenantId = await getTenantManagerId(MODULE)
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    const leave = await prisma.leave.findFirst({
        where: { id: data.leaveId, tenantId },
        include: { employee: { select: { userId: true } } },
    })
    if (!leave) throw new Error("Leave request not found")
    if (!["APPROVED", "REJECTED", "CANCELLED", "PENDING"].includes(data.status)) throw new Error("Invalid leave status")
    // Managers can't approve or reject their own leave (an admin can)
    if (user && leave.employee?.userId === user.id) {
        const role = await getTenantRole()
        if (role !== "ADMIN" && role !== "SUPER_ADMIN") throw new Error("Ask another manager or an admin to decide on your own leave")
    }

    const updated = await prisma.leave.update({
        where: { id: data.leaveId, tenantId },
        data: {
            status: data.status,
            approvedById: user?.id || null,
            approvedAt: new Date(),
            rejectionReason: data.rejectionReason?.trim() || null
        }
    })

    revalidatePath("/hr")
    return { success: true, leave: updated }
}

/* Exported as ActionResult (safeAction): the screen shows the real message; the client calls unwrap() */
export async function createEmployee(...args: Parameters<typeof _createEmployee>) {
    return safeAction(() => _createEmployee(...args))
}
export async function updateEmployee(...args: Parameters<typeof _updateEmployee>) {
    return safeAction(() => _updateEmployee(...args))
}
export async function createDepartment(...args: Parameters<typeof _createDepartment>) {
    return safeAction(() => _createDepartment(...args))
}
export async function createDesignation(...args: Parameters<typeof _createDesignation>) {
    return safeAction(() => _createDesignation(...args))
}
export async function submitLeaveRequest(...args: Parameters<typeof _submitLeaveRequest>) {
    return safeAction(() => _submitLeaveRequest(...args))
}
export async function updateLeaveStatus(...args: Parameters<typeof _updateLeaveStatus>) {
    return safeAction(() => _updateLeaveStatus(...args))
}
