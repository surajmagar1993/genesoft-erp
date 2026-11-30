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
        const emp = await prisma.employee.create({ data: { tenantId: tenant.id, employeeNumber: "E1", firstName: "Ravi", displayName: "Ravi", email: "ravi@example.test", userId: user.id } as never })
        const al = unwrap(await saveLeaveType({ ...base, name: "Annual leave", code: "AL" }))
        const lop = unwrap(await saveLeaveType({ ...base, name: "Unpaid leave", code: "LOP", isPaid: false }))
        const year = new Date().getUTCFullYear()

        // every calendar day counts (as payroll does until Step 3); a half day = 0.5
        const r1 = unwrap(await submitLeaveRequest({ employeeId: emp.id, leaveTypeId: al.id, startDate: `${year}-01-02`, endDate: `${year}-01-05`, reason: "Trip" }))
        expect(Number(r1.leave.days)).toBe(4)
        expect(r1.leave.type).toBe("CASUAL")
        // not more than is left of the allowance (pending requests count)
        await expect(submitLeaveRequest({ employeeId: emp.id, leaveTypeId: al.id, startDate: `${year}-02-01`, endDate: `${year}-02-09`, reason: "Long" }).then(unwrap)).rejects.toThrow(/Only 8 days of Annual leave left \(4 waiting/)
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
        expect(annual).toMatchObject({ total: 12, used: 0, pending: Number(r1.leave.days), available: 12 - Number(r1.leave.days) })
        expect(portal.leaveBalances.find((b) => b.code === "LOP")).toMatchObject({ total: null, available: null, pending: 0.5 })
        expect(portal.leaveRequests.every((r) => r.leaveTypeName)).toBe(true)
    })
})
