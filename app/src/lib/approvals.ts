import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { resolveAccess, isAdminRole, type ModuleKey } from "@/lib/access"
import { readTeam } from "@/lib/team-settings"
import { roundMoney } from "@/lib/gst-engine"
import { toBaseRate } from "@/lib/exchange-rates"
import { reportCaught } from "@/lib/error-reporting"
import { after } from "next/server"

/**
 * Approval chains (Phase 6 Step 4). Each business sets rules per document type: from an amount, 1–3 levels, each
 * approved by a person, any admin, a manager of the document's module (Full access) or the submitter's own manager.
 * The rule with the highest amount the document reaches applies; no rule = no approval. Nobody approves their own
 * document, except an admin who is the only possible approver, with a note. Changing the amount or supplier of a
 * document starts its approval again.
 */

export const APPROVAL_DOCS = {
    EXPENSE: { label: "Expenses", one: "expense", module: "finance" },
    BILL: { label: "Bills", one: "bill", module: "finance" },
    PURCHASE_ORDER: { label: "Purchase orders", one: "purchase order", module: "purchase" },
    TIMESHEET: { label: "Timesheets", one: "timesheet", module: "projects" },
} as const satisfies Record<string, { label: string; one: string; module: ModuleKey }>
export type ApprovalDoc = keyof typeof APPROVAL_DOCS
export const isApprovalDoc = (v: unknown): v is ApprovalDoc => typeof v === "string" && Object.hasOwn(APPROVAL_DOCS, v)

export const APPROVERS = { PERSON: "A person", ADMIN: "Any admin", MODULE_MANAGER: "A manager of the module", EMPLOYEE_MANAGER: "The submitter's own manager" } as const
export type ApproverKind = keyof typeof APPROVERS
/** "Waiting for …" wording (names stay as written) */
const WAITING_FOR: Record<ApproverKind, string> = { PERSON: "the person named in the rule", ADMIN: "any admin", MODULE_MANAGER: "a manager of the module", EMPLOYEE_MANAGER: "the submitter's own manager" }
export interface ApprovalStep { approver: ApproverKind; userId?: string | null }

type Db = Prisma.TransactionClient | typeof prisma

/** Steps from the browser or the database, checked: 1–3 levels, known kinds, a person for PERSON */
export function cleanSteps(raw: unknown): ApprovalStep[] {
    if (!Array.isArray(raw) || raw.length < 1 || raw.length > 3) throw new Error("A rule has 1 to 3 levels")
    return raw.map((r, i) => {
        const o = (r ?? {}) as Record<string, unknown>
        if (typeof o.approver !== "string" || !Object.hasOwn(APPROVERS, o.approver)) throw new Error(`Level ${i + 1}: choose who approves`)
        const approver = o.approver as ApproverKind
        const userId = approver === "PERSON" ? String(o.userId ?? "") : null
        if (approver === "PERSON" && !userId) throw new Error(`Level ${i + 1}: choose the person`)
        return { approver, userId }
    })
}

/** The rule for a document of this amount (highest "from" amount reached), or null = no approval needed. A null amount
 * (another currency with no rate known) gets the strictest rule: never let a document slip past for want of a rate. */
export async function ruleFor(db: Db, tenantId: string, docType: ApprovalDoc, amount: number | null) {
    return db.approvalRule.findFirst({ where: { tenantId, docType, ...(amount === null ? {} : { minAmount: { lte: roundMoney(amount) } }) }, orderBy: { minAmount: "desc" } })
}

/** A document's total in the business's currency (rules are written in it): its locked rate, else today's, else null */
export async function amountInBase(tenantId: string, total: number, currency: string, stored: unknown): Promise<number | null> {
    const t = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { currencyCode: true } })
    if (!currency || currency === t?.currencyCode) return roundMoney(total)
    const rate = await toBaseRate(currency, t?.currencyCode ?? "", stored)
    return rate === null ? null : roundMoney(total * rate)
}

