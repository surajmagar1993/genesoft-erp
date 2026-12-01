"use server"

import { revalidatePath } from "next/cache"
import { unstable_rethrow } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { getTenantId, getTenantManagerId } from "@/lib/get-tenant-id"
import { getCurrentUser } from "@/lib/current-user"
import { findOwnEmployeeId } from "@/lib/employee-access"
import { assertPlanFeature, getEffectivePlan, planAllows } from "@/lib/plan-limits"
import { getPlanConfig } from "@/lib/plan-config"
import { assertTenantRefs } from "@/lib/tenant-refs"
import { safeAction } from "@/lib/safe-action"
import { logTenantAudit } from "@/lib/tenant-audit"
import { businessToday } from "@/lib/attendance"
import { isUuid } from "@/lib/utils"
import { CHECKLIST_KINDS, STARTER_CHECKLISTS, TASK_OWNERS, addDays, canTick, cleanChecklistItems, isChecklistKind, type ChecklistItemInput, type ChecklistKind } from "@/lib/checklists"

/** Full HR writes lists, starts, waives and deletes; owners tick their own tasks (self-service, module-free) */
const MODULE = "hr"
const FEATURE = "lifecycle" as const

const realDay = (v: unknown) => {
    if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null
    const d = new Date(`${v}T00:00:00Z`)
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? v : null
}
const ymd = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null)

async function hr(): Promise<string> {
    const tenantId = await getTenantManagerId(MODULE)
    await assertPlanFeature(tenantId, FEATURE)
    return tenantId
}

/** Anyone signed in: whether they're Full HR and which employee record is theirs */
async function who() {
    const tenantId = await getTenantId()
    const [plan, config] = await Promise.all([getEffectivePlan(tenantId), getPlanConfig()])
    if (!planAllows(config, plan.tier, MODULE) || !planAllows(config, plan.tier, FEATURE)) throw new Error("Checklists aren't included in your plan")
    let isHr = false
    try {
        await getTenantManagerId(MODULE)
        isHr = true
    } catch (error) {
        unstable_rethrow(error)
    }
    return { tenantId, hr: isHr, ownEmployeeId: await findOwnEmployeeId(tenantId) }
}

// ---- Lists (HR Settings → Checklists) ----

export interface ChecklistTemplateRow { id: string; kind: ChecklistKind; kindLabel: string; name: string; items: ChecklistItemInput[] }

async function _listChecklistTemplates(kind?: string): Promise<ChecklistTemplateRow[]> {
    const tenantId = await hr()
    const rows = await prisma.checklistTemplate.findMany({ where: { tenantId, ...(isChecklistKind(kind) ? { kind } : {}) }, orderBy: [{ kind: "asc" }, { name: "asc" }] })
    return rows.filter((r) => isChecklistKind(r.kind)).map((r) => {
        let items: ChecklistItemInput[] = []
        try { items = cleanChecklistItems(r.items) } catch { /* a damaged list shows empty, to be fixed in the editor */ }
        return { id: r.id, kind: r.kind as ChecklistKind, kindLabel: CHECKLIST_KINDS[r.kind as ChecklistKind], name: r.name, items }
    })
}

async function _saveChecklistTemplate(id: string | null, input: { kind: string; name: string; items: unknown }): Promise<{ id: string }> {
    const tenantId = await hr()
    if (!isChecklistKind(input.kind)) throw new Error("Choose onboarding or offboarding")
    const name = String(input.name ?? "").trim().slice(0, 120)
    if (!name) throw new Error("Give the checklist a name")
    const data = { kind: input.kind, name, items: cleanChecklistItems(input.items) as never }
    let saved: string
    if (id) {
        const { count } = isUuid(id) ? await prisma.checklistTemplate.updateMany({ where: { id, tenantId }, data }) : { count: 0 }
        if (!count) throw new Error("Checklist not found")
        saved = id
    } else {
        saved = (await prisma.checklistTemplate.create({ data: { tenantId, ...data }, select: { id: true } })).id
    }
    await logTenantAudit(tenantId, "CHECKLIST_TEMPLATE_SAVED", { target: { type: "checklist_template", id: saved }, metadata: { name } })
    revalidatePath("/hr/settings/checklists")
    return { id: saved }
}

