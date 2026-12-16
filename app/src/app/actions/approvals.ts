"use server"

import { revalidatePath } from "next/cache"
import { prisma } from "@/lib/prisma"
import { getTenantAdminId, getTenantId } from "@/lib/get-tenant-id"
import { getCurrentUser } from "@/lib/current-user"
import { safeAction } from "@/lib/safe-action"
import { logTenantAudit } from "@/lib/tenant-audit"
import { postToLedger } from "@/lib/ledger"
import { putBillOnStatement } from "@/lib/bill-statement"
import { assertOpenPeriodIn } from "@/lib/period-lock"
import { roundMoney } from "@/lib/gst-engine"
import { isUuid } from "@/lib/utils"
import { reportCaught } from "@/lib/error-reporting"
import { APPROVAL_DOCS, approvalStatus, canDecide, cleanSteps, notifyApprovalWaiting, isApprovalDoc, type ApprovalDoc, type ApprovalStatus, type ApprovalStep } from "@/lib/approvals"

/**
 * Approval chains. No single MODULE: rules are workspace settings (admins); deciding is open to whoever the rule
 * names (checked per request with canDecide); a document's status follows its module (VIEW). Documented exception.
 */

const LINK: Record<ApprovalDoc, (id: string) => string> = {
    EXPENSE: () => "/finance/expenses",
    BILL: (id) => `/finance/bills/${id}`,
    PURCHASE_ORDER: () => "/purchase",
    TIMESHEET: (id) => `/projects/timesheets/${id}`,
}

// ---- Rules (Finance → Approval rules; admins) ----

export interface ApprovalRuleRow { id: string; docType: ApprovalDoc; docLabel: string; minAmount: number; steps: ApprovalStep[] }

async function _listApprovalRules(): Promise<{ rules: ApprovalRuleRow[]; users: { id: string; name: string }[]; currency: string }> {
    const tenantId = await getTenantAdminId()
    const [rules, users, tenant] = await Promise.all([
        prisma.approvalRule.findMany({ where: { tenantId }, orderBy: [{ docType: "asc" }, { minAmount: "asc" }] }),
        prisma.user.findMany({ where: { tenantId, isActive: true }, orderBy: { fullName: "asc" }, select: { id: true, fullName: true, email: true } }),
        prisma.tenant.findUnique({ where: { id: tenantId }, select: { currencyCode: true } }),
    ])
    return {
        rules: rules.filter((r) => isApprovalDoc(r.docType)).map((r) => ({ id: r.id, docType: r.docType as ApprovalDoc, docLabel: APPROVAL_DOCS[r.docType as ApprovalDoc].label, minAmount: Number(r.minAmount), steps: cleanSteps(r.steps) })),
        users: users.map((u) => ({ id: u.id, name: u.fullName || u.email })),
        currency: tenant?.currencyCode ?? "",
    }
}

async function _saveApprovalRule(id: string | null, input: { docType: string; minAmount: number; steps: unknown }): Promise<{ id: string }> {
    const tenantId = await getTenantAdminId()
    if (!isApprovalDoc(input.docType)) throw new Error("Choose the kind of document")
    const minAmount = input.docType === "TIMESHEET" ? 0 : roundMoney(Number(input.minAmount))
    if (!Number.isFinite(minAmount) || minAmount < 0) throw new Error("Enter an amount of zero or more")
    const steps = cleanSteps(input.steps)
    const people = steps.filter((s) => s.approver === "PERSON").map((s) => s.userId!)
    if (people.length && (await prisma.user.count({ where: { tenantId, isActive: true, id: { in: people } } })) !== new Set(people).size) throw new Error("That person isn't an active member of this business")
    const clash = await prisma.approvalRule.findFirst({ where: { tenantId, docType: input.docType, minAmount, ...(id ? { NOT: { id } } : {}) }, select: { id: true } })
    if (clash) throw new Error("There is already a rule for this kind of document from that amount")
    const data = { docType: input.docType, minAmount, steps: steps as never }
    let saved: string
    if (id) {
        const { count } = isUuid(id) ? await prisma.approvalRule.updateMany({ where: { id, tenantId }, data }) : { count: 0 }
        if (!count) throw new Error("Rule not found")
        saved = id
    } else {
        saved = (await prisma.approvalRule.create({ data: { tenantId, ...data }, select: { id: true } })).id
    }
    await logTenantAudit(tenantId, "APPROVAL_RULE_SAVED", { target: { type: "approval_rule", id: saved }, metadata: { docType: input.docType, minAmount, levels: steps.length } })
    revalidatePath("/finance/approval-rules")
    return { id: saved }
}

async function _deleteApprovalRule(id: string): Promise<{ done: true }> {
    const tenantId = await getTenantAdminId()
    const { count } = isUuid(id) ? await prisma.approvalRule.deleteMany({ where: { id, tenantId } }) : { count: 0 }
    if (!count) throw new Error("Rule not found")
    await logTenantAudit(tenantId, "APPROVAL_RULE_DELETED", { target: { type: "approval_rule", id } }) // documents already waiting keep their levels
    revalidatePath("/finance/approval-rules")
    return { done: true }
}