/** Who may approve a level (user ids), for this document's submitter */
export async function approversFor(db: Db, tenantId: string, docType: ApprovalDoc, step: ApprovalStep, submittedBy: string | null): Promise<string[]> {
    const users = await db.user.findMany({ where: { tenantId, isActive: true }, select: { id: true, role: true } })
    if (step.approver === "PERSON") return users.some((u) => u.id === step.userId) ? [step.userId!] : []
    if (step.approver === "ADMIN") return users.filter((u) => isAdminRole(u.role)).map((u) => u.id)
    if (step.approver === "MODULE_MANAGER") {
        const t = await db.tenant.findUnique({ where: { id: tenantId }, select: { settings: true } })
        const access = readTeam(t?.settings).access
        return users.filter((u) => resolveAccess(u.role, access[u.id])[APPROVAL_DOCS[docType].module] === "FULL").map((u) => u.id)
    }
    // The submitter's own manager (their employee record's manager's login); none = any admin
    const me = submittedBy ? await db.employee.findFirst({ where: { tenantId, userId: submittedBy }, select: { manager: { select: { userId: true } } } }) : null
    const mgr = me?.manager?.userId
    return mgr && users.some((u) => u.id === mgr) ? [mgr] : users.filter((u) => isAdminRole(u.role)).map((u) => u.id)
}

/** Who may decide the waiting level (user ids; the submitter included only where canDecide allows it) */
export async function decidersFor(db: Db, req: { tenantId: string; docType: string; steps: unknown; currentStep: number; submittedBy: string | null }): Promise<string[]> {
    if (!isApprovalDoc(req.docType)) return []
    const step = cleanSteps(req.steps)[req.currentStep]
    if (!step) return []
    const ids = await approversFor(db, req.tenantId, req.docType, step, req.submittedBy)
    // Nobody but the submitter could decide this level (the named person submitted it, or has left): admins decide it,
    // so a document can never get stuck
    if (ids.some((id) => id !== req.submittedBy)) return ids
    const admins = (await db.user.findMany({ where: { tenantId: req.tenantId, isActive: true }, select: { id: true, role: true } })).filter((u) => isAdminRole(u.role)).map((u) => u.id)
    return [...new Set([...ids, ...admins])]
}

/**
 * Tells the people who may decide a waiting request's current level (never its submitter) in the bell. Reads the
 * request from the database, so one opened in a transaction that rolled back tells nobody. Never throws.
 */
export async function notifyApprovalWaiting(tenantId: string, requestId: string): Promise<void> {
    try {
        const r = await prisma.approvalRequest.findFirst({ where: { id: requestId, tenantId, status: "PENDING" } })
        if (!r || !isApprovalDoc(r.docType)) return
        const to = (await decidersFor(prisma, r)).filter((id) => id !== r.submittedBy)
        if (!to.length) return
        const doc = APPROVAL_DOCS[r.docType].one
        const levels = cleanSteps(r.steps).length
        await prisma.notification.createMany({
            data: to.map((userId) => ({
                type: "system", tenantId, userId, isRead: false, link: "/approvals",
                title: `A ${doc} is waiting for your approval`,
                description: levels > 1 ? `Level ${r.currentStep + 1} of ${levels}. Open Approvals to approve or reject it.` : "Open Approvals to approve or reject it.",
            })),
        })
    } catch (err) {
        await reportCaught(err, "approval waiting: notify approvers", { tenantId, requestId })
    }
}

/** Whether a user may decide the waiting level: never their own document, unless they're an admin and the only approver */
export async function canDecide(db: Db, req: { tenantId: string; docType: string; steps: unknown; currentStep: number; submittedBy: string | null }, userId: string): Promise<{ ok: boolean; ownOnlyApprover: boolean }> {
    const ids = await decidersFor(db, req)
    if (!ids.includes(userId)) return { ok: false, ownOnlyApprover: false }
    if (userId !== req.submittedBy) return { ok: true, ownOnlyApprover: false }
    const role = (await db.user.findUnique({ where: { id: userId }, select: { role: true } }))?.role
    const only = ids.length === 1 && isAdminRole(role)
    return { ok: only, ownOnlyApprover: only }
}

/**
 * A document's approvals are cancelled: waiting ones always; with `approvedToo`, finished approvals as well, so an
 * edit to the amount, supplier or currency needs approving again (an approval only holds for what was approved).
 */
