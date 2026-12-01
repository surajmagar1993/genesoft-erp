import { prisma } from "@/lib/prisma"
import { downloadPrivateFile, removeFiles } from "@/lib/storage"
import { reportCaught } from "@/lib/error-reporting"
import type { AttachmentKind } from "@/lib/attachments"

export const ATTACHMENT_BUCKET = "site-private"
export const attachmentFolder = (tenantId: string) => `tenant-docs/${tenantId}`

/** Deletes stored files; a failure goes to System Logs (a "deleted" customer file must not linger unseen) */
export async function removeAttachmentFiles(paths: string[], ids: Record<string, string>): Promise<void> {
    if (!(await removeFiles(ATTACHMENT_BUCKET, paths))) {
        await reportCaught(new Error(`Storage didn't delete ${paths.length} attachment file(s): ${paths.join(", ")}`), "removeAttachmentFiles", ids)
    }
}

/** Removes a document's attachments and their files once the document is deleted. Never throws. */
export async function removeDocumentAttachments(tenantId: string, kind: AttachmentKind, docId: string): Promise<void> {
    try {
        const rows = await prisma.documentAttachment.findMany({ where: { tenantId, docKind: kind, docId }, select: { filePath: true } })
        if (!rows.length) return
        await prisma.documentAttachment.deleteMany({ where: { tenantId, docKind: kind, docId } })
        await removeAttachmentFiles(rows.map((r) => r.filePath), { tenantId, kind, docId })
    } catch (err) {
        await reportCaught(err, "removeDocumentAttachments", { tenantId, kind, docId })
    }
}

/** The files marked "send with email", ready for Resend. Throws a message for the user if one can't be read. */
export async function emailAttachmentsFor(tenantId: string, kind: AttachmentKind, docId: string): Promise<{ filename: string; content: Buffer }[]> {
    const rows = await prisma.documentAttachment.findMany({
        where: { tenantId, docKind: kind, docId, sendWithEmail: true },
        orderBy: { createdAt: "asc" },
        select: { fileName: true, filePath: true },
    })
    try {
        return await Promise.all(rows.map(async (r) => ({ filename: r.fileName, content: await downloadPrivateFile(ATTACHMENT_BUCKET, r.filePath) })))
    } catch (err) {
        await reportCaught(err, "emailAttachmentsFor", { tenantId, kind, docId })
        throw new Error("An attached file couldn't be read, so nothing was sent. Try again, or untick it under Attachments.")
    }
}
