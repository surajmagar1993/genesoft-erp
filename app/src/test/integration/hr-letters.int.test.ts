import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { unwrap } from "@/lib/action-result"
import { addStarterLetterTemplates, deleteLetterTemplate, getLetter, issueLetter, letterDraft, listLetterTemplates, listLetters, saveLetterTemplate } from "@/app/actions/hr/letters"
import { actAs, addUser, createTestTenant } from "./helpers"

describe("HR letters", () => {
    it("templates, issuing with filled fields, kept as issued, and who can read them", async () => {
        const { tenant, user: admin } = await createTestTenant({ country: "IN", currency: "INR", name: "Fixo Test Co" })
        const staff = await addUser(tenant.id, "USER")
        const dept = await prisma.department.create({ data: { tenantId: tenant.id, name: "Sales" } as never })
        const asha = await prisma.employee.create({ data: { tenantId: tenant.id, employeeNumber: "EMP-1", firstName: "Asha", displayName: "Asha Rao", email: staff.email, joiningDate: new Date("2026-01-05T00:00:00Z"), basicSalary: 50000, currencyCode: "INR", departmentId: dept.id } as never })
        const ben = await prisma.employee.create({ data: { tenantId: tenant.id, employeeNumber: "EMP-2", firstName: "Ben", displayName: "Ben", email: "ben@example.test" } as never })

        actAs(admin)
        expect(unwrap(await addStarterLetterTemplates()).added).toBe(7)
        expect(unwrap(await addStarterLetterTemplates()).added).toBe(0) // not twice
        const id = unwrap(await saveLetterTemplate(null, { kind: "OTHER", title: "Note", body: "{letterDate}\n\nDear {firstName} of {department}, {companyName}. Salary {monthlySalary}. Notice {noticePeriod}. {toString}" })).id
        expect(await saveLetterTemplate(null, { kind: "NOPE", title: "x", body: "y" })).toMatchObject({ success: false })

        const draft = unwrap(await letterDraft({ kind: "employee", id: asha.id }, id))
        expect(Object.fromEntries(draft.fields.map((f) => [f.name, f.value]))).toMatchObject({ firstName: "Asha", department: "Sales", companyName: "Fixo Test Co", noticePeriod: "" })
        // A field left empty blocks issuing
        expect(draft.fields.find((f) => f.name === "toString")?.value).toBe("") // a field named like an object property is just empty
        expect(await issueLetter({ to: { kind: "employee", id: asha.id }, templateId: id, letterDate: "2026-12-02", values: {} })).toMatchObject({ success: false, error: expect.stringMatching(/Notice period/) })
        expect(await issueLetter({ to: { kind: "employee", id: asha.id }, templateId: id, letterDate: "2026-02-31", values: { noticePeriod: "30 days", toString: "x" } })).toMatchObject({ success: false, error: expect.stringMatching(/letter date/) })
        const letter = unwrap(await issueLetter({ to: { kind: "employee", id: asha.id }, templateId: id, letterDate: "2026-12-02", values: { noticePeriod: "30 days", letterDate: "ignored", toString: "end" } }))
        const saved = await prisma.employeeLetter.findUniqueOrThrow({ where: { id: letter.id } })
        expect(saved.body).toBe("2 December 2026\n\nDear Asha of Sales, Fixo Test Co. Salary ₹50,000.00. Notice 30 days. end")
        // Template edits and deletes don't change an issued letter
        unwrap(await saveLetterTemplate(id, { kind: "OTHER", title: "Note", body: "Changed {firstName}" }))
        unwrap(await deleteLetterTemplate(id))
        expect((await prisma.employeeLetter.findUniqueOrThrow({ where: { id: letter.id } })).body).toBe(saved.body)

        // The employee reads their own letters; not anyone else's, and not templates
        actAs(staff)
        expect(unwrap(await listLetters()).map((l) => l.title)).toEqual(["Note"])
        expect(unwrap(await getLetter(letter.id)).letterhead.name).toBe("Fixo Test Co")
        expect(await listLetters({ kind: "employee", id: ben.id })).toMatchObject({ success: false })
        expect(await listLetterTemplates()).toMatchObject({ success: false })
        expect(await issueLetter({ to: { kind: "employee", id: asha.id }, templateId: id, letterDate: "2026-12-02", values: {} })).toMatchObject({ success: false })

        // After leaving, their letters stay readable (relieving, experience)
        await prisma.employee.update({ where: { id: asha.id }, data: { status: "RESIGNED", exitDate: new Date() } })
        expect(unwrap(await listLetters()).length).toBe(1)

        // Another business sees nothing
        const other = await createTestTenant()
        actAs(other.user)
        expect(await getLetter(letter.id)).toMatchObject({ success: false })
        expect(await letterDraft({ kind: "employee", id: asha.id }, (await prisma.letterTemplate.findFirstOrThrow({ where: { tenantId: tenant.id } })).id)).toMatchObject({ success: false })
    })
})
