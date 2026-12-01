"use server"

import { revalidatePath } from "next/cache"
import { prisma } from "@/lib/prisma"
import { getTenantId, getTenantWriterId } from "@/lib/get-tenant-id"
import { getCurrentUser } from "@/lib/current-user"
import { safeAction } from "@/lib/safe-action"
import { logTenantAudit } from "@/lib/tenant-audit"
import { isRecordId, isUuid } from "@/lib/utils"
import { removeFiles, signedDownloadUrl, storageConfigured, uploadPrivateFile } from "@/lib/storage"
import { ATTACHMENT_BUCKET, attachmentFolder } from "@/lib/attachments-server"
import { MAX_ATTACHMENTS, MAX_ATTACHMENT_BYTES, attachmentFileKind, cleanFileName, emailableKind, isAttachmentKind, type AttachmentKind } from "@/lib/attachments"

/** Each kind follows its own module's access (sales documents: Sales; bills: Finance) */
const MODULE_OF: Record<AttachmentKind, "sales" | "finance"> = { INVOICE: "sales", QUOTE: "sales", ORDER: "sales", BILL: "finance" }
const PATH_OF: Record<AttachmentKind, string> = { INVOICE: "/sales/invoices", QUOTE: "/sales/quotes", ORDER: "/sales/orders", BILL: "/finance/bills" }

export interface AttachmentRow {
    id: string
    name: string
    size: number
    type: string
    sendWithEmail: boolean
    uploadedAt: string
}

/** The document exists and is this business's (ids from the URL/browser are never trusted) */
async function assertDocument(tenantId: string, kind: AttachmentKind, docId: string): Promise<void> {
    const ok = kind === "INVOICE" ? isRecordId(docId) : isUuid(docId)
    const where = { id: docId, tenantId }
    const found = !ok ? 0
        : kind === "INVOICE" ? await prisma.invoice.count({ where })
        : kind === "QUOTE" ? await prisma.quote.count({ where })
        : kind === "ORDER" ? await prisma.salesOrder.count({ where })
        : await prisma.bill.count({ where })
    if (!found) throw new Error("Document not found")
}

function kindOf(raw: unknown): AttachmentKind {
    if (!isAttachmentKind(raw)) throw new Error("Document not found")
    return raw
}

async function _listAttachments(rawKind: string, docId: string): Promise<AttachmentRow[]> {
    const kind = kindOf(rawKind)
    const tenantId = await getTenantId(MODULE_OF[kind])
    await assertDocument(tenantId, kind, docId)
    const rows = await prisma.documentAttachment.findMany({ where: { tenantId, docKind: kind, docId }, orderBy: { createdAt: "asc" } })
    return rows.map((r) => ({ id: r.id, name: r.fileName, size: r.sizeBytes, type: r.contentType, sendWithEmail: r.sendWithEmail, uploadedAt: r.createdAt.toISOString() }))
}

