import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { unwrap } from "@/lib/action-result"
import { createEmployee, updateEmployee } from "@/app/actions/hr"
import { generatePayRun } from "@/app/actions/payroll"
import { deleteSalaryRevision, listSalaryRevisions, reviseSalary } from "@/app/actions/hr/salary"
import { applyDueSalaryRevisions } from "@/lib/salary"
import { actAs, addUser, createTestTenant } from "./helpers"

const gross = async (tenantId: string, employeeId: string, month: number) =>
    Number((await prisma.payslip.findFirstOrThrow({ where: { tenantId, employeeId, periodMonth: month } })).totalGross) +
    Number((await prisma.payslip.findFirstOrThrow({ where: { tenantId, employeeId, periodMonth: month } })).unpaidLeaveDeduction)

describe("salary revisions", () => {
    it("history from joining, revisions back-dated and future, payroll pays each month at the salary in force on its last day", async () => {
        const { tenant, user } = await createTestTenant({ country: "IN", currency: "INR" })
        actAs(user)
        const e = unwrap(await createEmployee({ firstName: "Asha", email: "asha@example.test", joiningDate: "2026-01-05", basicSalary: 30000 })).employee
        let h = unwrap(await listSalaryRevisions(e.id))
        expect(h.rows.map((r) => [r.effectiveDate, r.monthlySalary, r.previousSalary])).toEqual([["2026-01-05", 30000, null]])

        // Back-dated to 15 Sep: September (in force on 30 Sep) onwards is paid at 36,000; August stays 30,000
        unwrap(await reviseSalary({ employeeId: e.id, effectiveDate: "2026-09-15", monthlySalary: 36000, reason: "Annual review" }))
        // A future one: not today's salary yet
        unwrap(await reviseSalary({ employeeId: e.id, effectiveDate: "2099-01-01", monthlySalary: 50000 }))
        h = unwrap(await listSalaryRevisions(e.id))
        expect(h.rows.map((r) => [r.effectiveDate, r.monthlySalary, r.previousSalary, r.inForce, r.upcoming])).toEqual([
            ["2099-01-01", 50000, 36000, false, true],
            ["2026-09-15", 36000, 30000, true, false],
            ["2026-01-05", 30000, null, false, false],
        ])
        expect(Number((await prisma.employee.findUniqueOrThrow({ where: { id: e.id } })).basicSalary)).toBe(36000)
        expect(await reviseSalary({ employeeId: e.id, effectiveDate: "2025-12-31", monthlySalary: 1 })).toMatchObject({ success: false, error: expect.stringMatching(/joining/) })
        expect(await reviseSalary({ employeeId: e.id, effectiveDate: "2026-02-31", monthlySalary: 1 })).toMatchObject({ success: false })

        expect((await generatePayRun(8, 2026, "2026-08-31")).success).toBe(true)
        expect((await generatePayRun(9, 2026, "2026-09-30")).success).toBe(true)
        expect(await gross(tenant.id, e.id, 8)).toBe(30000)
        expect(await gross(tenant.id, e.id, 9)).toBe(36000)

        // The daily job doesn't bring the future salary forward
        await applyDueSalaryRevisions()
        expect(Number((await prisma.employee.findUniqueOrThrow({ where: { id: e.id } })).basicSalary)).toBe(36000)

        // Changing it on the employee form is a revision from today; removing it isn't allowed
        unwrap(await updateEmployee(e.id, { basicSalary: 40000 }))
        expect(unwrap(await listSalaryRevisions(e.id)).rows.some((r) => r.monthlySalary === 40000 && r.reason === "Changed on the employee form")).toBe(true)
        expect(await updateEmployee(e.id, { basicSalary: null })).toMatchObject({ success: false })

        // Deleting the September entry: the next entry's "previous" follows, and today's salary is unchanged
        const sep = unwrap(await listSalaryRevisions(e.id)).rows.find((r) => r.effectiveDate === "2026-09-15")!
        unwrap(await deleteSalaryRevision(sep.id))
        const rows = unwrap(await listSalaryRevisions(e.id)).rows
        expect(rows.find((r) => r.monthlySalary === 40000)?.previousSalary).toBe(30000)

        // The first entry can't be deleted
        const first = unwrap(await listSalaryRevisions(e.id)).rows.at(-1)!
        expect(await deleteSalaryRevision(first.id)).toMatchObject({ success: false, error: expect.stringMatching(/first salary entry/) })
        // An entry added before a later one: the later one's "from" follows
        unwrap(await reviseSalary({ employeeId: e.id, effectiveDate: "2026-06-01", monthlySalary: 33000 }))
        const after = unwrap(await listSalaryRevisions(e.id)).rows
        expect(after.find((r) => r.effectiveDate > "2026-06-01" && r.effectiveDate < "2099-01-01")?.previousSalary).toBe(33000)

        // Not joined yet: a salary typed on the form starts on the joining day (not today), so it's the one paid
        const later = unwrap(await createEmployee({ firstName: "Ben", email: "ben@example.test", joiningDate: "2099-03-10", basicSalary: 100 })).employee
        unwrap(await updateEmployee(later.id, { basicSalary: 120 }))
        expect(unwrap(await listSalaryRevisions(later.id)).rows.map((r) => [r.effectiveDate, r.monthlySalary])).toEqual([["2099-03-10", 120]])
        // Moving the joining day moves the first entry with it
        unwrap(await updateEmployee(later.id, { joiningDate: "2099-02-01" }))
        expect(unwrap(await listSalaryRevisions(later.id)).rows.map((r) => r.effectiveDate)).toEqual(["2099-02-01"])
        // No salary before: the first one set later starts on the joining day, so earlier months have it too
        const noPay = unwrap(await createEmployee({ firstName: "Cy", email: "cy@example.test", joiningDate: "2026-02-01" })).employee
        unwrap(await updateEmployee(noPay.id, { basicSalary: 20000 }))
        expect(unwrap(await listSalaryRevisions(noPay.id)).rows.map((r) => r.effectiveDate)).toEqual(["2026-02-01"])

        // Only Full HR; other businesses see nothing
        const staff = await addUser(tenant.id, "USER")
        actAs(staff)
        expect(await listSalaryRevisions(e.id)).toMatchObject({ success: false })
        const other = await createTestTenant()
        actAs(other.user)
        expect(await listSalaryRevisions(e.id)).toMatchObject({ success: false })
        expect(await reviseSalary({ employeeId: e.id, effectiveDate: "2026-10-01", monthlySalary: 1 })).toMatchObject({ success: false })
    })
})
