import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { generatePayRun } from "@/app/actions/payroll"
import { actAs, createTestTenant } from "./helpers"

const utc = (s: string) => new Date(`${s}T00:00:00Z`)

describe("loss of pay in payroll (Phase 2 Step 6)", () => {
    it("the leave type decides paid or unpaid; marked absences cost pay, unrecorded days don't; joiners lose the days before joining", async () => {
        const { tenant, user } = await createTestTenant({ country: "IN" })
        actAs(user)
        const mk = (n: string, joined: string) => prisma.employee.create({ data: { tenantId: tenant.id, employeeNumber: n, firstName: n, displayName: n, email: `${n}@example.test`, basicSalary: 30000, status: "ACTIVE", joiningDate: utc(joined) } as never })
        const a = await mk("A", "2025-01-01")
        const b = await mk("B", "2026-11-11")
        const c = await mk("C", "2026-11-11") // joins mid-month, no attendance recorded
        const paidType = await prisma.leavePolicy.create({ data: { tenantId: tenant.id, name: "Casual leave", code: "CL", isPaid: true } })
        const unpaidType = await prisma.leavePolicy.create({ data: { tenantId: tenant.id, name: "Unpaid leave", code: "LOP", isPaid: false } })
        // paid or unpaid as approved (the marker set from the type when requested)
        const leave = (leaveTypeId: string, type: "UNPAID" | "CASUAL", start: string, end: string, days: number) =>
            prisma.leave.create({ data: { tenantId: tenant.id, employeeId: a.id, leaveTypeId, type, startDate: utc(start), endDate: utc(end), days, reason: "x", status: "APPROVED" } })
        await leave(paidType.id, "CASUAL", "2026-11-02", "2026-11-03", 2)
        await leave(unpaidType.id, "UNPAID", "2026-11-09", "2026-11-09", 1)
        // switching the paid type to unpaid afterwards doesn't change leave already approved
        await prisma.leavePolicy.update({ where: { id: paidType.id }, data: { isPaid: false } })
        // an absence marked before B joined isn't docked twice
        await prisma.attendance.create({ data: { tenantId: tenant.id, employeeId: b.id, date: utc("2026-11-05"), status: "ABSENT" } })
        await prisma.attendance.create({ data: { tenantId: tenant.id, employeeId: a.id, date: utc("2026-11-16"), status: "ABSENT" } })

        await generatePayRun(11, 2026, "2026-11-30")
        const slip = (id: string) => prisma.payslip.findFirstOrThrow({ where: { tenantId: tenant.id, employeeId: id } })
        const sa = await slip(a.id)
        // 1 unpaid leave day + 1 marked absence; 2 paid leave days; nothing else recorded is docked
        expect([Number(sa.paidLeaveDays), Number(sa.unpaidLeaveDays), Number(sa.unpaidLeaveDeduction)]).toEqual([2, 2, 2000])
        // joined 11 Nov: 1–10 Nov not paid
        expect(Number((await slip(b.id)).unpaidLeaveDays)).toBe(10) // the absence before joining isn't counted again
        const sc = await slip(c.id)
        expect([Number(sc.unpaidLeaveDays), Number(sc.presentDays)]).toEqual([10, 20])
        expect((await prisma.payrollRun.findFirstOrThrow({ where: { tenantId: tenant.id } })).employeeCount).toBe(3)
    })

    it("people on probation or on leave are on the pay run; their pay follows leave and attendance", async () => {
        const { tenant, user } = await createTestTenant({ country: "IN" })
        actAs(user)
        const mk = (n: string, status: string) => prisma.employee.create({ data: { tenantId: tenant.id, employeeNumber: n, firstName: n, displayName: n, email: `${n}@example.test`, basicSalary: 30000, status, joiningDate: utc("2025-01-01") } as never })
        const p = await mk("P", "PROBATION")
        const l = await mk("L", "ON_LEAVE")
        const gone = await mk("G", "TERMINATED")
        await prisma.employee.update({ where: { id: gone.id }, data: { exitDate: utc("2026-10-31") } })
        const unpaid = await prisma.leavePolicy.create({ data: { tenantId: tenant.id, name: "Unpaid leave", code: "LOP", isPaid: false } })
        await prisma.leave.create({ data: { tenantId: tenant.id, employeeId: l.id, leaveTypeId: unpaid.id, type: "UNPAID", startDate: utc("2026-11-02"), endDate: utc("2026-11-04"), days: 3, reason: "x", status: "APPROVED" } })

        await generatePayRun(11, 2026, "2026-11-30")
        const slips = await prisma.payslip.findMany({ where: { tenantId: tenant.id } })
        expect(slips.map((s) => s.employeeId).sort()).toEqual([p.id, l.id].sort()) // left in October: not on November's run
        expect(Number(slips.find((s) => s.employeeId === p.id)!.unpaidLeaveDays)).toBe(0)
        expect(Number(slips.find((s) => s.employeeId === l.id)!.unpaidLeaveDays)).toBe(3)
    })
})
