"use server"

import { revalidatePath } from "next/cache"
import { prisma } from "@/lib/prisma"
import { getTenantManagerId } from "@/lib/get-tenant-id"
import { getCurrentUser } from "@/lib/current-user"
import { assertPlanFeature } from "@/lib/plan-limits"
import { assertTenantRefs } from "@/lib/tenant-refs"
import { safeAction } from "@/lib/safe-action"
import { logTenantAudit } from "@/lib/tenant-audit"
import { patchTenantSettings } from "@/lib/tenant-settings-lock"
import { businessToday } from "@/lib/attendance"
import { createEmployeeChecklist } from "@/lib/checklist-store"
import { isUuid } from "@/lib/utils"

/** Exits are Full HR only: the reason and the exit interview are never shown to anyone else */
const MODULE = "hr"
const FEATURE = "lifecycle" as const

export type ExitType = "RESIGNATION" | "TERMINATION"
const STATUS_AFTER: Record<ExitType, "RESIGNED" | "TERMINATED"> = { RESIGNATION: "RESIGNED", TERMINATION: "TERMINATED" }
const MAX_QUESTIONS = 20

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

function questionsOf(settings: unknown): string[] {
    const q = ((settings ?? {}) as { hr?: { exitQuestions?: unknown } }).hr?.exitQuestions
    return Array.isArray(q) ? q.filter((x): x is string => typeof x === "string" && !!x.trim()).slice(0, MAX_QUESTIONS) : []
}

// ---- Exit interview questions (HR Settings) ----

async function _getExitQuestions(): Promise<string[]> {
    const tenantId = await hr()
    return questionsOf((await prisma.tenant.findUnique({ where: { id: tenantId }, select: { settings: true } }))?.settings)
}

async function _saveExitQuestions(questions: string[]): Promise<{ done: true }> {
    const tenantId = await hr()
    const clean = (Array.isArray(questions) ? questions : []).map((q) => String(q ?? "").trim().slice(0, 300)).filter(Boolean)
    if (clean.length > MAX_QUESTIONS) throw new Error(`Up to ${MAX_QUESTIONS} questions`)
    await patchTenantSettings(tenantId, (s) => ({ ...s, hr: { ...((s.hr ?? {}) as Record<string, unknown>), exitQuestions: clean } }))
    await logTenantAudit(tenantId, "EXIT_QUESTIONS_SAVED", { metadata: { count: clean.length } })
    revalidatePath("/hr/settings/exit-interview")
    return { done: true }
}

// ---- One person's exit ----

