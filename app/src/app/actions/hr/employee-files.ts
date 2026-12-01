"use server"

import { revalidatePath } from "next/cache"
import { unstable_rethrow } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { getTenantId, getTenantManagerId } from "@/lib/get-tenant-id"
import { getCurrentUser } from "@/lib/current-user"
import { findOwnEmployeeId } from "@/lib/employee-access"
import { getEffectivePlan, planAllows } from "@/lib/plan-limits"
import { getPlanConfig } from "@/lib/plan-config"
import { safeAction } from "@/lib/safe-action"
import { logTenantAudit } from "@/lib/tenant-audit"
import { reportCaught } from "@/lib/error-reporting"
import { isUuid } from "@/lib/utils"
import { removeFiles, signedDownloadUrl, storageConfigured, uploadPrivateFile } from "@/lib/storage"
import { MAX_ATTACHMENT_BYTES, attachmentFileKind, cleanFileName } from "@/lib/attachments"
import { EMPLOYEE_FILE_BUCKET, MAX_EMPLOYEE_FILES, canDeleteFile, canSeeFile, employeeFilesFolder, isEmployeeFileCategory } from "@/lib/employee-files"

/** Full HR manages everyone's files; any member acts on their own (self-service, module-free like My Space) */
const MODULE = "hr"
const FEATURE = "lifecycle" as const

export interface EmployeeFileRow {
    id: string
    name: string
    category: string
    size: number
    type: string
    hrOnly: boolean
    uploadedAt: string
    canDelete: boolean
}

async function caller() {
    const tenantId = await getTenantId()
    const [plan, config] = await Promise.all([getEffectivePlan(tenantId), getPlanConfig()])
    // My Space is module-free, so the plan must include HR itself as well as the lifecycle part
    if (!planAllows(config, plan.tier, MODULE) || !planAllows(config, plan.tier, FEATURE)) throw new Error("Employee files aren't included in your plan")
    let manager = false
    try {
        await getTenantManagerId(MODULE)
        manager = true
    } catch (error) {
        unstable_rethrow(error)
    }
    const [ownEmployeeId, user] = await Promise.all([findOwnEmployeeId(tenantId), getCurrentUser()])
    // Someone who has left still reads their own files, but uploads and deletes are for current staff
    const employed = ownEmployeeId ? (await prisma.employee.count({ where: { id: ownEmployeeId, tenantId, status: { notIn: ["RESIGNED", "TERMINATED"] } } })) > 0 : false
    return { tenantId, manager, ownEmployeeId, employed, userId: user?.id ?? null }
}

/** The employee whose files are asked for: anyone's for Full HR, otherwise only the caller's own */
async function employeeFor(who: Awaited<ReturnType<typeof caller>>, employeeId?: string | null): Promise<string> {
    const id = employeeId || who.ownEmployeeId
    if (!id || !isUuid(id)) throw new Error("Employee not found")
    if (!who.manager && id !== who.ownEmployeeId) throw new Error("You can only see your own files")
    if (!(await prisma.employee.count({ where: { id, tenantId: who.tenantId } }))) throw new Error("Employee not found")
    return id
}

async function _listEmployeeFiles(employeeId?: string): Promise<EmployeeFileRow[]> {
    const who = await caller()
    if (!employeeId && !who.ownEmployeeId) return [] // no employee record linked to this account
    const id = await employeeFor(who, employeeId)
    const rows = await prisma.employeeFile.findMany({ where: { tenantId: who.tenantId, employeeId: id, ...(who.manager ? {} : { hrOnly: false }) }, orderBy: { createdAt: "desc" } })
    return rows.map((r) => ({ id: r.id, name: r.fileName, category: r.category, size: r.sizeBytes, type: r.contentType, hrOnly: r.hrOnly, uploadedAt: r.createdAt.toISOString(), canDelete: (who.manager || who.employed) && canDeleteFile(r, who) }))
}

