/**
 * Files attached to sales and purchase documents: what is allowed. Pure rules (no I/O), shared by the
 * server actions and the screen. Stored privately in site-private under tenant-docs/<tenantId>/.
 */

export const ATTACHMENT_KINDS = ["INVOICE", "QUOTE", "ORDER", "BILL"] as const
export type AttachmentKind = (typeof ATTACHMENT_KINDS)[number]

export const MAX_ATTACHMENTS = 5
/** Server actions take up to 4.5 MB (next.config.ts), Vercel's request limit */
export const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024
export const ATTACHMENT_ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx"

export function isAttachmentKind(v: unknown): v is AttachmentKind {
    return typeof v === "string" && (ATTACHMENT_KINDS as readonly string[]).includes(v)
}

/** Invoices, quotes and orders can be emailed with their files; bills can't be sent */
export const emailableKind = (kind: AttachmentKind) => kind !== "BILL"

const OOXML = {
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
} as const

/**
 * The file's real type from its own bytes (never the name or the browser's claim alone):
 * PDF, PNG, JPEG, WebP, Word or Excel. Office files are ZIP (new) or OLE (old) containers, so for
 * those the name's extension says which one it is. Null = not allowed.
 */
export function attachmentFileKind(buf: Uint8Array, fileName: string): { ext: string; type: string } | null {
    const b = (i: number) => buf[i]
    const ascii = (from: number, to: number) => String.fromCharCode(...buf.subarray(from, to))
    const ext = fileName.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? ""
    if (buf.length > 5 && ascii(0, 5) === "%PDF-") return { ext: "pdf", type: "application/pdf" }
    if (buf.length > 8 && b(0) === 0x89 && ascii(1, 4) === "PNG") return { ext: "png", type: "image/png" }
    if (buf.length > 3 && b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff) return { ext: "jpg", type: "image/jpeg" }
    if (buf.length > 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return { ext: "webp", type: "image/webp" }
    const zip = buf.length > 4 && b(0) === 0x50 && b(1) === 0x4b && b(2) === 0x03 && b(3) === 0x04
    if (zip && (ext === "docx" || ext === "xlsx")) return { ext, type: OOXML[ext] }
    const ole = buf.length > 8 && b(0) === 0xd0 && b(1) === 0xcf && b(2) === 0x11 && b(3) === 0xe0 && b(4) === 0xa1 && b(5) === 0xb1 && b(6) === 0x1a && b(7) === 0xe1
    if (ole && ext === "doc") return { ext, type: "application/msword" }
    if (ole && ext === "xls") return { ext, type: "application/vnd.ms-excel" }
    return null
}

/** A file name safe to show and to send as an email attachment name */
export function cleanFileName(name: string): string {
    const base = name.split(/[\\/]/).pop() || "file"
    const cleaned = base.replace(/[\u0000-\u001f\u007f"<>|*?:]/g, "").trim().slice(-120)
    return cleaned || "file"
}

export function formatFileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
