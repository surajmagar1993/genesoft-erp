import { afterEach, describe, expect, it, vi } from "vitest"
import { prisma } from "@/lib/prisma"
import { unwrap } from "@/lib/action-result"
import { assignShift, deleteShift, getShift, getShifts, saveShift } from "@/app/actions/hr/shifts"
import { generatePayRun } from "@/app/actions/payroll"
import { clockInEmployee, clockOutEmployee } from "@/app/actions/hr/portal"
import { decideAttendanceCorrection, getEmployeeAttendanceWeek, requestAttendanceCorrection } from "@/app/actions/hr/attendance"
import { actAs, addUser, createTestTenant } from "./helpers"

const general = { name: "General", startTime: "09:00", endTime: "18:00", graceMinutes: 10, breakMinutes: 60, halfDayBelowHours: 4, isDefault: true, isActive: true }

async function setup() {
    const { tenant, user } = await createTestTenant({ country: "IN" })
    actAs(user)
    const emp = await prisma.employee.create({ data: { tenantId: tenant.id, employeeNumber: "E1", firstName: "Kai", displayName: "Kai", email: "kai@example.test", userId: user.id, status: "ACTIVE" } as never })
    return { tenant, user, emp }
}

afterEach(() => vi.useRealTimers())

describe("shifts (Phase 2 Step 5)", () => {
    it("managers add shifts (one default, names unique, valid times); staff can't; used shifts can't be deleted", async () => {
        const { tenant, emp } = await setup()
        const a = unwrap(await saveShift(general))
        const b = unwrap(await saveShift({ ...general, name: "Night", startTime: "22:00", endTime: "06:00", halfDayBelowHours: null }))
        expect((await prisma.shift.findMany({ where: { tenantId: tenant.id, isDefault: true } })).map((s) => s.id)).toEqual([b.id]) // the latest default wins
        await expect(saveShift({ ...general, name: "general" }).then(unwrap)).rejects.toThrow(/already a shift called/)
        await expect(saveShift({ ...general, name: "X", startTime: "9am" }).then(unwrap)).rejects.toThrow(/hours and minutes/)
        await expect(saveShift({ ...general, name: "Y", startTime: "09:00", endTime: "10:00", breakMinutes: 60 }).then(unwrap)).rejects.toThrow(/as long as the shift/)
        expect((await getShifts()).shifts.find((s) => s.name === "Night")?.plannedHours).toBe(7)

        unwrap(await assignShift({ shiftId: a.id, employeeIds: [emp.id], fromDate: "2026-01-01" }))
        expect((await getShift(a.id))!.employees.find((e) => e.id === emp.id)?.onThisShift).toBe(true)
        await expect(deleteShift(a.id).then(unwrap)).rejects.toThrow(/Switch it off/)
        unwrap(await deleteShift(b.id))

        const staff = await addUser(tenant.id, "USER")
        actAs(staff)
        await expect(saveShift({ ...general, name: "Mine" }).then(unwrap)).rejects.toThrow()
    })

    it("clock-in after the grace time is late; leaving early and short days are marked from the shift", async () => {
        const { tenant, emp } = await setup()
        unwrap(await saveShift(general)) // default shift for everyone
        vi.useFakeTimers({ toFake: ["Date"] })
        vi.setSystemTime(new Date("2026-12-02T04:00:00Z")) // 09:30 IST: 30 min late
        await clockInEmployee(emp.id)
        let r = await prisma.attendance.findFirstOrThrow({ where: { tenantId: tenant.id, employeeId: emp.id } })
        expect([r.status, r.lateMinutes]).toEqual(["LATE", 30])
        vi.setSystemTime(new Date("2026-12-02T11:30:00Z")) // 17:00 IST: 60 min early, 7.5 h worked
        await clockOutEmployee(emp.id)
        r = await prisma.attendance.findFirstOrThrow({ where: { id: r.id } })
        expect([r.status, r.lateMinutes, r.earlyMinutes, Number(r.workingHours)]).toEqual(["LATE", 30, 60, 7.5])
        vi.useRealTimers()
        const week = (await getEmployeeAttendanceWeek(emp.id, "2026-12-02"))!.week
        expect(week.shift?.name).toBe("General")
        expect(week.days.find((d) => d.date === "2026-12-02")).toMatchObject({ kind: "LATE", lateMinutes: 30, earlyMinutes: 60 })
    })

    it("an assignment from a date overrides the default; a corrected short day becomes a half day", async () => {
        const { tenant, emp } = await setup()
        unwrap(await saveShift(general))
        const early = unwrap(await saveShift({ ...general, name: "Early", startTime: "06:00", endTime: "14:00", isDefault: false, halfDayBelowHours: 6 }))
        const day = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10)
        unwrap(await assignShift({ shiftId: early.id, employeeIds: [emp.id], fromDate: day }))
        const mgr = await addUser(tenant.id, "MANAGER")
        const c = unwrap(await requestAttendanceCorrection({ employeeId: emp.id, date: day, checkIn: "06:00", checkOut: "11:00", reason: "Missed punches" }))
        actAs(mgr)
        unwrap(await decideAttendanceCorrection(c.id, true))
        const r = await prisma.attendance.findFirstOrThrow({ where: { tenantId: tenant.id, employeeId: emp.id } })
        expect([r.status, r.shiftId, r.lateMinutes, r.earlyMinutes]).toEqual(["HALF_DAY", early.id, 0, 180])
    })

    it("a night-shift check-in after midnight counts for the night before, late; payroll counts late days as present", async () => {
        const { tenant, emp } = await setup()
        unwrap(await saveShift({ ...general, name: "Night", startTime: "22:00", endTime: "06:00", halfDayBelowHours: null }))
        await prisma.employee.update({ where: { id: emp.id }, data: { basicSalary: 30000, joiningDate: new Date(Date.UTC(2026, 0, 1)) } })
        vi.useFakeTimers({ toFake: ["Date"] })
        vi.setSystemTime(new Date("2026-11-01T19:00:00Z")) // 00:30 IST on 2 Nov: 2.5 h late for the night of 1 Nov
        expect((await clockInEmployee(emp.id)).success).toBe(true)
        vi.setSystemTime(new Date("2026-11-02T00:30:00Z")) // 06:00 IST
        expect((await clockOutEmployee(emp.id)).success).toBe(true)
        const r = await prisma.attendance.findFirstOrThrow({ where: { tenantId: tenant.id, employeeId: emp.id } })
        expect([r.date.toISOString().slice(0, 10), r.status, r.lateMinutes, r.earlyMinutes]).toEqual(["2026-11-01", "LATE", 150, 0])
        vi.useRealTimers()
        await generatePayRun(11, 2026, "2026-11-30")
        expect(Number((await prisma.payslip.findFirstOrThrow({ where: { tenantId: tenant.id, employeeId: emp.id } })).presentDays)).toBe(1)
    })

    it("switching a shift off puts its people on the default, not an older shift; a used default can't be deleted", async () => {
        const { tenant, emp } = await setup()
        const def = unwrap(await saveShift(general))
        const day = unwrap(await saveShift({ ...general, name: "Day", startTime: "08:00", endTime: "16:00", isDefault: false }))
        const eve = unwrap(await saveShift({ ...general, name: "Evening", startTime: "14:00", endTime: "22:00", isDefault: false }))
        unwrap(await assignShift({ shiftId: day.id, employeeIds: [emp.id], fromDate: "2026-01-01" }))
        unwrap(await assignShift({ shiftId: eve.id, employeeIds: [emp.id], fromDate: "2026-06-01" }))
        unwrap(await saveShift({ ...general, id: eve.id, name: "Evening", startTime: "14:00", endTime: "22:00", isDefault: false, isActive: false }))
        const { shiftFor } = await import("@/lib/shifts")
        expect((await shiftFor(tenant.id, emp.id, "2026-07-01"))?.id).toBe(def.id)
        expect((await getShifts()).shifts.find((s) => s.id === eve.id)?.people).toBe(0)
        // the default was used for a recorded day: it can only be switched off
        await prisma.attendance.create({ data: { tenantId: tenant.id, employeeId: emp.id, date: new Date(Date.UTC(2026, 0, 5)), status: "PRESENT", shiftId: def.id } })
        await expect(deleteShift(def.id).then(unwrap)).rejects.toThrow(/Switch it off/)
    })
})

