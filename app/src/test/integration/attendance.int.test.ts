import { afterEach, describe, expect, it, vi } from "vitest"
import { prisma } from "@/lib/prisma"
import { unwrap } from "@/lib/action-result"
import { clockInEmployee, clockOutEmployee, toggleBreak } from "@/app/actions/hr/portal"
import { getHROverview, recordAttendance } from "@/app/actions/hr"
import { decideAttendanceCorrection, getAttendanceToday, getEmployeeAttendanceWeek, requestAttendanceCorrection } from "@/app/actions/hr/attendance"
import { actAs, addUser, createTestTenant } from "./helpers"

async function setup() {
    const { tenant, user } = await createTestTenant({ country: "IN" })
    actAs(user)
    const emp = await prisma.employee.create({ data: { tenantId: tenant.id, employeeNumber: "E1", firstName: "Ira", displayName: "Ira", email: "ira@example.test", userId: user.id, status: "ACTIVE" } as never })
    return { tenant, user, emp }
}

afterEach(() => vi.useRealTimers())

describe("attendance (Phase 2 Step 4)", () => {
    it("clock-in lands on the business's day (India), breaks come off the hours, and clock-out without clock-in refuses", async () => {
        const { tenant, emp } = await setup()
        vi.useFakeTimers({ toFake: ["Date"] })
        vi.setSystemTime(new Date("2026-12-01T20:00:00Z")) // 01:30 IST on 2 Dec
        expect((await clockOutEmployee(emp.id)).error).toMatch(/haven't clocked in/)
        expect((await clockInEmployee(emp.id)).success).toBe(true)
        const row = await prisma.attendance.findFirstOrThrow({ where: { tenantId: tenant.id, employeeId: emp.id } })
        expect(row.date.toISOString().slice(0, 10)).toBe("2026-12-02")
        expect((await clockInEmployee(emp.id)).error).toMatch(/already clocked in/)

        vi.setSystemTime(new Date("2026-12-01T22:00:00Z"))
        expect((await toggleBreak(emp.id)).onBreak).toBe(true)
        vi.setSystemTime(new Date("2026-12-01T22:30:00Z"))
        expect((await toggleBreak(emp.id)).onBreak).toBe(false)
        vi.setSystemTime(new Date("2026-12-02T04:00:00Z")) // 8 h after clock-in, 30 min break
        expect((await clockOutEmployee(emp.id)).success).toBe(true)
        const done = await prisma.attendance.findFirstOrThrow({ where: { id: row.id } })
        expect([done.breakMinutes, Number(done.workingHours), done.status]).toEqual([30, 7.5, "PRESENT"])
    })

    it("a manager's 'Present' without times records no made-up hours; times are the business's local time", async () => {
        const { tenant, emp } = await setup()
        await recordAttendance({ employeeId: emp.id, date: "2026-11-30", status: "PRESENT" } as never)
        expect((await prisma.attendance.findFirstOrThrow({ where: { tenantId: tenant.id, employeeId: emp.id } })).workingHours).toBeNull()
        await recordAttendance({ employeeId: emp.id, date: "2026-11-30", status: "PRESENT", checkIn: "09:30", checkOut: "18:00" } as never)
        const r = await prisma.attendance.findFirstOrThrow({ where: { tenantId: tenant.id, employeeId: emp.id } })
        expect([r.date.toISOString().slice(0, 10), r.checkIn?.toISOString(), Number(r.workingHours)]).toEqual(["2026-11-30", "2026-11-30T04:00:00.000Z", 8.5])
    })

    it("a correction request is approved into the day; the week view and today's board show it; own corrections need someone else", async () => {
        const { tenant, emp } = await setup()
        const day = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10)
        await expect(requestAttendanceCorrection({ employeeId: emp.id, date: day, reason: "x" }).then(unwrap)).rejects.toThrow(/check-in time, the check-out time or both/)
        await expect(requestAttendanceCorrection({ employeeId: emp.id, date: day, checkIn: "18:00", checkOut: "09:00", reason: "x" }).then(unwrap)).rejects.toThrow(/after check-in/)
        const { id } = unwrap(await requestAttendanceCorrection({ employeeId: emp.id, date: day, checkIn: "09:00", checkOut: "13:00", reason: "Forgot to clock in" }))
        await expect(requestAttendanceCorrection({ employeeId: emp.id, date: day, checkIn: "09:00", reason: "Again" }).then(unwrap)).rejects.toThrow(/already a correction waiting/)
        expect((await getAttendanceToday()).corrections).toHaveLength(1)

        unwrap(await decideAttendanceCorrection(id, true))
        const r = await prisma.attendance.findFirstOrThrow({ where: { tenantId: tenant.id, employeeId: emp.id } })
        expect([Number(r.workingHours), r.status]).toEqual([4, "PRESENT"]) // no shift: no half-day rule is made up
        await expect(decideAttendanceCorrection(id, false).then(unwrap)).rejects.toThrow(/already been decided/)
        const week = (await getEmployeeAttendanceWeek(emp.id, day))!.week
        expect(week.days.find((d) => d.date === day)).toMatchObject({ kind: "PRESENT", checkIn: "09:00", checkOut: "13:00", hours: 4 })
        expect(week.summary.absent).toBe(0)

        const mgr = await addUser(tenant.id, "MANAGER")
        const mine = await prisma.employee.create({ data: { tenantId: tenant.id, employeeNumber: "E2", firstName: "Om", displayName: "Om", email: "om@example.test", userId: mgr.id } as never })
        actAs(mgr)
        const own = unwrap(await requestAttendanceCorrection({ employeeId: mine.id, date: day, checkOut: "17:00", reason: "Forgot" }))
        await expect(decideAttendanceCorrection(own.id, true).then(unwrap)).rejects.toThrow(/your own correction/)
        const today = await getAttendanceToday()
        expect(today.people.map((p) => p.state).sort()).toEqual(["NOT_IN", "NOT_IN"])
    })

    it("a night shift clocks out after midnight onto the day it started", async () => {
        const { tenant, emp } = await setup()
        vi.useFakeTimers({ toFake: ["Date"] })
        vi.setSystemTime(new Date("2026-12-01T16:30:00Z")) // 22:00 IST on 1 Dec
        expect((await clockInEmployee(emp.id)).success).toBe(true)
        vi.setSystemTime(new Date("2026-12-02T00:30:00Z")) // 06:00 IST on 2 Dec
        expect((await clockOutEmployee(emp.id)).success).toBe(true)
        expect((await clockOutEmployee(emp.id)).success).toBe(false)
        const r = await prisma.attendance.findFirstOrThrow({ where: { tenantId: tenant.id, employeeId: emp.id } })
        expect([r.date.toISOString().slice(0, 10), Number(r.workingHours)]).toEqual(["2026-12-01", 8])
    })

    it("a manager's edit keeps clocked times it doesn't change and takes breaks off the hours", async () => {
        const { tenant, emp } = await setup()
        vi.useFakeTimers({ toFake: ["Date"] })
        vi.setSystemTime(new Date("2026-12-02T03:30:00Z")) // 09:00 IST
        await clockInEmployee(emp.id)
        vi.setSystemTime(new Date("2026-12-02T07:30:00Z"))
        await toggleBreak(emp.id) // 13:00 break
        vi.setSystemTime(new Date("2026-12-02T08:30:00Z"))
        await toggleBreak(emp.id) // 60 min
        vi.useRealTimers()
        // the manager only changes the status: the clocked check-in stays
        await recordAttendance({ employeeId: emp.id, date: "2026-12-02", status: "LATE" } as never)
        let r = await prisma.attendance.findFirstOrThrow({ where: { tenantId: tenant.id, employeeId: emp.id } })
        expect([r.status, r.checkIn?.toISOString()]).toEqual(["LATE", "2026-12-02T03:30:00.000Z"])
        // and sets the check-out: 09:00–18:00 less the 60-minute break
        await recordAttendance({ employeeId: emp.id, date: "2026-12-02", status: "PRESENT", checkOut: "18:00" } as never)
        r = await prisma.attendance.findFirstOrThrow({ where: { tenantId: tenant.id, employeeId: emp.id } })
        expect([Number(r.workingHours), r.breakMinutes]).toEqual([8, 60])
    })

    it("the HR overview's attendance day is the business's day", async () => {
        const { tenant, emp } = await setup()
        vi.useFakeTimers({ toFake: ["Date"] })
        vi.setSystemTime(new Date("2026-12-01T20:00:00Z")) // 01:30 IST on 2 Dec
        await clockInEmployee(emp.id)
        const o = await getHROverview()
        expect(o.todayAttendance.map((a) => a.employeeId)).toEqual([emp.id])
        expect((await prisma.attendance.findFirstOrThrow({ where: { tenantId: tenant.id } })).date.toISOString().slice(0, 10)).toBe("2026-12-02")
    })
})