async function _startExit(input: { employeeId: string; type: string; noticeDate: string; lastWorkingDay: string; reason?: string; checklistTemplateId?: string | null }): Promise<{ id: string }> {
    const tenantId = await hr()
    await assertTenantRefs(tenantId, { employee: input.employeeId })
    if (input.type !== "RESIGNATION" && input.type !== "TERMINATION") throw new Error("Choose resignation or termination")
    const notice = realDay(input.noticeDate)
    const last = realDay(input.lastWorkingDay)
    if (!notice) throw new Error("Choose the day notice was given")
    if (!last) throw new Error("Choose the last working day")
    if (last < notice) throw new Error("The last working day can't be before the notice day")
    const e = await prisma.employee.findFirstOrThrow({ where: { id: input.employeeId, tenantId }, select: { status: true, joiningDate: true } })
    if (e.status === "RESIGNED" || e.status === "TERMINATED") throw new Error("This person has already left")
    if (last < ymd(e.joiningDate)!) throw new Error("The last working day can't be before the joining date")
    const template = input.checklistTemplateId
        ? (isUuid(input.checklistTemplateId) ? await prisma.checklistTemplate.findFirst({ where: { id: input.checklistTemplateId, tenantId, kind: "OFFBOARDING" } }) : null)
        : null
    if (input.checklistTemplateId && !template) throw new Error("Offboarding checklist not found")
    const reason = String(input.reason ?? "").trim().slice(0, 2000) || null
    const user = await getCurrentUser()
    const row = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`exit:${tenantId}:${input.employeeId}`}))`
        if (await tx.employeeExit.count({ where: { tenantId, employeeId: input.employeeId, status: "OPEN" } })) throw new Error("An exit is already in progress for this person")
        // An offboarding list already open (from before exits) becomes this exit's; else the chosen one starts, due days from the notice day
        const existing = await tx.employeeChecklist.findFirst({ where: { tenantId, employeeId: input.employeeId, kind: "OFFBOARDING", completedAt: null }, select: { id: true } })
        const checklist = existing ?? (template ? await createEmployeeChecklist(tx, { tenantId, employeeId: input.employeeId, template, start: notice, createdBy: user?.id ?? null }) : null)
        return tx.employeeExit.create({
            data: { tenantId, employeeId: input.employeeId, type: input.type, noticeDate: new Date(`${notice}T00:00:00Z`), lastWorkingDay: new Date(`${last}T00:00:00Z`), reason, checklistId: checklist?.id ?? null, createdBy: user?.id ?? null },
            select: { id: true },
        })
    })
    await logTenantAudit(tenantId, "EXIT_STARTED", { target: { type: "employee", id: input.employeeId }, metadata: { type: input.type, lastWorkingDay: last } })
    revalidatePath(`/hr/employees/${input.employeeId}`)
    return row
}

export interface ExitView {
    id: string
    type: ExitType
    status: "OPEN" | "COMPLETED" | "CANCELLED"
    noticeDate: string
    lastWorkingDay: string
    reason: string | null
    completedAt: string | null
    checklist: { done: number; total: number; complete: boolean } | null
    interview: { question: string; answer: string }[]
    interviewedAt: string | null
    /** Questions to ask (the business's current ones) when no interview is saved yet */
    questions: string[]
}

/** The person's latest exit that isn't cancelled (open or completed), or null */
async function _getEmployeeExit(employeeId: string): Promise<ExitView | null> {
    const tenantId = await hr()
    const e = isUuid(employeeId) ? await prisma.employee.findFirst({ where: { id: employeeId, tenantId }, select: { status: true } }) : null
    if (!e) throw new Error("Employee not found")
    const left = e.status === "RESIGNED" || e.status === "TERMINATED"
    const [x, t] = await Promise.all([
        // An open exit, or the completed one while they're still gone (a rehire starts afresh)
        prisma.employeeExit.findFirst({ where: { tenantId, employeeId, status: left ? { in: ["OPEN", "COMPLETED"] } : "OPEN" }, orderBy: { createdAt: "desc" } }),
        prisma.tenant.findUnique({ where: { id: tenantId }, select: { settings: true } }),
    ])
    if (!x) return null
    const items = x.checklistId ? await prisma.employeeChecklistItem.findMany({ where: { tenantId, checklistId: x.checklistId }, select: { doneAt: true, waivedReason: true } }) : null
    const done = items?.filter((i) => i.doneAt || i.waivedReason).length ?? 0
    const interview = Array.isArray(x.interview) ? (x.interview as { question?: unknown; answer?: unknown }[]).map((r) => ({ question: String(r.question ?? ""), answer: String(r.answer ?? "") })) : []
    return {
        id: x.id, type: x.type as ExitType, status: x.status as ExitView["status"], noticeDate: ymd(x.noticeDate)!, lastWorkingDay: ymd(x.lastWorkingDay)!, reason: x.reason, completedAt: ymd(x.completedAt),
        checklist: items ? { done, total: items.length, complete: done === items.length } : null,
        interview, interviewedAt: ymd(x.interviewedAt), questions: questionsOf(t?.settings),
    }
}

async function openExit(tenantId: string, id: string) {
    const x = isUuid(id) ? await prisma.employeeExit.findFirst({ where: { id, tenantId } }) : null
    if (!x) throw new Error("Exit not found")
    if (x.status !== "OPEN") throw new Error("This exit is already closed")
    return x
}

/** HR records the exit interview: the questions as asked, with the answers */
async function _saveExitInterview(id: string, answers: { question: string; answer: string }[]): Promise<{ done: true }> {
    const tenantId = await hr()
    const x = await openExit(tenantId, id)
    const rows = (Array.isArray(answers) ? answers : []).slice(0, MAX_QUESTIONS).map((r) => ({ question: String(r?.question ?? "").trim().slice(0, 300), answer: String(r?.answer ?? "").trim().slice(0, 4000) })).filter((r) => r.question)
    if (!rows.some((r) => r.answer)) throw new Error("Write at least one answer")
    await prisma.employeeExit.updateMany({ where: { id: x.id, tenantId, status: "OPEN" }, data: { interview: rows, interviewedAt: new Date() } })
    await logTenantAudit(tenantId, "EXIT_INTERVIEW_SAVED", { target: { type: "employee", id: x.employeeId } }) // answers never in the log
    revalidatePath(`/hr/employees/${x.employeeId}`)
    return { done: true }
}

/** Every clearance done or waived → the person becomes Resigned/Terminated with their last working day */
async function _completeExit(id: string): Promise<{ done: true }> {
    const tenantId = await hr()
    const first = await openExit(tenantId, id)
    const { today } = await businessToday(tenantId)
    if (ymd(first.lastWorkingDay)! > today) throw new Error(`Complete the exit on or after the last working day (${ymd(first.lastWorkingDay)}): until then they're still working`)
    await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM employee_exits WHERE id = ${first.id}::uuid AND tenant_id = ${tenantId}::uuid FOR UPDATE`
        const x = await tx.employeeExit.findFirstOrThrow({ where: { id: first.id, tenantId } })
        if (x.status !== "OPEN") throw new Error("This exit is already closed")
        const e = await tx.employee.findFirstOrThrow({ where: { id: x.employeeId, tenantId }, select: { status: true } })
        if (e.status === "RESIGNED" || e.status === "TERMINATED") throw new Error("Their status was already changed on the employee form. Cancel this exit, or set them back to active first.")
        if (x.checklistId) {
            // Ticks lock the checklist row: wait for any in flight, so the count below is final
            await tx.$queryRaw`SELECT id FROM employee_checklists WHERE id = ${x.checklistId}::uuid AND tenant_id = ${tenantId}::uuid FOR UPDATE`
            const open = await tx.employeeChecklistItem.count({ where: { tenantId, checklistId: x.checklistId, doneAt: null, waivedReason: null } })
            if (open) throw new Error(`${open} offboarding task${open === 1 ? " is" : "s are"} still open. Tick or waive ${open === 1 ? "it" : "them"} first.`)
        }
        await tx.employee.updateMany({ where: { id: x.employeeId, tenantId }, data: { status: STATUS_AFTER[x.type as ExitType], exitDate: x.lastWorkingDay } })
        await tx.employeeExit.updateMany({ where: { id: x.id, tenantId }, data: { status: "COMPLETED", completedAt: new Date() } })
    })
    await logTenantAudit(tenantId, "EXIT_COMPLETED", { target: { type: "employee", id: first.employeeId }, metadata: { type: first.type, lastWorkingDay: ymd(first.lastWorkingDay) } })
    revalidatePath(`/hr/employees/${first.employeeId}`)
    return { done: true }
}

/** The person stays (resignation withdrawn): the exit is kept as cancelled and its offboarding tasks removed */
async function _cancelExit(id: string): Promise<{ done: true }> {
    const tenantId = await hr()
    const x = await openExit(tenantId, id)
    await prisma.$transaction(async (tx) => {
        const { count } = await tx.employeeExit.updateMany({ where: { id: x.id, tenantId, status: "OPEN" }, data: { status: "CANCELLED" } })
        if (!count) throw new Error("This exit is already closed")
        if (x.checklistId) await tx.employeeChecklist.deleteMany({ where: { id: x.checklistId, tenantId } })
    })
    await logTenantAudit(tenantId, "EXIT_CANCELLED", { target: { type: "employee", id: x.employeeId } })
    revalidatePath(`/hr/employees/${x.employeeId}`)
    return { done: true }
}

export interface ExitSummaryRow { id: string; employeeId: string; employee: string; type: ExitType; status: string; noticeDate: string; lastWorkingDay: string; tasksDone: number | null; tasksTotal: number | null; interviewed: boolean }

/** HR list: exits in progress, then those completed in the last 90 days */
async function _exitSummary(): Promise<{ today: string; rows: ExitSummaryRow[] }> {
    const tenantId = await hr()
    const { today } = await businessToday(tenantId)
    const since = new Date(Date.parse(`${today}T00:00:00Z`) - 90 * 86_400_000)
    const rows = await prisma.employeeExit.findMany({
        where: { tenantId, OR: [{ status: "OPEN" }, { status: "COMPLETED", completedAt: { gte: since } }] },
        include: { employee: { select: { displayName: true } } },
        orderBy: [{ status: "desc" }, { lastWorkingDay: "asc" }],
        take: 500,
    })
    const ids = rows.map((r) => r.checklistId).filter((x): x is string => !!x)
    const items = ids.length ? await prisma.employeeChecklistItem.findMany({ where: { tenantId, checklistId: { in: ids } }, select: { checklistId: true, doneAt: true, waivedReason: true } }) : []
    return {
        today,
        rows: rows.map((r) => {
            const mine = r.checklistId ? items.filter((i) => i.checklistId === r.checklistId) : null
            return {
                id: r.id, employeeId: r.employeeId, employee: r.employee.displayName, type: r.type as ExitType, status: r.status, noticeDate: ymd(r.noticeDate)!, lastWorkingDay: ymd(r.lastWorkingDay)!,
                tasksDone: mine ? mine.filter((i) => i.doneAt || i.waivedReason).length : null, tasksTotal: mine ? mine.length : null, interviewed: !!r.interviewedAt,
            }
        }),
    }
}

export async function getExitQuestions(...a: Parameters<typeof _getExitQuestions>) { return safeAction(() => _getExitQuestions(...a)) }
export async function saveExitQuestions(...a: Parameters<typeof _saveExitQuestions>) { return safeAction(() => _saveExitQuestions(...a)) }
export async function startExit(...a: Parameters<typeof _startExit>) { return safeAction(() => _startExit(...a)) }
export async function getEmployeeExit(...a: Parameters<typeof _getEmployeeExit>) { return safeAction(() => _getEmployeeExit(...a)) }
export async function saveExitInterview(...a: Parameters<typeof _saveExitInterview>) { return safeAction(() => _saveExitInterview(...a)) }
export async function completeExit(...a: Parameters<typeof _completeExit>) { return safeAction(() => _completeExit(...a)) }
export async function cancelExit(...a: Parameters<typeof _cancelExit>) { return safeAction(() => _cancelExit(...a)) }
export async function exitSummary(...a: Parameters<typeof _exitSummary>) { return safeAction(() => _exitSummary(...a)) }
