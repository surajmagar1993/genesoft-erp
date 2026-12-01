import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { unwrap } from "@/lib/action-result"
import { createEmployee, updateEmployee } from "@/app/actions/hr"
import { attendanceRegister, headcount, lateCheckIns, turnover } from "@/lib/report-hr"
import { actAs, createTestTenant } from "./helpers"

const day = (d: string) => new Date(`${d}T00:00:00Z`)

describe("HR reports", () => {
    it("a last working day is asked for when someone leaves, and cleared when they come back", async () => {
        const { user } = await createTestTenant({ country: "IN", currency: "INR" })
        actAs(user)
        const e = unwrap(await createEmployee({ firstName: "Asha", email: "asha@example.test", joiningDate: "2026-01-05" })).employee
        expect(await updateEmployee(e.id, { status: "RESIGNED" })).toMatchObject({ success: false, error: expect.stringMatching(/last working day/) })
        expect(await updateEmployee(e.id, { status: "RESIGNED", exitDate: "2025-12-31" })).toMatchObject({ success: false, error: expect.stringMatching(/before the joining date/) })
        unwrap(await updateEmployee(e.id, { status: "RESIGNED", exitDate: "2026-10-31" }))
        expect((await prisma.employee.findUniqueOrThrow({ where: { id: e.id } })).exitDate?.toISOString().slice(0, 10)).toBe("2026-10-31")
        unwrap(await updateEmployee(e.id, { status: "ACTIVE" }))
        expect((await prisma.employee.findUniqueOrThrow({ where: { id: e.id } })).exitDate).toBeNull()
        expect(await createEmployee({ firstName: "Bo", email: "bo@example.test", status: "TERMINATED" })).toMatchObject({ success: false })
        // No joining date given = today: a last working day before it is refused too
        expect(await createEmployee({ firstName: "Cal", email: "cal@example.test", status: "TERMINATED", exitDate: "2020-01-01" })).toMatchObject({ success: false, error: expect.stringMatching(/before the joining date/) })
    })

    it("headcount on a day, joiners and leavers, the attendance register and late check-ins", async () => {
        const { tenant, user } = await createTestTenant({ country: "IN", currency: "INR" })
        actAs(user)
        const sales = await prisma.department.create({ data: { tenantId: tenant.id, name: "Sales" } as never })
        const mk = (name: string, joining: string, extra: Record<string, unknown> = {}) =>
            prisma.employee.create({ data: { tenantId: tenant.id, employeeNumber: name.toUpperCase(), firstName: name, displayName: name, email: `${name}@example.test`, joiningDate: day(joining), ...extra } as never })
        const a = await mk("ana", "2026-02-10", { departmentId: sales.id })
        await mk("ben", "2026-05-01")
        await mk("cy", "2025-06-01", { status: "RESIGNED", exitDate: day("2026-04-30") })
        await mk("dee", "2025-06-01", { status: "TERMINATED" }) // left before last working days were recorded

        const h = await headcount(tenant.id, "2026-04-15")
        expect(h.total).toBe(2) // ana and cy (cy's last day is 30 Apr); ben not yet joined; dee unknown
        expect(h.byDepartment).toEqual([{ name: "No department", count: 1 }, { name: "Sales", count: 1 }])
        expect(h.unknownExit).toBe(1)
        expect((await headcount(tenant.id, "2026-05-01")).total).toBe(2) // ana and ben

        const t = await turnover(tenant.id, 2026)
        expect(t.rows.find((r) => r.month === "2026-02")).toMatchObject({ joiners: 1, leavers: 0, headcountAtEnd: 2 })
        expect(t.rows.find((r) => r.month === "2026-04")).toMatchObject({ joiners: 0, leavers: 1, headcountAtEnd: 2 }) // cy still there on her last day, 30 Apr
        expect(t.rows.find((r) => r.month === "2026-05")).toMatchObject({ joiners: 1, headcountAtEnd: 2 })
        expect(t.unknownExit).toBe(1)

        // Ana: present on 2 Nov (12 minutes late), absent on 3 Nov
        await prisma.attendance.create({ data: { tenantId: tenant.id, employeeId: a.id, date: day("2026-11-02"), status: "LATE", checkIn: new Date("2026-11-02T03:42:00Z"), lateMinutes: 12 } as never })
        await prisma.attendance.create({ data: { tenantId: tenant.id, employeeId: a.id, date: day("2026-11-03"), status: "ABSENT" } as never })
        const reg = await attendanceRegister(tenant.id, "2026-11")
        expect(reg.days).toHaveLength(30)
        expect(reg.rows.map((r) => r.employee).sort()).toEqual(["ana", "ben"])
        const ana = reg.rows.find((r) => r.employee === "ana")!
        expect([ana.marks["2026-11-02"], ana.marks["2026-11-03"]]).toEqual(["P*", "A"])
        expect(ana.absent).toBe(1)
        // Someone joining mid-month: blank before joining, and totals only over their own days
        await mk("eve", "2026-11-20")
        const eve = (await attendanceRegister(tenant.id, "2026-11")).rows.find((r) => r.employee === "eve")!
        expect(eve.marks["2026-11-10"] ?? "").toBe("")
        expect(eve.payable).toBe(11) // 20–30 Nov, no weekend set

        expect(await lateCheckIns(tenant.id, "2026-11-01", "2026-11-30")).toEqual([{ date: "2026-11-02", employee: "ana", number: "ANA", checkIn: "09:12", lateMinutes: 12 }])

        const other = await createTestTenant()
        expect((await headcount(other.tenant.id, "2026-04-15")).total).toBe(0)
    })
})