async function _uploadEmployeeFile(form: FormData): Promise<{ id: string }> {
    const who = await caller()
    if (!who.manager && !who.employed) throw new Error("Only current employees can upload files")
    const employeeId = await employeeFor(who, String(form.get("employeeId") || "") || null)
    const category = form.get("category")
    if (!isEmployeeFileCategory(category)) throw new Error("Choose what kind of file this is")
    const hrOnly = who.manager && form.get("hrOnly") === "true"
    const file = form.get("file")
    if (!(file instanceof File) || file.size === 0) throw new Error("Choose a file to upload")
    if (file.size > MAX_ATTACHMENT_BYTES) throw new Error("A file can be up to 4 MB")
    const buf = Buffer.from(await file.arrayBuffer())
    const kind = attachmentFileKind(buf, file.name)
    if (!kind) throw new Error("Upload a PDF, an image (PNG, JPG, WebP) or a Word or Excel file")
    if (!storageConfigured()) throw new Error("File uploads aren't set up yet, so the file can't be stored")

    const { tenantId } = who
    // Flat under the business's folder (removeFolder doesn't go into subfolders, so a workspace purge finds every file)
    const path = `${employeeFilesFolder(tenantId)}/${employeeId}-${crypto.randomUUID()}.${kind.ext}`
    await uploadPrivateFile(EMPLOYEE_FILE_BUCKET, path, buf, kind.type)
    // One upload at a time per employee, so two at once can't pass the limit
    const row = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`employee-files:${tenantId}:${employeeId}`}))`
        if ((await tx.employeeFile.count({ where: { tenantId, employeeId } })) >= MAX_EMPLOYEE_FILES) throw new Error(`An employee can have up to ${MAX_EMPLOYEE_FILES} files`)
        return tx.employeeFile.create({
            data: { tenantId, employeeId, category, fileName: cleanFileName(file.name), filePath: path, contentType: kind.type, sizeBytes: buf.length, hrOnly, uploadedBy: who.userId },
            select: { id: true },
        })
    }).catch(async (error) => {
        await removeFiles(EMPLOYEE_FILE_BUCKET, [path]) // no file left without its row
        throw error
    })
    await logTenantAudit(tenantId, "EMPLOYEE_FILE_UPLOADED", { target: { type: "employee", id: employeeId }, metadata: { file: cleanFileName(file.name), category, hrOnly } })
    revalidatePath(`/hr/employees/${employeeId}`)
    return row
}

/** A file of the caller's business the caller may see (another business's id, or a hidden file, is just "not found") */
async function visibleFile(id: string) {
    const who = await caller()
    const row = isUuid(id) ? await prisma.employeeFile.findFirst({ where: { id, tenantId: who.tenantId } }) : null
    if (!row || !canSeeFile(row, who)) throw new Error("File not found")
    return { row, who }
}

async function _deleteEmployeeFile(id: string): Promise<{ done: true }> {
    const { row, who } = await visibleFile(id)
    if (!canDeleteFile(row, who) || (!who.manager && !who.employed)) throw new Error("Only HR can delete this file")
    const { count } = await prisma.employeeFile.deleteMany({ where: { id: row.id, tenantId: who.tenantId } })
    if (count) {
        if (!(await removeFiles(EMPLOYEE_FILE_BUCKET, [row.filePath]))) {
            await reportCaught(new Error(`Storage didn't delete employee file ${row.filePath}`), "deleteEmployeeFile", { tenantId: who.tenantId, employeeId: row.employeeId })
        }
        await logTenantAudit(who.tenantId, "EMPLOYEE_FILE_DELETED", { target: { type: "employee", id: row.employeeId }, metadata: { file: row.fileName } })
    }
    revalidatePath(`/hr/employees/${row.employeeId}`)
    return { done: true }
}

async function _setEmployeeFileHrOnly(id: string, hrOnly: boolean): Promise<{ done: true }> {
    const { row, who } = await visibleFile(id)
    if (!who.manager) throw new Error("Only HR can change who sees a file")
    await prisma.employeeFile.updateMany({ where: { id: row.id, tenantId: who.tenantId }, data: { hrOnly: hrOnly === true } })
    await logTenantAudit(who.tenantId, "EMPLOYEE_FILE_VISIBILITY", { target: { type: "employee", id: row.employeeId }, metadata: { file: row.fileName, hrOnly: hrOnly === true } })
    return { done: true }
}

/** A 2-minute link to download the file, under the name it was uploaded with */
async function _employeeFileLink(id: string): Promise<{ url: string }> {
    const { row } = await visibleFile(id)
    return { url: await signedDownloadUrl(EMPLOYEE_FILE_BUCKET, row.filePath, 120, row.fileName) }
}

export async function listEmployeeFiles(...a: Parameters<typeof _listEmployeeFiles>) { return safeAction(() => _listEmployeeFiles(...a)) }
export async function uploadEmployeeFile(...a: Parameters<typeof _uploadEmployeeFile>) { return safeAction(() => _uploadEmployeeFile(...a)) }
export async function deleteEmployeeFile(...a: Parameters<typeof _deleteEmployeeFile>) { return safeAction(() => _deleteEmployeeFile(...a)) }
export async function setEmployeeFileHrOnly(...a: Parameters<typeof _setEmployeeFileHrOnly>) { return safeAction(() => _setEmployeeFileHrOnly(...a)) }
export async function employeeFileLink(...a: Parameters<typeof _employeeFileLink>) { return safeAction(() => _employeeFileLink(...a)) }