export async function cancelApprovals(db: Db, tenantId: string, docType: ApprovalDoc, docId: string, approvedToo = false): Promise<void> {
    await db.approvalRequest.updateMany({ where: { tenantId, docType, docId, status: { in: approvedToo ? ["PENDING", "APPROVED"] : ["PENDING"] } }, data: { status: "CANCELLED", decidedAt: new Date() } })
}

/**
 * Before a document moves on (opened, approved, sent): fine if no rule applies to its amount, or if it was
 * approved for this same amount. Otherwise a request is opened (one at a time) and the answer is "waiting".
 */
export async function gate(db: Db, d: { tenantId: string; docType: ApprovalDoc; docId: string; amount: number | null; submittedBy: string | null; unchanged?: boolean }): Promise<"OK" | "WAITING"> {
    // A document that can't have changed since it was submitted (expenses, purchase orders: no edits) keeps its
    // request as it is; its amount isn't worked out again at today's rate (that would restart a foreign-currency one)
    if (d.unchanged) {
        const prev = await db.approvalRequest.findFirst({ where: { tenantId: d.tenantId, docType: d.docType, docId: d.docId, status: { in: ["PENDING", "APPROVED"] } }, orderBy: { createdAt: "desc" } })
        if (prev?.status === "APPROVED") return "OK"
        if (prev?.status === "PENDING") return "WAITING"
    }
    const rule = await ruleFor(db, d.tenantId, d.docType, d.amount)
    const amount = d.amount === null ? -1 : roundMoney(d.amount) // -1: unknown, never matches an approval
    if (!rule) return "OK"
    const last = await db.approvalRequest.findFirst({ where: { tenantId: d.tenantId, docType: d.docType, docId: d.docId, status: { in: ["PENDING", "APPROVED"] } }, orderBy: { createdAt: "desc" } })
    // An unknown amount (-1) never counts as approved: it could be anything
    if (last?.status === "APPROVED" && amount >= 0 && Number(last.amount) === amount) return "OK"
    if (last?.status === "PENDING" && Number(last.amount) === amount) return "WAITING"
    await cancelApprovals(db, d.tenantId, d.docType, d.docId)
    const req = await db.approvalRequest.create({ data: { tenantId: d.tenantId, docType: d.docType, docId: d.docId, amount, steps: cleanSteps(rule.steps) as never, submittedBy: d.submittedBy }, select: { id: true } })
    // After the response, so after the caller's transaction has committed (gate often runs inside one)
    const notify = () => notifyApprovalWaiting(d.tenantId, req.id)
    try { after(notify) } catch { void notify() } // outside a request (scripts): straight away
    return "WAITING"
}

export interface ApprovalStatus { status: string; level: number; levels: number; waitingFor: string | null; rejectReason: string | null; history: { at: string; by: string | null; action: string; note: string | null; level: number }[] }

/** The latest approval of a document, for its page */
export async function approvalStatus(tenantId: string, docType: ApprovalDoc, docId: string): Promise<ApprovalStatus | null> {
    const r = await prisma.approvalRequest.findFirst({ where: { tenantId, docType, docId, status: { not: "CANCELLED" } }, orderBy: { createdAt: "desc" }, include: { actions: { orderBy: { createdAt: "asc" } } } })
    if (!r) return null
    const steps = cleanSteps(r.steps)
    const names = new Map((await prisma.user.findMany({ where: { tenantId, id: { in: [...r.actions.map((a) => a.userId), ...steps.map((s) => s.userId)].filter((x): x is string => !!x) } }, select: { id: true, fullName: true, email: true } })).map((u) => [u.id, u.fullName || u.email]))
    const waiting = r.status === "PENDING" ? steps[r.currentStep] : null
    return {
        status: r.status, level: r.currentStep + 1, levels: steps.length, rejectReason: r.rejectReason,
        waitingFor: waiting ? (waiting.approver === "PERSON" ? names.get(waiting.userId!) ?? "the person named in the rule" : WAITING_FOR[waiting.approver]) : null,
        history: r.actions.map((a) => ({ at: a.createdAt.toISOString(), by: a.userId ? names.get(a.userId) ?? null : null, action: a.action, note: a.note, level: a.step + 1 })),
    }
}