// ---- Deciding ----

export interface MyApprovalRow { id: string; docType: ApprovalDoc; docLabel: string; title: string; party: string | null; /** In the business's currency; null = not known (no exchange rate) */ amount: number | null; currency: string; level: number; levels: number; submittedBy: string | null; submittedAt: string; link: string; ownOnlyApprover: boolean }

/** What a document is, for the waiting list */
async function describe(tenantId: string, docType: ApprovalDoc, docId: string): Promise<{ title: string; party: string | null; currency: string } | null> {
    if (docType === "BILL") {
        const b = await prisma.bill.findFirst({ where: { id: docId, tenantId }, select: { billNumber: true, currencyCode: true, contact: { select: { displayName: true } } } })
        return b ? { title: `Bill ${b.billNumber}`, party: b.contact?.displayName ?? null, currency: b.currencyCode } : null
    }
    if (docType === "EXPENSE") {
        const e = await prisma.expense.findFirst({ where: { id: docId, tenantId }, select: { expenseNumber: true, title: true, currencyCode: true, vendorName: true, vendor: { select: { displayName: true } } } })
        return e ? { title: `${e.expenseNumber} · ${e.title}`, party: e.vendor?.displayName ?? e.vendorName ?? null, currency: e.currencyCode } : null
    }
    if (docType === "PURCHASE_ORDER") {
        const p = await prisma.purchaseOrder.findFirst({ where: { id: docId, tenantId }, select: { orderNumber: true, currencyCode: true, vendor: { select: { displayName: true } } } })
        return p ? { title: `Purchase order ${p.orderNumber}`, party: p.vendor?.displayName ?? null, currency: p.currencyCode } : null
    }
    const t = await prisma.timesheet.findFirst({ where: { id: docId, tenantId }, select: { weekStart: true, employee: { select: { displayName: true } } } })
    return t ? { title: `Timesheet, week of ${new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(t.weekStart)}`, party: t.employee.displayName, currency: "" } : null
}

/** Requests waiting at a level the signed-in member may decide */
async function _myApprovals(): Promise<MyApprovalRow[]> {
    const tenantId = await getTenantId()
    const me = (await getCurrentUser())?.id
    if (!me) return []
    const pending = await prisma.approvalRequest.findMany({ where: { tenantId, status: "PENDING" }, orderBy: { createdAt: "asc" }, take: 300 })
    // Request amounts are in the business's currency (what the rules are written in)
    const base = (await prisma.tenant.findUnique({ where: { id: tenantId }, select: { currencyCode: true } }))?.currencyCode ?? ""
    const names = new Map((await prisma.user.findMany({ where: { tenantId }, select: { id: true, fullName: true, email: true } })).map((u) => [u.id, u.fullName || u.email]))
    const out: MyApprovalRow[] = []
    for (const r of pending) {
        if (!isApprovalDoc(r.docType)) continue
        const can = await canDecide(prisma, r, me)
        if (!can.ok) continue
        const d = await describe(tenantId, r.docType, r.docId)
        if (!d) continue
        out.push({
            id: r.id, docType: r.docType, docLabel: APPROVAL_DOCS[r.docType].one, title: d.title, party: d.party, amount: Number(r.amount) >= 0 ? Number(r.amount) : null, currency: base, level: r.currentStep + 1, levels: cleanSteps(r.steps).length,
            submittedBy: r.submittedBy ? names.get(r.submittedBy) ?? null : null, submittedAt: r.createdAt.toISOString(), link: LINK[r.docType](r.docId), ownOnlyApprover: can.ownOnlyApprover,
        })
    }
    return out
}

/** What a fully approved or rejected document does next (inside the decision's transaction) */
async function finish(tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0], tenantId: string, docType: ApprovalDoc, docId: string, approved: boolean): Promise<{ postBill?: string }> {
    if (docType === "BILL") {
        if (!approved) return {}
        const b = await tx.bill.findFirst({ where: { id: docId, tenantId }, select: { status: true, billDate: true } })
        if (b?.status !== "DRAFT") return {}
        await assertOpenPeriodIn(tx, tenantId, b.billDate) // opening it puts it in the books on its date
        await tx.bill.updateMany({ where: { id: docId, tenantId, status: "DRAFT" }, data: { status: "OPEN" } })
        return { postBill: docId }
    }
    if (docType === "EXPENSE") {
        await tx.expense.updateMany({ where: { id: docId, tenantId, status: "PENDING_APPROVAL" }, data: { status: approved ? "APPROVED" : "REJECTED" } })
        return {}
    }
    if (docType === "PURCHASE_ORDER") {
        if (approved) await tx.purchaseOrder.updateMany({ where: { id: docId, tenantId, status: "DRAFT" }, data: { status: "APPROVED" } })
        return {}
    }
    // TIMESHEET: approved hours can be invoiced; a rejected week can be changed and submitted again
    await tx.timesheet.updateMany({ where: { id: docId, tenantId, status: "SUBMITTED" }, data: { status: approved ? "APPROVED" : "REJECTED" } })
    return {}
}

