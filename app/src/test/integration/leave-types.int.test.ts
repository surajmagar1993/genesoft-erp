import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { createTestTenant } from "./helpers"

// The data part of migration 7: run again on leaves saved the old way (fixed type only)
const mapping = readFileSync(join(process.cwd(), "prisma/migrations/7_leave_types/migration.sql"), "utf8").split("-- Existing leaves")[1].replace(/^.*\n/, "")
const statements = mapping.split(/;\s*\n/).map((s) => s.replace(/^--.*$/gm, "").trim()).filter(Boolean)

describe("migration 7: business leave types", () => {
    it("turns each old type a business used into its own leave type and links its leaves; other businesses untouched", async () => {
        const { tenant } = await createTestTenant()
        const { tenant: other } = await createTestTenant()
        const emp = await prisma.employee.create({ data: { tenantId: tenant.id, employeeNumber: "E1", firstName: "Asha", displayName: "Asha", email: "asha@example.test" } })
        const leave = (type: "CASUAL" | "UNPAID") => prisma.leave.create({ data: { tenantId: tenant.id, employeeId: emp.id, type, startDate: new Date("2026-11-02"), endDate: new Date("2026-11-02"), days: 1, reason: "Personal" } })
        const [a, b, c] = [await leave("CASUAL"), await leave("CASUAL"), await leave("UNPAID")]

        for (const sql of statements) await prisma.$executeRawUnsafe(sql)

        const types = await prisma.leavePolicy.findMany({ where: { tenantId: tenant.id }, orderBy: { sortOrder: "asc" } })
        expect(types.map((t) => [t.name, t.code, t.isPaid, Number(t.yearlyDays)])).toEqual([["Casual leave", "CL", true, 0], ["Unpaid leave", "LOP", false, 0]])
        const linked = await prisma.leave.findMany({ where: { id: { in: [a.id, b.id, c.id] } }, select: { id: true, leaveTypeId: true } })
        expect(linked.find((l) => l.id === a.id)?.leaveTypeId).toBe(types[0].id)
        expect(linked.find((l) => l.id === b.id)?.leaveTypeId).toBe(types[0].id)
        expect(linked.find((l) => l.id === c.id)?.leaveTypeId).toBe(types[1].id)
        expect(await prisma.leavePolicy.count({ where: { tenantId: other.id } })).toBe(0)
    })
})

import { addSuggestedLeaveTypes, deleteLeaveType, getLeaveTypes, saveLeaveType } from "@/app/actions/hr/leave-types"
import { submitLeaveRequest } from "@/app/actions/hr"
import { applyEmployeeLeave, getEmployeePortalData } from "@/app/actions/hr/portal"
import { unwrap } from "@/lib/action-result"
import { actAs, addUser } from "./helpers"

