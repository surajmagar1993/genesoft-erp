import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { unwrap } from "@/lib/action-result"
import { saveLeaveType } from "@/app/actions/hr/leave-types"
import { submitLeaveRequest } from "@/app/actions/hr"
import { deleteHoliday, getHolidays, importHolidays, saveHoliday, saveWorkWeek } from "@/app/actions/hr/holidays"
import { cancelCompOff, decideCompOff, requestCompOff } from "@/app/actions/hr/comp-off"
import { getEmployeeLeaveDetail } from "@/app/actions/hr/leave-balances"
import { generatePayRun } from "@/app/actions/payroll"
import { actAs, addUser, createTestTenant } from "./helpers"

const base = { isPaid: true, yearlyDays: 0, accrual: "YEARLY" as const, carryForwardDays: 0, allowHalfDay: true, isActive: true }
const iso = (d: Date) => d.toISOString().slice(0, 10)

async function setup() {
    const { tenant, user } = await createTestTenant()
    actAs(user)
    const emp = await prisma.employee.create({ data: { tenantId: tenant.id, employeeNumber: "E1", firstName: "Nia", displayName: "Nia", email: "nia@example.test", basicSalary: 30000, status: "ACTIVE", joiningDate: new Date(Date.UTC(2025, 0, 1)) } as never })
    return { tenant, user, emp }
}

