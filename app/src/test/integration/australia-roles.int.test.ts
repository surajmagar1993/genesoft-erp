import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { approvePayRun, generatePayRun, getPayrollOverview, getPayslipDetails, recordSuperReceived } from "@/app/actions/payroll"
import { getHROverview } from "@/app/actions/hr"
import { getEmployeePortalData } from "@/app/actions/hr/portal"
import { unwrap } from "@/lib/action-result"
import { actAs, addUser, createTestTenant } from "./helpers"

const person = (tenantId: string, name: string, userId?: string) =>
    prisma.employee.create({ data: { tenantId, employeeNumber: name, firstName: name, displayName: name, email: `${name.toLowerCase()}@example.test`, basicSalary: 6000, status: "ACTIVE", joiningDate: new Date(Date.UTC(2024, 0, 1)), userId, bankDetails: { bankName: "Bank", accountNumber: "123456789" } } as never })

describe("Australian payroll by role (QA AU-029): staff, line manager, payroll manager", () => {
    it("only managers with Full HR or Full Payroll see other people's pay; everyone sees their own", async () => {
        const { tenant, user: admin } = await createTestTenant({ country: "AU", currency: "AUD" })
        const staff = await addUser(tenant.id, "USER") // default access: HR Edit
        const lineManager = await addUser(tenant.id, "MANAGER")
        const payrollManager = await addUser(tenant.id, "MANAGER")
        await prisma.tenant.update({ where: { id: tenant.id }, data: { settings: { team: { access: {
            [lineManager.id]: { hr: "VIEW", payroll: "NONE" },
            [payrollManager.id]: { hr: "VIEW", payroll: "FULL" },
        } } } } as never })
        const mine = await person(tenant.id, "Mia", staff.id)
        const other = await person(tenant.id, "Noah")
        actAs(admin)
        unwrap(await generatePayRun(7, 2026, "2026-07-31"))
        const run = await prisma.payrollRun.findFirstOrThrow({ where: { tenantId: tenant.id } })
        unwrap(await approvePayRun(run.id))
        const otherSlip = await prisma.payslip.findFirstOrThrow({ where: { employeeId: other.id } })

        const salaries = async () => (await getHROverview()).employees.map((e) => [e.displayName, e.basicSalary])
        const leaks = async () => JSON.stringify(await getHROverview()).includes("123456789")

        // Staff: own payslip and salary in My Space, nobody else's, no payroll screen
        actAs(staff)
        expect(await salaries()).toEqual([["Mia", null], ["Noah", null]])
        expect(await leaks()).toBe(false)
        const own = (await getEmployeePortalData(mine.id))!
        expect([own.employee.basicSalary, own.payslips.length, own.payslips[0].superAmount]).toEqual([6000, 1, 720])
        const notMine = await getEmployeePortalData(other.id)
        // HR Edit lets staff act for a colleague in My Space (leave, attendance), but not see their pay
        expect([notMine!.employee.id, notMine!.employee.basicSalary, notMine!.payslips.length]).toEqual([other.id, null, 0])
        await expect(getPayrollOverview()).rejects.toThrow()
        await expect(getPayslipDetails(otherSlip.id)).rejects.toThrow()

        // Line manager (HR view, no payroll): sees people, not pay
        actAs(lineManager)
        expect(await salaries()).toEqual([["Mia", null], ["Noah", null]])
        await expect(getPayrollOverview()).rejects.toThrow()
        expect((await recordSuperReceived(run.id, "2026-08-05")).success).toBe(false)

        // Payroll manager: salaries, pay runs, payslips and super; bank account never sent to the HR screen
        actAs(payrollManager)
        expect(await salaries()).toEqual([["Mia", 6000], ["Noah", 6000]])
        expect(await leaks()).toBe(false)
        expect((await getPayrollOverview()).payRuns[0].superTotal).toBe(1440)
        expect(Number((await getPayslipDetails(otherSlip.id))!.slip.superAmount)).toBe(720)
        unwrap(await recordSuperReceived(run.id, "2026-08-05"))
    })
})
