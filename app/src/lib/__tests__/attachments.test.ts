import { describe, expect, it } from "vitest"
import { attachmentFileKind, cleanFileName, formatFileSize } from "@/lib/attachments"

const bytes = (...b: number[]) => new Uint8Array([...b, ...new Array(16).fill(0)])
const text = (s: string) => new Uint8Array([...Buffer.from(s), ...new Array(16).fill(0)])

describe("attachment files", () => {
    it("knows the type from the bytes, not the name", () => {
        expect(attachmentFileKind(text("%PDF-1.7"), "x.exe")).toMatchObject({ ext: "pdf", type: "application/pdf" })
        expect(attachmentFileKind(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a), "a.pdf")).toMatchObject({ ext: "png" })
        expect(attachmentFileKind(bytes(0xff, 0xd8, 0xff, 0xe0), "a")).toMatchObject({ ext: "jpg" })
        expect(attachmentFileKind(text("RIFF\0\0\0\0WEBPVP8 "), "a")).toMatchObject({ ext: "webp" })
        expect(attachmentFileKind(text("MZ executable"), "a.pdf")).toBeNull()
        expect(attachmentFileKind(text("<html>"), "a.png")).toBeNull()
    })
    it("tells Word from Excel inside the shared Office containers by the name, and refuses other ZIPs", () => {
        const zip = bytes(0x50, 0x4b, 0x03, 0x04)
        expect(attachmentFileKind(zip, "Offer.DOCX")?.ext).toBe("docx")
        expect(attachmentFileKind(zip, "rates.xlsx")?.ext).toBe("xlsx")
        expect(attachmentFileKind(zip, "archive.zip")).toBeNull()
        const ole = bytes(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1)
        expect(attachmentFileKind(ole, "old.doc")?.type).toBe("application/msword")
        expect(attachmentFileKind(ole, "old.xls")?.type).toBe("application/vnd.ms-excel")
        expect(attachmentFileKind(ole, "old.msi")).toBeNull()
    })
    it("cleans names and formats sizes", () => {
        expect(cleanFileName("C:\\Users\\me\\PO <1>.pdf")).toBe("PO 1.pdf")
        expect(cleanFileName("../../etc/passwd")).toBe("passwd")
        expect(cleanFileName("\u0000")).toBe("file")
        expect(formatFileSize(900)).toBe("900 B")
        expect(formatFileSize(2048)).toBe("2 KB")
        expect(formatFileSize(3.5 * 1024 * 1024)).toBe("3.5 MB")
    })
})
