import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { unwrap } from "@/lib/action-result"
import { hireCandidate } from "@/app/actions/recruitment"
import { addStarterLetterTemplates, issueLetter, letterDraft, listLetters } from "@/app/actions/hr/letters"
import { addStarterChecklists, checklistSummary, deleteChecklist, employeeChecklists, listChecklistTemplates, myChecklistTasks, saveChecklistTemplate, startChecklist, tickChecklistItem, waiveChecklistItem } from "@/app/actions/hr/checklists"
import { actAs, addUser, createTestTenant } from "./helpers"

describe("onboarding (Phase 5 Step 4)", () => {
    it("offer letter to a candidate moves to the employee on hire; checklist tasks ticked by their owners; complete when all done or waived", async () => {
        const { tenant, user: admin } = await createTestTenant({ country: "IN", currency: "INR" })
        actAs(admin)
        const dept = await prisma.department.create({ data: { tenantId: tenant.id, name: "Accounts" } as never })
        const job = await prisma.jobOpening.create({ data: { tenantId: tenant.id, jobCode: "J-1", title: "Accountant", departmentId: dept.id, currencyCode: "INR" } as never })
        const cand = await prisma.jobApplicant.create({ data: { tenantId: tenant.id, jobOpeningId: job.id, applicantNumber: "C-1", fullName: "Ria Shah", email: "ria@example.test", stage: "INTERVIEWING" } as never })

        // Offer letter: only at Offered; salary and start date typed by HR
        unwrap(await addStarterLetterTemplates())
        const offer = (await prisma.letterTemplate.findFirstOrThrow({ where: { tenantId: tenant.id, kind: "OFFER" } })).id
        expect(await letterDraft({ kind: "candidate", id: cand.id }, offer)).toMatchObject({ success: false, error: expect.stringMatching(/Offered/) })
        await prisma.jobApplicant.update({ where: { id: cand.id }, data: { stage: "OFFERED" } })
        const draft = Object.fromEntries(unwrap(await letterDraft({ kind: "candidate", id: cand.id }, offer)).fields.map((f) => [f.name, f.value]))
        expect(draft).toMatchObject({ employeeName: "Ria Shah", designation: "Accountant", department: "Accounts", monthlySalary: "", joiningDate: "" })
        const letter = unwrap(await issueLetter({ to: { kind: "candidate", id: cand.id }, templateId: offer, letterDate: "2026-12-02", values: { monthlySalary: "₹50,000.00", joiningDate: "4 January 2027", probationPeriod: "3 months", acceptBy: "10 December 2026", signatoryName: "A", signatoryTitle: "B" } }))
        expect(unwrap(await listLetters({ kind: "candidate", id: cand.id })).map((l) => l.id)).toEqual([letter.id])

        const { employeeId } = unwrap(await hireCandidate(cand.id, { firstName: "Ria", lastName: "Shah", email: "ria@work.test", joiningDate: "2027-01-04", basicSalary: 50000 }))
        expect(unwrap(await listLetters({ kind: "employee", id: employeeId })).map((l) => l.id)).toEqual([letter.id]) // moved on hire
        expect(await letterDraft({ kind: "candidate", id: cand.id }, offer)).toMatchObject({ success: false, error: expect.stringMatching(/employee page/) })

        // Checklists
        expect(unwrap(await addStarterChecklists()).added).toBe(2)
        expect(await saveChecklistTemplate(null, { kind: "ONBOARDING", name: "Bad", items: [{ title: "x", owner: "BOSS", dueDays: 0 }] })).toMatchObject({ success: false })
        const tplId = unwrap(await saveChecklistTemplate(null, { kind: "ONBOARDING", name: "Short", items: [{ title: "Docs", owner: "EMPLOYEE", dueDays: 2 }, { title: "Laptop", owner: "MANAGER", dueDays: 0 }, { title: "Email", owner: "HR", dueDays: 0 }] })).id
        expect(unwrap(await listChecklistTemplates("ONBOARDING")).length).toBe(2)

        // Ria reports to Max; both have logins
        const riaUser = await addUser(tenant.id, "USER")
        const maxUser = await addUser(tenant.id, "USER")
        const max = await prisma.employee.create({ data: { tenantId: tenant.id, employeeNumber: "EMP-9", firstName: "Max", displayName: "Max", email: maxUser.email } as never })
        await prisma.employee.update({ where: { id: employeeId }, data: { managerId: max.id, email: riaUser.email } })

        unwrap(await startChecklist({ employeeId, templateId: tplId, startDate: "2027-01-04" }))
        expect(await startChecklist({ employeeId, templateId: tplId, startDate: "2027-01-04" })).toMatchObject({ success: false, error: expect.stringMatching(/already started/) })
        const [c] = unwrap(await employeeChecklists(employeeId))
        expect(c.items.map((i) => [i.title, i.dueDate])).toEqual([["Docs", "2027-01-06"], ["Laptop", "2027-01-04"], ["Email", "2027-01-04"]])
        const id = (t: string) => c.items.find((i) => i.title === t)!.id

        // Ria ticks her own task, not the manager's or HR's
        actAs(riaUser)
        expect(unwrap(await myChecklistTasks()).map((t) => t.title)).toEqual(["Docs"])
        unwrap(await tickChecklistItem(id("Docs"), true))
        expect(await tickChecklistItem(id("Laptop"), true)).toMatchObject({ success: false })
        expect(await waiveChecklistItem(id("Email"), "n/a")).toMatchObject({ success: false })
        // Max ticks the manager task for his report
        actAs(maxUser)
        expect(unwrap(await myChecklistTasks()).map((t) => [t.title, t.person])).toEqual([["Laptop", "Ria Shah"]])
        unwrap(await tickChecklistItem(id("Laptop"), true))
        expect(await tickChecklistItem(id("Docs"), false)).toMatchObject({ success: false })

        // HR waives the last one (reason needed): complete
        actAs(admin)
        expect(await waiveChecklistItem(id("Email"), "  ")).toMatchObject({ success: false })
        unwrap(await waiveChecklistItem(id("Email"), "Uses a shared mailbox"))
        expect(unwrap(await employeeChecklists(employeeId))[0].completedAt).not.toBeNull()
        expect(unwrap(await checklistSummary("ONBOARDING")).rows[0]).toMatchObject({ done: 3, total: 3 })
        // A waived task isn't anyone's task any more, and can't be ticked
        unwrap(await tickChecklistItem(id("Docs"), false))
        unwrap(await waiveChecklistItem(id("Docs"), "Already on file"))
        actAs(riaUser)
        expect(unwrap(await myChecklistTasks())).toEqual([])
        expect(await tickChecklistItem(id("Docs"), true)).toMatchObject({ success: false })
        actAs(admin)
        // Needed again → open again
        unwrap(await waiveChecklistItem(id("Email"), null))
        expect(unwrap(await employeeChecklists(employeeId))[0].completedAt).toBeNull()

        // Another business: nothing
        const other = await createTestTenant()
        actAs(other.user)
        expect(await employeeChecklists(employeeId)).toMatchObject({ success: false })
        expect(await tickChecklistItem(id("Email"), true)).toMatchObject({ success: false })
        actAs(admin)
        unwrap(await deleteChecklist(c.id))
        expect(unwrap(await employeeChecklists(employeeId))).toEqual([])
    })
})
