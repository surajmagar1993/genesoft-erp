import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { unwrap } from "@/lib/action-result"
import { addStarterLetterTemplates, deleteLetter, issueLetter, letterDraft } from "@/app/actions/hr/letters"
import { declineLetterRequest, listLetterRequests, myLetterRequests, requestLetter } from "@/app/actions/hr/letter-requests"
import { actAs, addUser, createTestTenant } from "./helpers"

describe("letter requests (Phase 5 Step 6)", () => {
    it("an employee asks, HR issues (purpose filled, request answered once) or declines with a reason", async () => {
        const { tenant, user: admin } = await createTestTenant({ country: "IN", currency: "INR" })
        const staff = await addUser(tenant.id, "USER")
        const asha = await prisma.employee.create({ data: { tenantId: tenant.id, employeeNumber: "E-1", firstName: "Asha", displayName: "Asha", email: staff.email } as never })
        const ben = await prisma.employee.create({ data: { tenantId: tenant.id, employeeNumber: "E-2", firstName: "Ben", displayName: "Ben", email: "ben@example.test" } as never })

        actAs(staff)
        expect(await requestLetter({ kind: "OFFER", purpose: "x" })).toMatchObject({ success: false }) // not one you can ask for
        expect(await requestLetter({ kind: "BONAFIDE", purpose: "  " })).toMatchObject({ success: false, error: expect.stringMatching(/what the letter is for/) })
        const r1 = unwrap(await requestLetter({ kind: "BONAFIDE", purpose: "Opening a bank account" }))
        const r2 = unwrap(await requestLetter({ kind: "ADDRESS_PROOF", purpose: "Rental agreement" }))
        expect(unwrap(await myLetterRequests()).map((r) => r.status)).toEqual(["PENDING", "PENDING"])
        expect(await listLetterRequests()).toMatchObject({ success: false }) // HR only

        actAs(admin)
        unwrap(await addStarterLetterTemplates())
        const bonafide = (await prisma.letterTemplate.findFirstOrThrow({ where: { tenantId: tenant.id, kind: "BONAFIDE" } })).id
        // The purpose fills {purpose}; a request of someone else can't be used
        const draft = unwrap(await letterDraft({ kind: "employee", id: asha.id }, bonafide, r1.id))
        expect(draft.fields.find((f) => f.name === "purpose")?.value).toBe("Opening a bank account")
        expect(await letterDraft({ kind: "employee", id: ben.id }, bonafide, r1.id)).toMatchObject({ success: false, error: expect.stringMatching(/request not found/) })
        const values = { signatoryName: "A", signatoryTitle: "B", designation: "Accountant" }
        // Only a template of the kind asked for answers it
        const offer = (await prisma.letterTemplate.findFirstOrThrow({ where: { tenantId: tenant.id, kind: "OFFER" } })).id
        expect(await issueLetter({ to: { kind: "employee", id: asha.id }, templateId: offer, letterDate: "2026-12-02", values, requestId: r1.id })).toMatchObject({ success: false, error: expect.stringMatching(/kind of letter/) })
        // Deleting the letter that answered it puts the request back to waiting
        const first = unwrap(await issueLetter({ to: { kind: "employee", id: asha.id }, templateId: bonafide, letterDate: "2026-12-02", values, requestId: r1.id }))
        unwrap(await deleteLetter(first.id))
        expect((await prisma.letterRequest.findUniqueOrThrow({ where: { id: r1.id } })).status).toBe("PENDING")
        const letter = unwrap(await issueLetter({ to: { kind: "employee", id: asha.id }, templateId: bonafide, letterDate: "2026-12-02", values, requestId: r1.id }))
        expect((await prisma.employeeLetter.findUniqueOrThrow({ where: { id: letter.id } })).body).toContain("for Opening a bank account.")
        // Answered once
        expect(await issueLetter({ to: { kind: "employee", id: asha.id }, templateId: bonafide, letterDate: "2026-12-02", values, requestId: r1.id })).toMatchObject({ success: false, error: expect.stringMatching(/already been answered/) })
        expect(await declineLetterRequest(r1.id, "x")).toMatchObject({ success: false })
        expect(await declineLetterRequest(r2.id, " ")).toMatchObject({ success: false })
        unwrap(await declineLetterRequest(r2.id, "We don't keep your home address"))
        expect(unwrap(await listLetterRequests()).map((r) => r.status).sort()).toEqual(["DECLINED", "ISSUED"])

        actAs(staff)
        const mine = unwrap(await myLetterRequests())
        expect(mine.find((r) => r.id === r1.id)).toMatchObject({ status: "ISSUED", letterId: letter.id })
        expect(mine.find((r) => r.id === r2.id)).toMatchObject({ status: "DECLINED", declineReason: "We don't keep your home address" })
        // Up to 5 waiting at once
        for (let i = 0; i < 5; i++) unwrap(await requestLetter({ kind: "OTHER", purpose: `n${i}` }))
        expect(await requestLetter({ kind: "OTHER", purpose: "n6" })).toMatchObject({ success: false, error: expect.stringMatching(/5 requests waiting/) })

        // Another business sees nothing
        const other = await createTestTenant()
        actAs(other.user)
        expect(await declineLetterRequest(mine[0].id, "x")).toMatchObject({ success: false })
        expect(unwrap(await listLetterRequests())).toEqual([])
    })
})