describe("leave types (Phase 2 Step 1)", () => {
    const base = { isPaid: true, yearlyDays: 12, accrual: "YEARLY" as const, carryForwardDays: 3, allowHalfDay: true, isActive: true }

    it("managers add, edit and delete types; codes are unique; staff can't change them", async () => {
        const { tenant, user } = await createTestTenant({ country: "IN" })
        actAs(user)
        expect(unwrap(await addSuggestedLeaveTypes()).added).toBe(4)
        expect(unwrap(await addSuggestedLeaveTypes()).added).toBe(0) // already there
        const { types } = await getLeaveTypes()
        expect(types.map((t) => t.code)).toEqual(["CL", "SL", "EL", "LOP"])
        expect(types.every((t) => t.yearlyDays === 0)).toBe(true) // allowances are the business's decision

        const { id } = unwrap(await saveLeaveType({ ...base, name: "Study leave", code: "stl" }))
        expect((await prisma.leavePolicy.findUniqueOrThrow({ where: { id } })).code).toBe("STL")
        await expect(saveLeaveType({ ...base, name: "Other", code: "STL" }).then(unwrap)).rejects.toThrow(/already uses the code STL/)
        await expect(saveLeaveType({ ...base, name: "Odd", code: "OD", yearlyDays: 1.3 }).then(unwrap)).rejects.toThrow(/half days/)
        // unpaid: no allowance kept
        const lop = types.find((t) => t.code === "LOP")!
        unwrap(await saveLeaveType({ ...base, id: lop.id, name: lop.name, code: lop.code, isPaid: false }))
        expect(Number((await prisma.leavePolicy.findUniqueOrThrow({ where: { id: lop.id } })).yearlyDays)).toBe(0)

        const staff = await addUser(tenant.id, "USER")
        actAs(staff)
        await expect(saveLeaveType({ ...base, name: "Mine", code: "MN" }).then(unwrap)).rejects.toThrow()
        actAs(user)
        unwrap(await deleteLeaveType(id))
        expect(await prisma.leavePolicy.count({ where: { tenantId: tenant.id } })).toBe(4)
    })

    it("a request records the business's type (and the old paid/unpaid marker), counts working days, and the portal shows real balances", async () => {
        const { tenant, user } = await createTestTenant()
        actAs(user)
        // joined before this year, so the whole yearly allowance applies (joiners get a share from their joining month)
        const emp = await prisma.employee.create({ data: { tenantId: tenant.id, employeeNumber: "E1", firstName: "Ravi", displayName: "Ravi", email: "ravi@example.test", userId: user.id, joiningDate: new Date(Date.UTC(new Date().getUTCFullYear() - 1, 0, 1)) } as never })
        const al = unwrap(await saveLeaveType({ ...base, name: "Annual leave", code: "AL" }))
        const lop = unwrap(await saveLeaveType({ ...base, name: "Unpaid leave", code: "LOP", isPaid: false }))
        const year = new Date().getUTCFullYear()
        // set up last year, so last year's unused days carry forward
        await prisma.leavePolicy.update({ where: { id: al.id }, data: { createdAt: new Date(Date.UTC(year - 1, 0, 1)) } })

        // every calendar day counts (as payroll does until Step 3); a half day = 0.5
        const r1 = unwrap(await submitLeaveRequest({ employeeId: emp.id, leaveTypeId: al.id, startDate: `${year}-01-02`, endDate: `${year}-01-05`, reason: "Trip" }))
        expect(Number(r1.leave.days)).toBe(4)
        expect(r1.leave.type).toBe("CASUAL")
        // not more than is left of the allowance (pending requests count)
        await expect(submitLeaveRequest({ employeeId: emp.id, leaveTypeId: al.id, startDate: `${year}-02-01`, endDate: `${year}-02-12`, reason: "Long" }).then(unwrap)).rejects.toThrow(/Only 11 days of Annual leave left \(4 waiting/) // 3 carried + 12 - 4
        expect((await applyEmployeeLeave({ employeeId: emp.id, leaveTypeId: lop.id, startDate: `${year}-03-03`, endDate: `${year}-03-03`, reason: "Errand", halfDay: true })).success).toBe(true)
        expect((await prisma.leave.findFirstOrThrow({ where: { leaveTypeId: lop.id } })).type).toBe("UNPAID") // payroll's loss of pay still sees it
        // the portal now checks overlaps too
        expect((await applyEmployeeLeave({ employeeId: emp.id, leaveTypeId: al.id, startDate: `${year}-01-05`, endDate: `${year}-01-05`, reason: "Again" })).error).toMatch(/already a leave request/)
        // a switched-off type can't be asked for
        unwrap(await saveLeaveType({ ...base, id: al.id, name: "Annual leave", code: "AL", isActive: false }))
        expect((await applyEmployeeLeave({ employeeId: emp.id, leaveTypeId: al.id, startDate: `${year}-06-01`, endDate: `${year}-06-01`, reason: "x" })).error).toMatch(/Choose a leave type/)
        unwrap(await saveLeaveType({ ...base, id: al.id, name: "Annual leave", code: "AL", isActive: true }))

        // paid ↔ unpaid: the type's open requests follow, so payroll's loss of pay matches
        unwrap(await saveLeaveType({ ...base, id: lop.id, name: "Unpaid leave", code: "LOP", isPaid: true, yearlyDays: 5 }))
        expect((await prisma.leave.findFirstOrThrow({ where: { leaveTypeId: lop.id } })).type).toBe("CASUAL")
        unwrap(await saveLeaveType({ ...base, id: lop.id, name: "Unpaid leave", code: "LOP", isPaid: false }))
        expect((await prisma.leave.findFirstOrThrow({ where: { leaveTypeId: lop.id } })).type).toBe("UNPAID")

        const portal = (await getEmployeePortalData(emp.id))!
        const annual = portal.leaveBalances.find((b) => b.code === "AL")!
        expect(annual).toMatchObject({ carried: 3, given: 12, total: 15, used: 0, pending: 4, available: 11 })
        expect(portal.leaveBalances.find((b) => b.code === "LOP")).toMatchObject({ total: null, available: null, pending: 0.5 })
        expect(portal.leaveRequests.every((r) => r.leaveTypeName)).toBe(true)
    })
})

import { addLeaveAdjustment, deleteLeaveAdjustment, getEmployeeLeaveDetail, getTeamLeaveBalances, saveLeaveYearSetting } from "@/app/actions/hr/leave-balances"

describe("leave balances (Phase 2 Step 2)", () => {
    const base = { isPaid: true, yearlyDays: 12, accrual: "YEARLY" as const, carryForwardDays: 5, allowHalfDay: true, isActive: true }

    it("adjustments add to the balance (managers only, paid types only, logged); carry forward comes from last year; the leave year can follow the financial year", async () => {
        const { tenant, user } = await createTestTenant()
        actAs(user)
        const now = new Date()
        const y = now.getUTCFullYear()
        const emp = await prisma.employee.create({ data: { tenantId: tenant.id, employeeNumber: "E9", firstName: "Lia", displayName: "Lia", email: "lia@example.test", joiningDate: new Date(Date.UTC(y - 2, 0, 1)) } as never })
        const al = unwrap(await saveLeaveType({ ...base, name: "Annual leave", code: "AL" }))
        const lop = unwrap(await saveLeaveType({ ...base, name: "Unpaid leave", code: "LOP", isPaid: false }))
        await prisma.leavePolicy.update({ where: { id: al.id }, data: { createdAt: new Date(Date.UTC(y - 2, 0, 1)) } })
        // last year: 12 given, 3 taken → 9 left, 5 carried
        await prisma.leave.create({ data: { tenantId: tenant.id, employeeId: emp.id, leaveTypeId: al.id, type: "CASUAL", startDate: new Date(Date.UTC(y - 1, 5, 1)), endDate: new Date(Date.UTC(y - 1, 5, 3)), days: 3, reason: "x", status: "APPROVED" } })

        unwrap(await addLeaveAdjustment({ employeeId: emp.id, leaveTypeId: al.id, year: y, days: 2.5, kind: "OPENING", reason: "Brought from old system" }))
        await expect(addLeaveAdjustment({ employeeId: emp.id, leaveTypeId: lop.id, year: y, days: 1, kind: "GRANT", reason: "x" }).then(unwrap)).rejects.toThrow(/unpaid/)
        await expect(addLeaveAdjustment({ employeeId: emp.id, leaveTypeId: al.id, year: y, days: 0.3, kind: "GRANT", reason: "x" }).then(unwrap)).rejects.toThrow(/half days/)
        const staff = await addUser(tenant.id, "USER")
        actAs(staff)
        await expect(addLeaveAdjustment({ employeeId: emp.id, leaveTypeId: al.id, year: y, days: 1, kind: "GRANT", reason: "x" }).then(unwrap)).rejects.toThrow()
        actAs(user)

        const d = (await getEmployeeLeaveDetail(emp.id))!
        expect(d.balances.find((b) => b.code === "AL")).toMatchObject({ carried: 5, given: 12, adjusted: 2.5, used: 0, available: 19.5, total: 19.5 })
        expect(d.adjustments).toHaveLength(1)
        expect(await prisma.tenantAuditLog.count({ where: { tenantId: tenant.id, action: "LEAVE_BALANCE_ADJUSTED" } })).toBe(1)
        const team = await getTeamLeaveBalances()
        expect(team.rows.find((r) => r.employeeId === emp.id)?.balances.find((b) => b.code === "AL")?.available).toBe(19.5)

        unwrap(await deleteLeaveAdjustment(d.adjustments[0].id))
        expect((await getEmployeeLeaveDetail(emp.id))!.balances.find((b) => b.code === "AL")?.available).toBe(17)

        // financial year: the leave year starts in the business's financial year month
        await prisma.tenant.update({ where: { id: tenant.id }, data: { fiscalYearStart: 4 } })
        unwrap(await saveLeaveYearSetting("FINANCIAL"))
        expect((await getTeamLeaveBalances()).startMonth).toBe(4)
        await expect(saveLeaveYearSetting("CALENDAR").then(unwrap)).resolves.toBeTruthy() // no adjustments left: allowed
        unwrap(await saveLeaveYearSetting("FINANCIAL"))
        // a type with adjustments can't be deleted
        unwrap(await addLeaveAdjustment({ employeeId: emp.id, leaveTypeId: al.id, year: (await getTeamLeaveBalances()).currentYear, days: 1, kind: "GRANT", reason: "Extra day" }))
        await prisma.leave.deleteMany({ where: { leaveTypeId: al.id } })
        await expect(deleteLeaveType(al.id).then(unwrap)).rejects.toThrow(/balance adjustments/)
        // and now the leave year can't move (it would move the adjustment into another period)
        await expect(saveLeaveYearSetting("CALENDAR").then(unwrap)).rejects.toThrow(/can't be changed/)
    })
})
