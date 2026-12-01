"use server"

import { revalidatePath } from "next/cache"
import { unstable_rethrow } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { getTenantId, getTenantManagerId } from "@/lib/get-tenant-id"
import { getCurrentUser } from "@/lib/current-user"
import { findOwnEmployeeId } from "@/lib/employee-access"
import { assertPlanFeature, getEffectivePlan, planAllows } from "@/lib/plan-limits"
import { getPlanConfig } from "@/lib/plan-config"
import { safeAction } from "@/lib/safe-action"
import { logTenantAudit } from "@/lib/tenant-audit"
import { businessToday } from "@/lib/attendance"
import { formatCurrency, isUuid } from "@/lib/utils"
import { isOwnStorageUrl } from "@/lib/storage"
import { assertTenantRefs } from "@/lib/tenant-refs"
import { addressLines } from "@/lib/invoice-standard"
import { LETTER_KINDS, MAX_LETTER_LENGTH, STARTER_TEMPLATES, fieldLabel, fillLetter, isLetterKind, tokensIn, type LetterKind } from "@/lib/letters"

/** Full HR writes templates and issues letters; an employee reads their own issued letters (My Space, module-free) */
const MODULE = "hr"
const FEATURE = "lifecycle" as const

/** A real calendar day (31 February is refused, not rolled into March) */
const ymd = (v: unknown) => {
    if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null
    const d = new Date(`${v}T00:00:00Z`)
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? v : null
}
const longDate = (d: Date | string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(typeof d === "string" ? new Date(`${d}T00:00:00Z`) : d)

async function manager(): Promise<string> {
    const tenantId = await getTenantManagerId(MODULE)
    await assertPlanFeature(tenantId, FEATURE)
    return tenantId
}

// ---- Templates (HR Settings → Letter templates) ----

export interface LetterTemplateRow { id: string; kind: LetterKind; kindLabel: string; title: string; body: string; fields: string[]; updatedAt: string }

async function _listLetterTemplates(): Promise<LetterTemplateRow[]> {
    const tenantId = await manager()
    const rows = await prisma.letterTemplate.findMany({ where: { tenantId }, orderBy: [{ kind: "asc" }, { title: "asc" }] })
    return rows.map((r) => {
        const kind = isLetterKind(r.kind) ? r.kind : "OTHER"
        return { id: r.id, kind, kindLabel: LETTER_KINDS[kind], title: r.title, body: r.body, fields: tokensIn(r.body), updatedAt: r.updatedAt.toISOString() }
    })
}

function cleanTemplate(input: { kind: unknown; title: unknown; body: unknown }) {
    if (!isLetterKind(input.kind)) throw new Error("Choose the kind of letter")
    const title = String(input.title ?? "").trim().slice(0, 120)
    const body = String(input.body ?? "").replace(/\r\n/g, "\n").trim()
    if (!title) throw new Error("Give the template a name")
    if (!body) throw new Error("Write the letter text")
    if (body.length > MAX_LETTER_LENGTH) throw new Error(`A letter can be up to ${MAX_LETTER_LENGTH.toLocaleString("en")} characters`)
    return { kind: input.kind, title, body }
}

async function _saveLetterTemplate(id: string | null, input: { kind: string; title: string; body: string }): Promise<{ id: string }> {
    const tenantId = await manager()
    const data = cleanTemplate(input)
    if (id) {
        const { count } = isUuid(id) ? await prisma.letterTemplate.updateMany({ where: { id, tenantId }, data }) : { count: 0 }
        if (!count) throw new Error("Template not found")
        await logTenantAudit(tenantId, "LETTER_TEMPLATE_SAVED", { target: { type: "letter_template", id }, metadata: { title: data.title } })
        revalidatePath("/hr/settings/letters")
        return { id }
    }
    const row = await prisma.letterTemplate.create({ data: { tenantId, ...data }, select: { id: true } })
    await logTenantAudit(tenantId, "LETTER_TEMPLATE_SAVED", { target: { type: "letter_template", id: row.id }, metadata: { title: data.title, created: true } })
    revalidatePath("/hr/settings/letters")
    return row
}

async function _deleteLetterTemplate(id: string): Promise<{ done: true }> {
    const tenantId = await manager()
    const row = isUuid(id) ? await prisma.letterTemplate.findFirst({ where: { id, tenantId }, select: { title: true } }) : null
    if (!row) throw new Error("Template not found")
    await prisma.letterTemplate.deleteMany({ where: { id, tenantId } }) // issued letters keep their text
    await logTenantAudit(tenantId, "LETTER_TEMPLATE_DELETED", { target: { type: "letter_template", id }, metadata: { title: row.title } })
    revalidatePath("/hr/settings/letters")
    return { done: true }
}

/** Adds the starter templates the business doesn't have yet (by name), to edit afterwards */
async function _addStarterLetterTemplates(): Promise<{ added: number }> {
    const tenantId = await manager()
    // One at a time per business, so two clicks at once can't add them twice
    const add = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`letter-starters:${tenantId}`}))`
        const have = new Set((await tx.letterTemplate.findMany({ where: { tenantId }, select: { title: true } })).map((t) => t.title.toLowerCase()))
        const missing = STARTER_TEMPLATES.filter((t) => !have.has(t.title.toLowerCase()))
        if (missing.length) await tx.letterTemplate.createMany({ data: missing.map((t) => ({ tenantId, ...t })) })
        return missing
    })
    if (add.length) await logTenantAudit(tenantId, "LETTER_TEMPLATE_SAVED", { metadata: { starters: add.length } })
    revalidatePath("/hr/settings/letters")
    return { added: add.length }
}

// ---- Issuing ----

/** Values for an employee's known fields, from saved details only ("" when not saved) */
async function knownValues(tenantId: string, employeeId: string, letterDate: string): Promise<Record<string, string>> {
    const [e, tenant] = await Promise.all([
        isUuid(employeeId) ? prisma.employee.findFirst({
            where: { id: employeeId, tenantId },
            select: { displayName: true, firstName: true, employeeNumber: true, joiningDate: true, exitDate: true, basicSalary: true, currencyCode: true, designation: { select: { title: true } }, department: { select: { name: true } }, manager: { select: { displayName: true } } },
        }) : null,
        prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true } }),
    ])
    if (!e) throw new Error("Employee not found")
    const salary = Number(e.basicSalary)
    // The revision saved most recently (the one HR just made), for salary revision letters
    const last = await prisma.salaryRevision.findFirst({ where: { tenantId, employeeId }, orderBy: { createdAt: "desc" }, select: { effectiveDate: true, monthlySalary: true, previousSalary: true } })
    const money = (v: unknown) => (Number(v) > 0 ? formatCurrency(Number(v), e.currencyCode) : "")
    return {
        employeeName: e.displayName,
        firstName: e.firstName,
        employeeNumber: e.employeeNumber,
        designation: e.designation?.title ?? "",
        department: e.department?.name ?? "",
        managerName: e.manager?.displayName ?? "",
        joiningDate: longDate(e.joiningDate),
        exitDate: e.exitDate ? longDate(e.exitDate) : "",
        monthlySalary: salary > 0 ? formatCurrency(salary, e.currencyCode) : "",
        // Its earlier name (templates saved before 2 Dec 2026 still use it)
        basicSalary: salary > 0 ? formatCurrency(salary, e.currencyCode) : "",
        // Employees keep only city/state/country, not a street: HR types the full address
        employeeAddress: "",
        newSalary: last?.previousSalary ? money(last.monthlySalary) : "",
        previousSalary: last?.previousSalary ? money(last.previousSalary) : "",
        effectiveDate: last?.previousSalary ? longDate(last.effectiveDate) : "",
        companyName: tenant?.name ?? "",
        letterDate: longDate(letterDate),
    }
}

export interface LetterDraftField { name: string; label: string; value: string }

/** The template's fields for this employee, filled where details are saved; HR checks and completes them */
async function _letterDraft(employeeId: string, templateId: string): Promise<{ today: string; fields: LetterDraftField[] }> {
    const tenantId = await manager()
    const t = isUuid(templateId) ? await prisma.letterTemplate.findFirst({ where: { id: templateId, tenantId } }) : null
    if (!t) throw new Error("Template not found")
    const { today } = await businessToday(tenantId)
    const known = await knownValues(tenantId, employeeId, today)
    return { today, fields: tokensIn(t.body).map((name) => ({ name, label: fieldLabel(name), value: Object.hasOwn(known, name) ? known[name] : "" })) }
}

async function _issueLetter(input: { employeeId: string; templateId: string; letterDate: string; values: Record<string, string> }): Promise<{ id: string }> {
    const tenantId = await manager()
    const t = isUuid(input.templateId) ? await prisma.letterTemplate.findFirst({ where: { id: input.templateId, tenantId } }) : null
    if (!t) throw new Error("Template not found")
    const letterDate = ymd(input.letterDate)
    if (!letterDate) throw new Error("Enter the letter date")
    await assertTenantRefs(tenantId, { employee: input.employeeId })
    const known = await knownValues(tenantId, input.employeeId, letterDate)
    // What HR typed wins (they may correct a detail); the date field always follows the letter date
    const typed = Object.fromEntries(Object.entries(input.values && typeof input.values === "object" ? input.values : {}).map(([k, v]) => [k, String(v ?? "").slice(0, 2000)]))
    const values = { ...known, ...Object.fromEntries(Object.entries(typed).filter(([, v]) => v.trim())), letterDate: known.letterDate }
    const { text, missing } = fillLetter(t.body, values)
    if (missing.length) throw new Error(`Fill in: ${missing.map(fieldLabel).join(", ")}`)
    const user = await getCurrentUser()
    const row = await prisma.employeeLetter.create({
        data: { tenantId, employeeId: input.employeeId, templateId: t.id, kind: t.kind, title: t.title, body: text, letterDate: new Date(`${letterDate}T00:00:00Z`), issuedBy: user?.id ?? null },
        select: { id: true },
    })
    await logTenantAudit(tenantId, "LETTER_ISSUED", { target: { type: "employee", id: input.employeeId }, metadata: { letter: t.title, date: letterDate } })
    revalidatePath(`/hr/employees/${input.employeeId}`)
    return row
}

async function _deleteLetter(id: string): Promise<{ done: true }> {
    const tenantId = await manager()
    const row = isUuid(id) ? await prisma.employeeLetter.findFirst({ where: { id, tenantId }, select: { employeeId: true, title: true } }) : null
    if (!row) throw new Error("Letter not found")
    await prisma.employeeLetter.deleteMany({ where: { id, tenantId } })
    await logTenantAudit(tenantId, "LETTER_DELETED", { target: { type: "employee", id: row.employeeId }, metadata: { letter: row.title } })
    revalidatePath(`/hr/employees/${row.employeeId}`)
    return { done: true }
}

// ---- Reading (HR: anyone's; employee: their own while employed) ----

async function reader() {
    const tenantId = await getTenantId()
    const [plan, config] = await Promise.all([getEffectivePlan(tenantId), getPlanConfig()])
    if (!planAllows(config, plan.tier, MODULE) || !planAllows(config, plan.tier, FEATURE)) throw new Error("Letters aren't included in your plan")
    let isManager = false
    try {
        await getTenantManagerId(MODULE)
        isManager = true
    } catch (error) {
        unstable_rethrow(error)
    }
    // Reading only: someone who has left still gets their own letters (relieving, experience)
    return { tenantId, isManager, ownEmployeeId: await findOwnEmployeeId(tenantId) }
}

export interface LetterRow { id: string; title: string; kind: string; letterDate: string; issuedAt: string }

async function _listLetters(employeeId?: string): Promise<LetterRow[]> {
    const who = await reader()
    const id = employeeId || who.ownEmployeeId
    if (!id) return [] // no employee record linked to this account
    if (!isUuid(id) || (!who.isManager && id !== who.ownEmployeeId)) throw new Error("You can only see your own letters")
    const rows = await prisma.employeeLetter.findMany({ where: { tenantId: who.tenantId, employeeId: id }, orderBy: [{ letterDate: "desc" }, { createdAt: "desc" }] })
    return rows.map((r) => ({ id: r.id, title: r.title, kind: r.kind, letterDate: r.letterDate.toISOString().slice(0, 10), issuedAt: r.createdAt.toISOString() }))
}

export interface LetterView {
    id: string
    title: string
    body: string
    employeeId: string
    employeeName: string
    letterhead: { name: string; logo: string | null; lines: string[]; contact: string }
}

/** One issued letter with the business's letterhead, for its print page */
async function _getLetter(id: string): Promise<LetterView> {
    const who = await reader()
    const r = isUuid(id) ? await prisma.employeeLetter.findFirst({ where: { id, tenantId: who.tenantId }, include: { employee: { select: { displayName: true } } } }) : null
    if (!r || (!who.isManager && r.employeeId !== who.ownEmployeeId)) throw new Error("Letter not found")
    const t = await prisma.tenant.findUnique({ where: { id: who.tenantId }, select: { name: true, logoUrl: true, address: true, phone: true, email: true } })
    return {
        id: r.id,
        title: r.title,
        body: r.body,
        employeeId: r.employeeId,
        employeeName: r.employee.displayName,
        letterhead: {
            name: t?.name ?? "",
            logo: t?.logoUrl && isOwnStorageUrl(t.logoUrl, "tenant-logos") ? t.logoUrl : null,
            lines: addressLines((t?.address ?? {}) as never),
            contact: [t?.phone, t?.email].filter(Boolean).join(" · "),
        },
    }
}

export async function listLetterTemplates(...a: Parameters<typeof _listLetterTemplates>) { return safeAction(() => _listLetterTemplates(...a)) }
export async function saveLetterTemplate(...a: Parameters<typeof _saveLetterTemplate>) { return safeAction(() => _saveLetterTemplate(...a)) }
export async function deleteLetterTemplate(...a: Parameters<typeof _deleteLetterTemplate>) { return safeAction(() => _deleteLetterTemplate(...a)) }
export async function addStarterLetterTemplates(...a: Parameters<typeof _addStarterLetterTemplates>) { return safeAction(() => _addStarterLetterTemplates(...a)) }
export async function letterDraft(...a: Parameters<typeof _letterDraft>) { return safeAction(() => _letterDraft(...a)) }
export async function issueLetter(...a: Parameters<typeof _issueLetter>) { return safeAction(() => _issueLetter(...a)) }
export async function deleteLetter(...a: Parameters<typeof _deleteLetter>) { return safeAction(() => _deleteLetter(...a)) }
export async function listLetters(...a: Parameters<typeof _listLetters>) { return safeAction(() => _listLetters(...a)) }
export async function getLetter(...a: Parameters<typeof _getLetter>) { return safeAction(() => _getLetter(...a)) }
