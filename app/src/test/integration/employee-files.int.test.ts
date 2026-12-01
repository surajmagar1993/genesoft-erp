import { describe, expect, it, vi } from "vitest"

// File storage in memory (the real one is Supabase Storage)
const files = vi.hoisted(() => new Map<string, Buffer>())
vi.mock("@/lib/storage", async (orig) => {
    const real = await orig<typeof import("@/lib/storage")>()
    return {
        ...real,
        storageConfigured: () => true,
        uploadPrivateFile: async (bucket: string, path: string, body: Buffer) => { files.set(`${bucket}/${path}`, body) },
        signedDownloadUrl: async (bucket: string, path: string) => `https://signed.example/${bucket}/${path}`,
        removeFiles: async (bucket: string, paths: string[]) => { for (const p of paths) files.delete(`${bucket}/${p}`); return true },
    }
})

import { prisma } from "@/lib/prisma"
import { unwrap } from "@/lib/action-result"
import { deleteEmployeeFile, employeeFileLink, listEmployeeFiles, setEmployeeFileHrOnly, uploadEmployeeFile } from "@/app/actions/hr/employee-files"
import { actAs, addUser, createTestTenant } from "./helpers"

const pdf = (name: string) => new File([Buffer.from("%PDF-1.7 test file")], name, { type: "application/pdf" })
const form = (fields: Record<string, string | File>) => {
    const f = new FormData()
    for (const [k, v] of Object.entries(fields)) f.set(k, v)
    return f
}

describe("employee files", () => {
    it("HR manages everyone's files; an employee sees and uploads only their own, never HR-only ones", async () => {
        const { tenant, user: admin } = await createTestTenant()
        const staff = await addUser(tenant.id, "USER")
        const mk = (name: string, email: string) => prisma.employee.create({ data: { tenantId: tenant.id, employeeNumber: name, firstName: name, displayName: name, email } as never })
        const own = await mk("Asha", staff.email)
        const other = await mk("Ben", "ben@example.test")

        actAs(admin)
        const contract = unwrap(await uploadEmployeeFile(form({ employeeId: own.id, category: "CONTRACT", hrOnly: "true", file: pdf("contract.pdf") })))
        unwrap(await uploadEmployeeFile(form({ employeeId: own.id, category: "LETTER", file: pdf("offer.pdf") })))
        unwrap(await uploadEmployeeFile(form({ employeeId: other.id, category: "ID_PROOF", file: pdf("ben-id.pdf") })))
        expect(await uploadEmployeeFile(form({ employeeId: own.id, category: "NOPE", file: pdf("x.pdf") }))).toMatchObject({ success: false })
        expect(await uploadEmployeeFile(form({ employeeId: own.id, category: "OTHER", file: new File(["MZ not allowed"], "run.exe") }))).toMatchObject({ success: false })
        expect(unwrap(await listEmployeeFiles(own.id)).map((f) => f.name).sort()).toEqual(["contract.pdf", "offer.pdf"])

        actAs(staff)
        // Own files only, HR-only hidden; the HR-only file can't be opened by id either
        expect(unwrap(await listEmployeeFiles()).map((f) => f.name)).toEqual(["offer.pdf"])
        expect(await listEmployeeFiles(other.id)).toMatchObject({ success: false })
        expect(await employeeFileLink(contract.id)).toMatchObject({ success: false })
        // Uploads go to their own record, whatever id the browser sends, and can't be marked HR-only
        expect(await uploadEmployeeFile(form({ employeeId: other.id, category: "OTHER", file: pdf("sneaky.pdf") }))).toMatchObject({ success: false })
        const mine = unwrap(await uploadEmployeeFile(form({ category: "ID_PROOF", hrOnly: "true", file: pdf("passport.pdf") })))
        const saved = await prisma.employeeFile.findUniqueOrThrow({ where: { id: mine.id } })
        expect([saved.employeeId, saved.hrOnly]).toEqual([own.id, false])
        expect(await setEmployeeFileHrOnly(mine.id, true)).toMatchObject({ success: false })
        // Deletes only what they uploaded
        const offer = unwrap(await listEmployeeFiles()).find((f) => f.name === "offer.pdf")!
        expect(offer.canDelete).toBe(false)
        expect(await deleteEmployeeFile(offer.id)).toMatchObject({ success: false })
        unwrap(await deleteEmployeeFile(mine.id))
        expect(files.size).toBe(3)

        // Files sit flat in the business's folder (a workspace purge removes them all)
        expect([...files.keys()].every((k) => k.startsWith(`site-private/tenant-hr/${tenant.id}/`) && k.split("/").length === 4)).toBe(true)
        // Once they've left they still read their files, but can't upload or delete
        await prisma.employee.update({ where: { id: own.id }, data: { status: "RESIGNED", exitDate: new Date() } })
        expect(unwrap(await listEmployeeFiles()).map((f) => [f.name, f.canDelete])).toEqual([["offer.pdf", false]])
        expect(await uploadEmployeeFile(form({ category: "OTHER", file: pdf("late.pdf") }))).toMatchObject({ success: false })

        // Another business sees nothing
        const outsider = await createTestTenant()
        actAs(outsider.user)
        expect(await employeeFileLink(offer.id)).toMatchObject({ success: false })
        expect(await listEmployeeFiles(own.id)).toMatchObject({ success: false })
    })
})