async function _deleteChecklistTemplate(id: string): Promise<{ done: true }> {
    const tenantId = await hr()
    const row = isUuid(id) ? await prisma.checklistTemplate.findFirst({ where: { id, tenantId }, select: { name: true } }) : null
    if (!row) throw new Error("Checklist not found")
    await prisma.checklistTemplate.deleteMany({ where: { id, tenantId } }) // checklists already started keep their tasks
    await logTenantAudit(tenantId, "CHECKLIST_TEMPLATE_DELETED", { target: { type: "checklist_template", id }, metadata: { name: row.name } })
    revalidatePath("/hr/settings/checklists")
    return { done: true }
}

async function _addStarterChecklists(): Promise<{ added: number }> {
    const tenantId = await hr()
    const add = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`checklist-starters:${tenantId}`}))`
        const have = new Set((await tx.checklistTemplate.findMany({ where: { tenantId }, select: { kind: true, name: true } })).map((t) => `${t.kind}:${t.name.toLowerCase()}`))
        const missing = STARTER_CHECKLISTS.filter((t) => !have.has(`${t.kind}:${t.name.toLowerCase()}`))
        if (missing.length) await tx.checklistTemplate.createMany({ data: missing.map((t) => ({ tenantId, kind: t.kind, name: t.name, items: t.items as never })) })
        return missing
    })
    if (add.length) await logTenantAudit(tenantId, "CHECKLIST_TEMPLATE_SAVED", { metadata: { starters: add.length } })
    revalidatePath("/hr/settings/checklists")
    return { added: add.length }
}

// ---- A person's checklists ----

/** Copies a list for a person from a start day. One open checklist of each kind per person. */
async function _startChecklist(input: { employeeId: string; templateId: string; startDate: string }): Promise<{ id: string }> {
    const tenantId = await hr()
    await assertTenantRefs(tenantId, { employee: input.employeeId })
    const t = isUuid(input.templateId) ? await prisma.checklistTemplate.findFirst({ where: { id: input.templateId, tenantId } }) : null
    if (!t || !isChecklistKind(t.kind)) throw new Error("Checklist not found")
    const start = realDay(input.startDate)
    if (!start) throw new Error("Choose the start day")
    const items = cleanChecklistItems(t.items)
    const user = await getCurrentUser()
    const row = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`checklist:${tenantId}:${input.employeeId}`}))`
        if (await tx.employeeChecklist.count({ where: { tenantId, employeeId: input.employeeId, kind: t.kind, completedAt: null } })) {
            throw new Error(`${CHECKLIST_KINDS[t.kind as ChecklistKind]} has already started for this person`)
        }
        const c = await tx.employeeChecklist.create({ data: { tenantId, employeeId: input.employeeId, kind: t.kind, name: t.name, startDate: new Date(`${start}T00:00:00Z`), createdBy: user?.id ?? null }, select: { id: true } })
        await tx.employeeChecklistItem.createMany({ data: items.map((it, i) => ({ tenantId, checklistId: c.id, title: it.title, owner: it.owner, dueDate: new Date(`${addDays(start, it.dueDays)}T00:00:00Z`), sort: i })) })
        return c
    })
    await logTenantAudit(tenantId, "CHECKLIST_STARTED", { target: { type: "employee", id: input.employeeId }, metadata: { checklist: t.name } })
    revalidatePath(`/hr/employees/${input.employeeId}`)
    return row
}

export interface ChecklistItemView { id: string; title: string; owner: string; ownerLabel: string; dueDate: string | null; done: boolean; doneAt: string | null; waivedReason: string | null; canTick: boolean }
export interface ChecklistView { id: string; kind: ChecklistKind; name: string; startDate: string; completedAt: string | null; items: ChecklistItemView[]; done: number; total: number }

function view(c: { id: string; kind: string; name: string; startDate: Date; completedAt: Date | null; items: { id: string; title: string; owner: string; dueDate: Date | null; doneAt: Date | null; waivedReason: string | null }[] }, me: { hr: boolean; ownEmployeeId: string | null }, person: { id: string; managerId: string | null }): ChecklistView {
    const items = c.items.map((i) => ({
        id: i.id, title: i.title, owner: i.owner, ownerLabel: TASK_OWNERS[i.owner as keyof typeof TASK_OWNERS] ?? i.owner,
        dueDate: ymd(i.dueDate), done: !!i.doneAt, doneAt: ymd(i.doneAt), waivedReason: i.waivedReason,
        canTick: !c.completedAt || me.hr ? canTick(i.owner, me, person) : false,
    }))
    return { id: c.id, kind: c.kind as ChecklistKind, name: c.name, startDate: ymd(c.startDate)!, completedAt: ymd(c.completedAt), items, done: items.filter((i) => i.done || i.waivedReason).length, total: items.length }
}