async function _decideApproval(requestId: string, action: "APPROVED" | "REJECTED", note?: string): Promise<{ status: string }> {
    const tenantId = await getTenantId()
    const me = (await getCurrentUser())?.id
    if (!me) throw new Error("Sign in again")
    if (action !== "APPROVED" && action !== "REJECTED") throw new Error("Approve or reject")
    if (!isUuid(requestId)) throw new Error("Approval not found")
    const why = String(note ?? "").trim().slice(0, 500) || null
    if (action === "REJECTED" && !why) throw new Error("Say why it's rejected")
    const result = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM approval_requests WHERE id = ${requestId}::uuid AND tenant_id = ${tenantId}::uuid FOR UPDATE`
        const r = await tx.approvalRequest.findFirst({ where: { id: requestId, tenantId } })
        if (!r || !isApprovalDoc(r.docType)) throw new Error("Approval not found")
        if (r.status !== "PENDING") throw new Error("This has already been decided")
        const can = await canDecide(tx, r, me)
        if (!can.ok) throw new Error("This is waiting for someone else's approval")
        if (can.ownOnlyApprover && !why) throw new Error("You're approving your own document as the only approver: add a note saying why")
        await tx.approvalAction.create({ data: { tenantId, requestId, step: r.currentStep, userId: me, action, note: why } })
        const last = r.currentStep + 1 >= cleanSteps(r.steps).length
        if (action === "REJECTED") {
            await tx.approvalRequest.update({ where: { id: r.id }, data: { status: "REJECTED", rejectReason: why, decidedAt: new Date() } })
            await finish(tx, tenantId, r.docType, r.docId, false)
            return { status: "REJECTED", docType: r.docType, docId: r.docId, submittedBy: r.submittedBy }
        }
        if (!last) {
            await tx.approvalRequest.update({ where: { id: r.id }, data: { currentStep: r.currentStep + 1 } })
            return { status: "PENDING", docType: r.docType, docId: r.docId, submittedBy: r.submittedBy }
        }
        await tx.approvalRequest.update({ where: { id: r.id }, data: { status: "APPROVED", decidedAt: new Date() } })
        const next = await finish(tx, tenantId, r.docType, r.docId, true)
        return { status: "APPROVED", docType: r.docType, docId: r.docId, submittedBy: r.submittedBy, ...next }
    })
    if ("postBill" in result && result.postBill) {
        await postToLedger(tenantId, { kind: "bill", id: result.postBill })
        await putBillOnStatement(tenantId, result.postBill) // on the supplier's statement, as for a bill opened directly
    }
    await logTenantAudit(tenantId, action === "APPROVED" ? "APPROVAL_APPROVED" : "APPROVAL_REJECTED", { target: { type: result.docType.toLowerCase(), id: result.docId }, metadata: { requestId, note: why } })
    // The next level's approvers hear it's their turn
    if (result.status === "PENDING") await notifyApprovalWaiting(tenantId, requestId)
    // The submitter hears the outcome once it's final
    if (result.status !== "PENDING" && result.submittedBy && result.submittedBy !== me) {
        // The decision is saved; a failed notice mustn't look like a failed decision
        await prisma.notification.create({
            data: { type: "system", tenantId, userId: result.submittedBy, isRead: false, title: `Your ${APPROVAL_DOCS[result.docType].one} was ${result.status === "APPROVED" ? "approved" : "rejected"}`, description: why ?? undefined, link: LINK[result.docType](result.docId) },
        }).catch((err) => reportCaught(err, "approval decided: notify submitter", { tenantId, requestId }))
    }
    revalidatePath("/approvals")
    return { status: result.status }
}

/** A document's approval, for its page (anyone who can see the document's module) */
async function _getApprovalStatus(docType: string, docId: string): Promise<ApprovalStatus | null> {
    if (!isApprovalDoc(docType)) throw new Error("Unknown document")
    const tenantId = await getTenantId(APPROVAL_DOCS[docType].module)
    return approvalStatus(tenantId, docType, docId)
}

export async function listApprovalRules(...a: Parameters<typeof _listApprovalRules>) { return safeAction(() => _listApprovalRules(...a)) }
export async function saveApprovalRule(...a: Parameters<typeof _saveApprovalRule>) { return safeAction(() => _saveApprovalRule(...a)) }
export async function deleteApprovalRule(...a: Parameters<typeof _deleteApprovalRule>) { return safeAction(() => _deleteApprovalRule(...a)) }
export async function myApprovals(...a: Parameters<typeof _myApprovals>) { return safeAction(() => _myApprovals(...a)) }
export async function decideApproval(...a: Parameters<typeof _decideApproval>) { return safeAction(() => _decideApproval(...a)) }
export async function getApprovalStatus(...a: Parameters<typeof _getApprovalStatus>) { return safeAction(() => _getApprovalStatus(...a)) }
