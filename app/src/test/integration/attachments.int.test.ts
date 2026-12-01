import { beforeEach, describe, expect, it, vi } from "vitest"

// File storage in memory (the real one is Supabase Storage)
const files = vi.hoisted(() => new Map<string, Buffer>())
vi.mock("@/lib/storage", async (orig) => {
    const real = await orig<typeof import("@/lib/storage")>()
    return {
        ...real,
        storageConfigured: () => true,
        uploadPrivateFile: async (bucket: string, path: string, body: Buffer) => { files.set(`${bucket}/${path}`, body) },
        downloadPrivateFile: async (bucket: string, path: string) => {
            const f = files.get(`${bucket}/${path}`)
            if (!f) throw new Error("missing")
            return f
        },
        signedDownloadUrl: async (bucket: string, path: string) => `https://signed.example/${bucket}/${path}`,
        removeFiles: async (bucket: string, paths: string[]) => { for (const p of paths) files.delete(`${bucket}/${p}`) },
        removeFolder: async (bucket: string, folder: string) => { for (const k of [...files.keys()]) if (k.startsWith(`${bucket}/${folder}/`)) files.delete(k) },
    }
})

import { prisma } from "@/lib/prisma"
import { unwrap } from "@/lib/action-result"
import { attachmentLink, deleteAttachment, listAttachments, setAttachmentEmail, uploadAttachment } from "@/app/actions/attachments"
import { createQuote, deleteQuote } from "@/app/actions/sales/quotes"
import { emailAttachmentsFor } from "@/lib/attachments-server"
import { actAs, addUser, createCustomer, createTestTenant } from "./helpers"

const pdf = (name = "po.pdf") => new File([Buffer.from("%PDF-1.7 test file")], name, { type: "application/pdf" })
const form = (kind: string, docId: string, file: File) => {
    const f = new FormData()
    f.set("kind", kind)
    f.set("docId", docId)
    f.set("file", file)
    return f
}

async function setup() {
    const { tenant, user } = await createTestTenant({ country: "IN", currency: "INR" })
    actAs(user)
    const customer = await createCustomer(tenant.id)
    const q = await createQuote({
        quote_number: `QT-${Math.random().toString(36).slice(2, 8)}`, customer_name: "Acme", customer_email: "", quote_date: "2026-11-01", status: "DRAFT",
        discount: 0, discount_type: "PERCENT", contact_id: customer.id, currency_code: "INR",
        line_items: [{ product_name: "Service", qty: 1, unit_price: 100, tax_percent: 18 }],
    })
    return { tenant, user, quoteId: q.id! }
}

describe("attachments on documents", () => {
    beforeEach(() => files.clear())

    it("attaches, lists, links, ticks for email, and deletes, only within the business", async () => {
        const { tenant, quoteId } = await setup()
        const { id } = unwrap(await uploadAttachment(form("QUOTE", quoteId, pdf("PO <7>.pdf"))))
        const rows = unwrap(await listAttachments("QUOTE", quoteId))
        expect(rows).toMatchObject([{ id, name: "PO 7.pdf", type: "application/pdf", sendWithEmail: true }])
        const saved = await prisma.documentAttachment.findUniqueOrThrow({ where: { id } })
        expect(saved.filePath.startsWith(`tenant-docs/${tenant.id}/`)).toBe(true)
        expect(unwrap(await attachmentLink(id)).url).toContain(saved.filePath)

        // Goes out with the email until it is unticked
        expect(await emailAttachmentsFor(tenant.id, "QUOTE", quoteId)).toMatchObject([{ filename: "PO 7.pdf" }])
        unwrap(await setAttachmentEmail(id, false))
        expect(await emailAttachmentsFor(tenant.id, "QUOTE", quoteId)).toEqual([])

        // Another business can't see, fetch, change or delete it, or attach to this quote
        const other = await createTestTenant()
        actAs(other.user)
        expect(await listAttachments("QUOTE", quoteId)).toMatchObject({ success: false, error: "Document not found" })
        expect(await attachmentLink(id)).toMatchObject({ success: false, error: "Attachment not found" })
        expect(await deleteAttachment(id)).toMatchObject({ success: false, error: "Attachment not found" })
        expect(await uploadAttachment(form("QUOTE", quoteId, pdf()))).toMatchObject({ success: false, error: "Document not found" })

        actAs({ id: (await prisma.user.findFirstOrThrow({ where: { tenantId: tenant.id } })).id, email: "x" })
        unwrap(await deleteAttachment(id))
        expect(files.size).toBe(0)
        expect(await prisma.documentAttachment.count({ where: { tenantId: tenant.id } })).toBe(0)
    })

    it("refuses files that aren't allowed, too many files, and viewers", async () => {
        const { tenant, quoteId } = await setup()
        expect(await uploadAttachment(form("QUOTE", quoteId, new File([Buffer.from("MZ...")], "run.pdf")))).toMatchObject({ success: false, error: expect.stringMatching(/Attach a PDF/) })
        expect(await uploadAttachment(form("NOTE", quoteId, pdf()))).toMatchObject({ success: false, error: "Document not found" })
        for (let i = 0; i < 5; i++) unwrap(await uploadAttachment(form("QUOTE", quoteId, pdf(`f${i}.pdf`))))
        expect(await uploadAttachment(form("QUOTE", quoteId, pdf()))).toMatchObject({ success: false, error: "A document can have up to 5 files" })

        // A member who can edit attaches, but deleting a file is for managers
        const member = await addUser(tenant.id, "USER")
        actAs(member)
        const firstId = unwrap(await listAttachments("QUOTE", quoteId))[0].id
        expect((await deleteAttachment(firstId)).success).toBe(false)
        expect(await prisma.documentAttachment.count({ where: { id: firstId } })).toBe(1)

        const viewer = await addUser(tenant.id, "VIEWER")
        actAs(viewer)
        expect(unwrap(await listAttachments("QUOTE", quoteId))).toHaveLength(5)
        expect((await uploadAttachment(form("QUOTE", quoteId, pdf()))).success).toBe(false)
    })

    it("go with their document when it is deleted", async () => {
        const { tenant, quoteId } = await setup()
        unwrap(await uploadAttachment(form("QUOTE", quoteId, pdf())))
        expect((await deleteQuote(quoteId)).error).toBeNull()
        expect(await prisma.documentAttachment.count({ where: { tenantId: tenant.id } })).toBe(0)
        expect(files.size).toBe(0)
    })
})