/** A person's checklists: HR, the person, or their manager */
async function _employeeChecklists(employeeId: string): Promise<ChecklistView[]> {
    const me = await who()
    const person = isUuid(employeeId) ? await prisma.employee.findFirst({ where: { id: employeeId, tenantId: me.tenantId }, select: { id: true, managerId: true } }) : null
    if (!person || !(me.hr || person.id === me.ownEmployeeId || (person.managerId && person.managerId === me.ownEmployeeId))) throw new Error("Employee not found")
    const rows = await prisma.employeeChecklist.findMany({ where: { tenantId: me.tenantId, employeeId }, orderBy: { createdAt: "desc" }, include: { items: { orderBy: { sort: "asc" } } } })
    return rows.filter((c) => isChecklistKind(c.kind)).map((c) => view(c, me, person))
}

/** Marks complete when every task is done or waived, open again otherwise (inside the item's transaction) */
async function settle(tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0], tenantId: string, checklistId: string, day: string) {
    const open = await tx.employeeChecklistItem.count({ where: { tenantId, checklistId, doneAt: null, waivedReason: null } })
    await tx.employeeChecklist.updateMany({ where: { id: checklistId, tenantId }, data: { completedAt: open ? null : new Date(`${day}T00:00:00Z`) } })
}

async function itemFor(itemId: string) {
    const me = await who()
    const it = isUuid(itemId) ? await prisma.employeeChecklistItem.findFirst({ where: { id: itemId, tenantId: me.tenantId }, include: { checklist: { select: { id: true, employeeId: true, completedAt: true, employee: { select: { managerId: true } } } } } }) : null
    if (!it) throw new Error("Task not found")
    return { me, it, person: { id: it.checklist.employeeId, managerId: it.checklist.employee.managerId } }
}

async function _tickChecklistItem(itemId: string, done: boolean): Promise<{ done: true }> {
    const { me, it, person } = await itemFor(itemId)
    if (!canTick(it.owner, me, person)) throw new Error("This task is for someone else to tick")
    if (it.checklist.completedAt && !me.hr) throw new Error("This checklist is complete")
    if (it.waivedReason && done) throw new Error("HR marked this task as not needed")
    const [{ today }, user] = await Promise.all([businessToday(me.tenantId), getCurrentUser()])
    await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT id FROM employee_checklists WHERE id = ${it.checklistId}::uuid AND tenant_id = ${me.tenantId}::uuid FOR UPDATE`
        await tx.employeeChecklistItem.updateMany({ where: { id: it.id, tenantId: me.tenantId }, data: done ? { doneAt: new Date(), doneBy: user?.id ?? null } : { doneAt: null, doneBy: null } })
        await settle(tx, me.tenantId, it.checklistId, today)
    })
    revalidatePath(`/hr/employees/${person.id}`)
    return { done: true }
}

/** HR: a task that doesn't apply to this person (reason kept), or back to needed (reason empty) */
async function _waiveChecklistItem(itemId: string, reason: string | null): Promise<{ done: true }> {
    const { me, it, person } = await itemFor(itemId)
    if (!me.hr) throw new Error("Only HR can waive a task")
    const why = reason === null ? null : String(reason).trim().slice(0, 300)
    if (why !== null && !why) throw new Error("Say why this task isn't needed")
    const { today } = await businessToday(me.tenantId)
    await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT id FROM employee_checklists WHERE id = ${it.checklistId}::uuid AND tenant_id = ${me.tenantId}::uuid FOR UPDATE`
        await tx.employeeChecklistItem.updateMany({ where: { id: it.id, tenantId: me.tenantId }, data: { waivedReason: why } })
        await settle(tx, me.tenantId, it.checklistId, today)
    })
    await logTenantAudit(me.tenantId, why ? "CHECKLIST_TASK_WAIVED" : "CHECKLIST_TASK_UNWAIVED", { target: { type: "employee", id: person.id }, metadata: { task: it.title, reason: why } })
    revalidatePath(`/hr/employees/${person.id}`)
    return { done: true }
}

async function _deleteChecklist(id: string): Promise<{ done: true }> {
    const tenantId = await hr()
    const c = isUuid(id) ? await prisma.employeeChecklist.findFirst({ where: { id, tenantId }, select: { employeeId: true, name: true } }) : null
    if (!c) throw new Error("Checklist not found")
    await prisma.employeeChecklist.deleteMany({ where: { id, tenantId } })
    await logTenantAudit(tenantId, "CHECKLIST_DELETED", { target: { type: "employee", id: c.employeeId }, metadata: { checklist: c.name } })
    revalidatePath(`/hr/employees/${c.employeeId}`)
    return { done: true }
}