async function _uploadAttachment(form: FormData): Promise<{ id: string }> {
    const kind = kindOf(form.get("kind"))
    const docId = String(form.get("docId") || "")
    const tenantId = await getTenantWriterId(MODULE_OF[kind])
    await assertDocument(tenantId, kind, docId)
    const file = form.get("file")
    if (!(file instanceof File) || file.size === 0) throw new Error("Choose a file to attach")
    if (file.size > MAX_ATTACHMENT_BYTES) throw new Error("A file can be up to 4 MB")
    if ((await prisma.documentAttachment.count({ where: { tenantId, docKind: kind, docId } })) >= MAX_ATTACHMENTS) throw new Error(`A document can have up to ${MAX_ATTACHMENTS} files`)
    const buf = Buffer.from(await file.arrayBuffer())
    const fileKind = attachmentFileKind(buf, file.name)
    if (!fileKind) throw new Error("Attach a PDF, an image (PNG, JPG, WebP) or a Word or Excel file")
    if (!storageConfigured()) throw new Error("File uploads aren't set up yet, so the file can't be stored")

    const path = `${attachmentFolder(tenantId)}/${crypto.randomUUID()}.${fileKind.ext}`
    await uploadPrivateFile(ATTACHMENT_BUCKET, path, buf, fileKind.type)
    const user = await getCurrentUser()
    const row = await prisma.documentAttachment.create({
        data: { tenantId, docKind: kind, docId, fileName: cleanFileName(file.name), filePath: path, contentType: fileKind.type, sizeBytes: buf.length, sendWithEmail: emailableKind(kind), uploadedBy: user?.id ?? null },
        select: { id: true },
    }).catch(async (error) => {
        await removeFiles(ATTACHMENT_BUCKET, [path]) // no file left without its row
        throw error
    })
    // Two uploads at once can both pass the count: the later one gives way
    const ids = (await prisma.documentAttachment.findMany({ where: { tenantId, docKind: kind, docId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true } })).map((r) => r.id)
    if (ids.indexOf(row.id) >= MAX_ATTACHMENTS) {
        await prisma.documentAttachment.deleteMany({ where: { id: row.id, tenantId } })
        await removeFiles(ATTACHMENT_BUCKET, [path])
        throw new Error(`A document can have up to ${MAX_ATTACHMENTS} files`)
    }
    revalidatePath(`${PATH_OF[kind]}/${docId}`)
    return row
}

/** Writers: an attachment of their business, with the access its document needs */
async function attachmentForWriter(id: string) {
    const row = isUuid(id) ? await prisma.documentAttachment.findUnique({ where: { id } }) : null
    if (!row || !isAttachmentKind(row.docKind)) throw new Error("Attachment not found")
    const tenantId = await getTenantWriterId(MODULE_OF[row.docKind])
    if (row.tenantId !== tenantId) throw new Error("Attachment not found")
    return { row, kind: row.docKind as AttachmentKind, tenantId }
}

async function _deleteAttachment(id: string): Promise<{ done: true }> {
    const { row, kind, tenantId } = await attachmentForWriter(id)
    const { count } = await prisma.documentAttachment.deleteMany({ where: { id: row.id, tenantId } })
    if (count) {
        await removeFiles(ATTACHMENT_BUCKET, [row.filePath])
        await logTenantAudit(tenantId, "ATTACHMENT_DELETED", { target: { type: kind.toLowerCase(), id: row.docId }, metadata: { file: row.fileName } })
    }
    revalidatePath(`${PATH_OF[kind]}/${row.docId}`)
    return { done: true }
}

async function _setAttachmentEmail(id: string, sendWithEmail: boolean): Promise<{ done: true }> {
    const { row, kind, tenantId } = await attachmentForWriter(id)
    if (!emailableKind(kind)) throw new Error("Bills aren't emailed")
    await prisma.documentAttachment.updateMany({ where: { id: row.id, tenantId }, data: { sendWithEmail: sendWithEmail === true } })
    return { done: true }
}

/** A short-lived link to download the file (anyone who can view its document) */
async function _attachmentLink(id: string): Promise<{ url: string }> {
    const row = isUuid(id) ? await prisma.documentAttachment.findUnique({ where: { id } }) : null
    if (!row || !isAttachmentKind(row.docKind)) throw new Error("Attachment not found")
    const tenantId = await getTenantId(MODULE_OF[row.docKind])
    if (row.tenantId !== tenantId) throw new Error("Attachment not found")
    return { url: await signedDownloadUrl(ATTACHMENT_BUCKET, row.filePath, 120) }
}

export async function listAttachments(...args: Parameters<typeof _listAttachments>) {
    return safeAction(() => _listAttachments(...args))
}
export async function uploadAttachment(...args: Parameters<typeof _uploadAttachment>) {
    return safeAction(() => _uploadAttachment(...args))
}
export async function deleteAttachment(...args: Parameters<typeof _deleteAttachment>) {
    return safeAction(() => _deleteAttachment(...args))
}
export async function setAttachmentEmail(...args: Parameters<typeof _setAttachmentEmail>) {
    return safeAction(() => _setAttachmentEmail(...args))
}
export async function attachmentLink(...args: Parameters<typeof _attachmentLink>) {
    return safeAction(() => _attachmentLink(...args))
}