describe("work week, holidays and comp-off (Phase 2 Step 3)", () => {
    it("leave skips the weekend and holidays once set; optional holidays still count; import skips dates already there", async () => {
        const { emp } = await setup()
        const lop = unwrap(await saveLeaveType({ ...base, name: "Unpaid leave", code: "LOP", isPaid: false }))
        // Mon 2026-12-21 .. Sun 2026-12-27
        const req = (s: string, e: string) => submitLeaveRequest({ employeeId: emp.id, leaveTypeId: lop.id, startDate: s, endDate: e, reason: "Trip" })
        const before = unwrap(await req("2026-12-21", "2026-12-27"))
        expect(Number(before.leave.days)).toBe(7) // no work week yet: every day counts
        await prisma.leave.delete({ where: { id: before.leave.id } })

        unwrap(await saveWorkWeek({ weekend: [0, 6], compOffLeaveTypeId: null }))
        unwrap(await saveHoliday({ date: "2026-12-25", name: "Christmas Day", isOptional: false }))
        unwrap(await saveHoliday({ date: "2026-12-24", name: "Christmas Eve", isOptional: true }))
        await expect(saveHoliday({ date: "2026-12-25", name: "Again", isOptional: false }).then(unwrap)).rejects.toThrow(/already a holiday/)
        expect(Number(unwrap(await req("2026-12-21", "2026-12-27")).leave.days)).toBe(4) // Mon–Thu; Fri holiday, weekend off
        await expect(req("2026-12-26", "2026-12-27").then(unwrap)).rejects.toThrow(/all weekends or holidays/)

        const out = unwrap(await importHolidays([{ date: "2026-12-25", name: "Dup" }, { date: "2026-12-31", name: "New Year's Eve", optional: "yes" }, { date: "31/12/2026", name: "Bad" }]))
        expect(out).toMatchObject({ added: 1, skipped: 1 })
        expect(out.problems[0]).toMatch(/Row 4/)
        const { holidays } = await getHolidays(2026)
        expect(holidays.map((h) => [h.date, h.isOptional])).toEqual([["2026-12-24", true], ["2026-12-25", false], ["2026-12-31", true]])
        unwrap(await deleteHoliday(holidays[2].id))
        await expect(saveWorkWeek({ weekend: [0, 1, 2, 3], compOffLeaveTypeId: null }).then(unwrap)).rejects.toThrow(/four working days/)
    })

    it("comp-off: only for a weekend or holiday worked, once; approval adds the days to the comp-off type's balance; managers can't approve their own", async () => {
        const { tenant, emp } = await setup()
        const co = unwrap(await saveLeaveType({ ...base, name: "Compensatory off", code: "CO" }))
        // a recent Saturday and a recent working day
        const day = (wd: number) => { const d = new Date(); d.setUTCHours(0, 0, 0, 0); d.setUTCDate(d.getUTCDate() - 7); while (d.getUTCDay() !== wd) d.setUTCDate(d.getUTCDate() - 1); return iso(d) }
        await expect(requestCompOff({ employeeId: emp.id, workedOn: day(6), reason: "Stock count" }).then(unwrap)).rejects.toThrow(/isn't set up/)
        unwrap(await saveWorkWeek({ weekend: [0, 6], compOffLeaveTypeId: co.id }))
        await expect(requestCompOff({ employeeId: emp.id, workedOn: day(3), reason: "x" }).then(unwrap)).rejects.toThrow(/working day/)
        const { id } = unwrap(await requestCompOff({ employeeId: emp.id, workedOn: day(6), reason: "Stock count" }))
        await expect(requestCompOff({ employeeId: emp.id, workedOn: day(6), reason: "Again" }).then(unwrap)).rejects.toThrow(/already a comp-off/)

        unwrap(await decideCompOff(id, true))
        await expect(decideCompOff(id, false).then(unwrap)).rejects.toThrow(/already been decided/)
        const adj = await prisma.leaveAdjustment.findFirstOrThrow({ where: { tenantId: tenant.id, kind: "COMP_OFF" } })
        expect(Number(adj.days)).toBe(1)
        const balance = (await getEmployeeLeaveDetail(emp.id, adj.leaveYear))!.balances.find((b) => b.code === "CO")
        expect(balance).toMatchObject({ adjusted: 1, available: 1 })

        // rejected or cancelled: the same day can be asked for again
        const sun = day(0)
        const r2 = unwrap(await requestCompOff({ employeeId: emp.id, workedOn: sun, reason: "Inventory" }))
        unwrap(await decideCompOff(r2.id, false))
        const r3 = unwrap(await requestCompOff({ employeeId: emp.id, workedOn: sun, reason: "Inventory, as agreed" }))
        expect(r3.id).toBe(r2.id)
        unwrap(await cancelCompOff(r3.id))
        await expect(cancelCompOff(r3.id).then(unwrap)).rejects.toThrow(/still waiting/)
        expect(unwrap(await requestCompOff({ employeeId: emp.id, workedOn: sun, reason: "Third time" })).id).toBe(r2.id)
        // a switched-off comp-off type: comp-off isn't available
        unwrap(await saveLeaveType({ ...base, id: co.id, name: "Compensatory off", code: "CO", isActive: false }))
        await expect(decideCompOff(r2.id, true).then(unwrap)).rejects.toThrow(/Choose comp-off's leave type/)
        unwrap(await saveLeaveType({ ...base, id: co.id, name: "Compensatory off", code: "CO", isActive: true }))

        // a manager's own comp-off needs someone else
        const mgr = await addUser(tenant.id, "MANAGER")
        const mine = await prisma.employee.create({ data: { tenantId: tenant.id, employeeNumber: "E2", firstName: "Max", displayName: "Max", email: "max@example.test", userId: mgr.id } as never })
        actAs(mgr)
        const own = unwrap(await requestCompOff({ employeeId: mine.id, workedOn: day(0), halfDay: true, reason: "Server move" }))
        await expect(decideCompOff(own.id, true).then(unwrap)).rejects.toThrow(/your own comp-off/)
    })

    it("payroll splits a leave across months by working days", async () => {
        const { tenant, emp } = await setup()
        const lop = unwrap(await saveLeaveType({ ...base, name: "Unpaid leave", code: "LOP", isPaid: false }))
        unwrap(await saveWorkWeek({ weekend: [0, 6], compOffLeaveTypeId: null }))
        // Thu 2026-10-29 .. Tue 2026-11-03: Oct 29, 30 + Nov 2, 3 = 4 working days, 2 in each month
        const lv = unwrap(await submitLeaveRequest({ employeeId: emp.id, leaveTypeId: lop.id, startDate: "2026-10-29", endDate: "2026-11-03", reason: "Family" }))
        expect(Number(lv.leave.days)).toBe(4)
        await prisma.leave.update({ where: { id: lv.leave.id }, data: { status: "APPROVED" } })
        await generatePayRun(11, 2026, "2026-11-30")
        const slip = await prisma.payslip.findFirstOrThrow({ where: { tenantId: tenant.id, employeeId: emp.id } })
        expect(Number(slip.unpaidLeaveDays)).toBe(2)
    })

    it("an unpaid leave saved before its days became the weekend still counts in payroll", async () => {
        const { tenant, emp } = await setup()
        const lop = unwrap(await saveLeaveType({ ...base, name: "Unpaid leave", code: "LOP", isPaid: false }))
        // Saturday 2026-12-26, saved while every day was a working day
        const lv = unwrap(await submitLeaveRequest({ employeeId: emp.id, leaveTypeId: lop.id, startDate: "2026-12-26", endDate: "2026-12-26", reason: "Errand" }))
        await prisma.leave.update({ where: { id: lv.leave.id }, data: { status: "APPROVED" } })
        unwrap(await saveWorkWeek({ weekend: [0, 6], compOffLeaveTypeId: null }))
        await generatePayRun(12, 2026, "2026-12-31")
        expect(Number((await prisma.payslip.findFirstOrThrow({ where: { tenantId: tenant.id, employeeId: emp.id } })).unpaidLeaveDays)).toBe(1)
    })
})