export interface ChecklistSummaryRow { id: string; employeeId: string; employee: string; name: string; startDate: string; completedAt: string | null; done: number; total: number; overdue: number }

/** HR list: open checklists of a kind, then those completed in the last 90 days */
async function _checklistSummary(kind: string): Promise<{ today: string; rows: ChecklistSummaryRow[] }> {
    const tenantId = await hr()
    if (!isChecklistKind(kind)) throw new Error("Unknown checklist kind")
    const { today } = await businessToday(tenantId)
    const since = new Date(Date.parse(`${today}T00:00:00Z`) - 90 * 86_400_000)
    const rows = await prisma.employeeChecklist.findMany({
        where: { tenantId, kind, OR: [{ completedAt: null }, { completedAt: { gte: since } }] },
        include: { employee: { select: { displayName: true } }, items: { select: { doneAt: true, waivedReason: true, dueDate: true } } },
        orderBy: [{ completedAt: { sort: "desc", nulls: "first" } }, { startDate: "asc" }],
        take: 500,
    })
    return {
        today,
        rows: rows.map((c) => ({
            id: c.id, employeeId: c.employeeId, employee: c.employee.displayName, name: c.name, startDate: ymd(c.startDate)!, completedAt: ymd(c.completedAt),
            done: c.items.filter((i) => i.doneAt || i.waivedReason).length, total: c.items.length,
            overdue: c.items.filter((i) => !i.doneAt && !i.waivedReason && i.dueDate && ymd(i.dueDate)! < today).length,
        })),
    }
}

export interface MyTaskRow { id: string; title: string; person: string; personId: string; mine: boolean; checklist: string; dueDate: string | null; done: boolean }

/** My Space: tasks the signed-in person ticks (their own, and manager tasks for people who report to them) in open checklists */
async function _myChecklistTasks(): Promise<MyTaskRow[]> {
    const me = await who()
    if (!me.ownEmployeeId) return []
    const items = await prisma.employeeChecklistItem.findMany({
        where: {
            tenantId: me.tenantId,
            checklist: { completedAt: null },
            waivedReason: null,
            OR: [
                { owner: "EMPLOYEE", checklist: { employeeId: me.ownEmployeeId } },
                { owner: "MANAGER", checklist: { employee: { managerId: me.ownEmployeeId } } },
            ],
        },
        include: { checklist: { select: { name: true, employeeId: true, employee: { select: { displayName: true } } } } },
        orderBy: [{ doneAt: { sort: "asc", nulls: "first" } }, { dueDate: "asc" }],
        take: 200,
    })
    return items.map((i) => ({ id: i.id, title: i.title, person: i.checklist.employee.displayName, personId: i.checklist.employeeId, mine: i.checklist.employeeId === me.ownEmployeeId, checklist: i.checklist.name, dueDate: ymd(i.dueDate), done: !!i.doneAt }))
}

export async function listChecklistTemplates(...a: Parameters<typeof _listChecklistTemplates>) { return safeAction(() => _listChecklistTemplates(...a)) }
export async function saveChecklistTemplate(...a: Parameters<typeof _saveChecklistTemplate>) { return safeAction(() => _saveChecklistTemplate(...a)) }
export async function deleteChecklistTemplate(...a: Parameters<typeof _deleteChecklistTemplate>) { return safeAction(() => _deleteChecklistTemplate(...a)) }
export async function addStarterChecklists(...a: Parameters<typeof _addStarterChecklists>) { return safeAction(() => _addStarterChecklists(...a)) }
export async function startChecklist(...a: Parameters<typeof _startChecklist>) { return safeAction(() => _startChecklist(...a)) }
export async function employeeChecklists(...a: Parameters<typeof _employeeChecklists>) { return safeAction(() => _employeeChecklists(...a)) }
export async function tickChecklistItem(...a: Parameters<typeof _tickChecklistItem>) { return safeAction(() => _tickChecklistItem(...a)) }
export async function waiveChecklistItem(...a: Parameters<typeof _waiveChecklistItem>) { return safeAction(() => _waiveChecklistItem(...a)) }
export async function deleteChecklist(...a: Parameters<typeof _deleteChecklist>) { return safeAction(() => _deleteChecklist(...a)) }
export async function checklistSummary(...a: Parameters<typeof _checklistSummary>) { return safeAction(() => _checklistSummary(...a)) }
export async function myChecklistTasks(...a: Parameters<typeof _myChecklistTasks>) { return safeAction(() => _myChecklistTasks(...a)) }
