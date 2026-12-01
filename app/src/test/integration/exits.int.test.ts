import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { unwrap } from "@/lib/action-result"
import { addStarterChecklists, deleteChecklist, employeeChecklists, myChecklistTasks, startChecklist, tickChecklistItem, waiveChecklistItem } from "@/app/actions/hr/checklists"
import { updateEmployee } from "@/app/actions/hr"
import { generatePayRun } from "@/app/actions/payroll"
import { cancelExit, completeExit, exitSummary, getEmployeeExit, getExitQuestions, saveExitInterview, saveExitQuestions, startExit } from "@/app/actions/hr/exits"
import { headcount } from "@/lib/report-hr"
import { actAs, addUser, createTestTenant } from "./helpers"

describe("exits (Phase 5 Step 5)", () => {
    it("an exit keeps the person active until every clearance is done or waived, then sets status and last working day", async () => {
        const { tenant, user: admin } = await createTestTenant({ country: "IN", currency: "INR" })
        actAs(admin)
        const staff = await addUser(tenant.id, "USER")
        const asha = await prisma.employee.create({ data: { tenantId: tenant.id, employeeNumber: "E-1", firstName: "Asha", displayName: "Asha", email: staff.email, joiningDate: new Date("2026-01-05T00:00:00Z"), basicSalary: 30000 } as never })
        unwrap(await addStarterChecklists())
        const off = await prisma.checklistTemplate.findFirstOrThrow({ where: { tenantId: tenant.id, kind: "OFFBOARDING" } })
        unwrap(await saveExitQuestions(["Why are you leaving?", "  ", "What could we improve?"]))
        expect(unwrap(await getExitQuestions())).toEqual(["Why are you leaving?", "What could we improve?"])

        expect(await startExit({ employeeId: asha.id, type: "RESIGNATION", noticeDate: "2026-11-01", lastWorkingDay: "2026-10-31" })).toMatchObject({ success: false, error: expect.stringMatching(/before the notice/) })
        expect(await startExit({ employeeId: asha.id, type: "QUIT", noticeDate: "2026-11-01", lastWorkingDay: "2026-11-30" })).toMatchObject({ success: false })
        unwrap(await startExit({ employeeId: asha.id, type: "RESIGNATION", noticeDate: "2026-11-01", lastWorkingDay: "2026-11-30", reason: "Moving city", checklistTemplateId: off.id }))
        expect(await startExit({ employeeId: asha.id, type: "RESIGNATION", noticeDate: "2026-11-01", lastWorkingDay: "2026-11-30" })).toMatchObject({ success: false, error: expect.stringMatching(/already in progress/) })
        // Still active; offboarding tasks are the employee's to tick too
        expect((await prisma.employee.findUniqueOrThrow({ where: { id: asha.id } })).status).toBe("ACTIVE")
        let x = unwrap(await getEmployeeExit(asha.id))!
        expect(x).toMatchObject({ status: "OPEN", lastWorkingDay: "2026-11-30", reason: "Moving city", questions: ["Why are you leaving?", "What could we improve?"], checklist: { done: 0, total: 6, complete: false } })

        // Offboarding only starts with an exit; its clearances can't be deleted while it's open; no status change around it
        expect(await startChecklist({ employeeId: asha.id, templateId: off.id, startDate: "2026-11-01" })).toMatchObject({ success: false, error: expect.stringMatching(/starts with the exit/) })
        expect(await deleteChecklist((await prisma.employeeExit.findUniqueOrThrow({ where: { id: x.id } })).checklistId!)).toMatchObject({ success: false, error: expect.stringMatching(/exit in progress/) })
        expect(await updateEmployee(asha.id, { status: "TERMINATED", exitDate: "2026-11-15" })).toMatchObject({ success: false, error: expect.stringMatching(/exit is in progress/) })

        // Can't complete with clearances open
        expect(await completeExit(x.id)).toMatchObject({ success: false, error: expect.stringMatching(/6 offboarding tasks are still open/) })
        unwrap(await saveExitInterview(x.id, [{ question: "Why are you leaving?", answer: "Moving city" }, { question: "What could we improve?", answer: "" }]))

        // The employee sees their own offboarding tasks, never the exit itself
        actAs(staff)
        expect(unwrap(await myChecklistTasks()).length).toBe(2)
        expect(await getEmployeeExit(asha.id)).toMatchObject({ success: false })
        actAs(admin)
        const [cl] = unwrap(await employeeChecklists(asha.id)).filter((c) => c.kind === "OFFBOARDING")
        for (const [n, i] of cl.items.entries()) unwrap(n === 0 ? await waiveChecklistItem(i.id, "Nothing to hand over") : await tickChecklistItem(i.id, true))
        unwrap(await completeExit(x.id))
        const e = await prisma.employee.findUniqueOrThrow({ where: { id: asha.id } })
        expect([e.status, e.exitDate?.toISOString().slice(0, 10)]).toEqual(["RESIGNED", "2026-11-30"])
        expect((await headcount(tenant.id, "2026-12-01")).total).toBe(0)
        expect((await headcount(tenant.id, "2026-11-30")).total).toBe(1)
        x = unwrap(await getEmployeeExit(asha.id))!
        expect(x.interview[0]).toEqual({ question: "Why are you leaving?", answer: "Moving city" })
        expect(await completeExit(x.id)).toMatchObject({ success: false })
        expect(await startExit({ employeeId: asha.id, type: "TERMINATION", noticeDate: "2026-12-01", lastWorkingDay: "2026-12-01" })).toMatchObject({ success: false, error: expect.stringMatching(/already left/) })
        expect(unwrap(await exitSummary()).rows.map((r) => r.status)).toEqual(["COMPLETED"])

        // A withdrawn resignation: cancelled, offboarding tasks removed, the person stays
        const ben = await prisma.employee.create({ data: { tenantId: tenant.id, employeeNumber: "E-2", firstName: "Ben", displayName: "Ben", email: "ben@example.test", basicSalary: 30000 } as never })
        const b = unwrap(await startExit({ employeeId: ben.id, type: "RESIGNATION", noticeDate: "2026-12-01", lastWorkingDay: "2099-12-31" }))
        // Not before the last working day: until then they're still working
        expect(await completeExit(b.id)).toMatchObject({ success: false, error: expect.stringMatching(/on or after the last working day/) })
        unwrap(await cancelExit(b.id))
        expect(unwrap(await getEmployeeExit(ben.id))).toBeNull()
        expect((await prisma.employee.findUniqueOrThrow({ where: { id: ben.id } })).status).toBe("ACTIVE")

        // Payroll: someone who left on 20 Nov is paid for November up to that day; Asha (left 30 Nov) for the whole month
        const cy = await prisma.employee.create({ data: { tenantId: tenant.id, employeeNumber: "E-3", firstName: "Cy", displayName: "Cy", email: "cy@example.test", basicSalary: 30000, joiningDate: new Date("2026-01-05T00:00:00Z") } as never })
        const c = unwrap(await startExit({ employeeId: cy.id, type: "TERMINATION", noticeDate: "2026-11-10", lastWorkingDay: "2026-11-20" }))
        unwrap(await completeExit(c.id))
        expect((await generatePayRun(11, 2026, "2026-11-30")).success).toBe(true)
        const slip = (id: string) => prisma.payslip.findFirstOrThrow({ where: { tenantId: tenant.id, employeeId: id } })
        expect([Number((await slip(cy.id)).unpaidLeaveDays), Number((await slip(cy.id)).unpaidLeaveDeduction)]).toEqual([10, 10000])
        expect(Number((await slip(asha.id)).unpaidLeaveDays)).toBe(0)
        // A rehire starts afresh: the old completed exit isn't shown once they're active again
        unwrap(await updateEmployee(asha.id, { status: "ACTIVE" }))
        expect(unwrap(await getEmployeeExit(asha.id))).toBeNull()

        // Not for staff or other businesses
        actAs(staff)
        expect(await startExit({ employeeId: ben.id, type: "RESIGNATION", noticeDate: "2026-12-01", lastWorkingDay: "2026-12-31" })).toMatchObject({ success: false })
        const other = await createTestTenant()
        actAs(other.user)
        expect(await getEmployeeExit(asha.id)).toMatchObject({ success: false })
        expect(await completeExit(b.id)).toMatchObject({ success: false })
    })
})
