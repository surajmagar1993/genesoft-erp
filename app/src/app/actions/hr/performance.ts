"use server"

import { revalidatePath } from "next/cache"
import { prisma } from "@/lib/prisma"
import { nextSequence } from "@/lib/sequence"
import { getTenantId, getTenantManagerId, getTenantRole } from "@/lib/get-tenant-id"
import { assertCanActForEmployee, findOwnEmployeeId } from "@/lib/employee-access"
import { assertPlanFeature } from "@/lib/plan-limits"
import { safeAction } from "@/lib/safe-action"
import { logTenantAudit } from "@/lib/tenant-audit"
import { isUuid } from "@/lib/utils"
import { parseLeaveDate } from "@/lib/leave-days"
import { nextCycleStatus, ratingProblem, weightedProgress, weightProblem, type CycleStatus } from "@/lib/performance-rules"

const MODULE = "hr" as const
const FEATURE = "performance" as const
const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null)
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "")

/* ── Review cycles ── */

export async function getCycles() {
    const tenantId = await getTenantId(MODULE)
    const cycles = await prisma.appraisalCycle.findMany({
        where: { tenantId },
        orderBy: { startDate: "desc" },
        include: { reviews: { select: { status: true } }, _count: { select: { goals: true } } },
    })
    return cycles.map((c) => ({
        id: c.id, code: c.cycleCode, title: c.title, status: c.status as CycleStatus, startDate: iso(c.startDate)!, endDate: iso(c.endDate)!,
        reviews: c.reviews.length, completed: c.reviews.filter((r) => r.status === "COMPLETED").length, goals: c._count.goals,
    }))
}

export async function getCycle(id: string) {
    const tenantId = await getTenantId(MODULE)
    if (!isUuid(id)) return null
    const c = await prisma.appraisalCycle.findFirst({
        where: { id, tenantId },
        include: {
            reviews: { orderBy: { createdAt: "asc" }, include: { employee: { select: { displayName: true, employeeNumber: true } }, reviewer: { select: { displayName: true } } } },
            goals: { select: { employeeId: true, weightage: true, progress: true, status: true } },
        },
    })
    if (!c) return null
    const inCycle = new Set(c.reviews.map((r) => r.employeeId))
    const others = await prisma.employee.findMany({ where: { tenantId, status: { in: ["ACTIVE", "PROBATION", "ON_LEAVE"] }, id: { notIn: [...inCycle] } }, orderBy: { displayName: "asc" }, select: { id: true, displayName: true, employeeNumber: true } })
    return {
        cycle: { id: c.id, code: c.cycleCode, title: c.title, status: c.status as CycleStatus, startDate: iso(c.startDate)!, endDate: iso(c.endDate)!, description: c.description, next: nextCycleStatus(c.status as CycleStatus) },
        reviews: c.reviews.map((r) => ({
            id: r.id, code: r.reviewCode, employeeId: r.employeeId, employee: r.employee.displayName, number: r.employee.employeeNumber, reviewer: r.reviewer?.displayName ?? null,
            status: r.status, selfRating: r.selfRating == null ? null : Number(r.selfRating), finalRating: r.finalRating == null ? null : Number(r.finalRating),
            goals: weightedProgress(c.goals.filter((g) => g.employeeId === r.employeeId && g.status !== "CANCELLED")),
        })),
        toAdd: others.map((e) => ({ id: e.id, name: e.displayName, number: e.employeeNumber })),
    }
}

async function _saveCycle(input: { id?: string; title: string; startDate: string; endDate: string; description?: string }) {
    const tenantId = await getTenantManagerId(MODULE)
    await assertPlanFeature(tenantId, FEATURE)
    const title = text(input.title, 100)
    if (!title) throw new Error("Give the cycle a title")
    const start = parseLeaveDate(input.startDate ?? "")
    const end = parseLeaveDate(input.endDate ?? "")
    if (!start || !end) throw new Error("Choose the start and end dates")
    if (end < start) throw new Error("The end date can't be before the start")
    const data = { title, startDate: start, endDate: end, description: text(input.description, 1000) || null }
    if (input.id) {
        const { count } = await prisma.appraisalCycle.updateMany({ where: { id: input.id, tenantId, status: { not: "COMPLETED" } }, data })
        if (!count) throw new Error("Cycle not found, or already completed")
        await logTenantAudit(tenantId, "REVIEW_CYCLE_UPDATED", { metadata: { title } })
        revalidatePath("/hr/performance")
        return { id: input.id }
    }
    const cycleCode = await nextSequence(prisma, "appraisalCycle", tenantId, `CYC-${start.getUTCFullYear()}-`, 3)
    const c = await prisma.appraisalCycle.create({ data: { ...data, tenantId, cycleCode } })
    await logTenantAudit(tenantId, "REVIEW_CYCLE_CREATED", { metadata: { title } })
    revalidatePath("/hr/performance")
    return { id: c.id }
}

/** Planning → Active → Evaluation → Completed, one step at a time */
async function _advanceCycle(id: string) {
    const tenantId = await getTenantManagerId(MODULE)
    await assertPlanFeature(tenantId, FEATURE)
    const c = isUuid(id) ? await prisma.appraisalCycle.findFirst({ where: { id, tenantId } }) : null
    if (!c) throw new Error("Cycle not found")
    const next = nextCycleStatus(c.status as CycleStatus)
    if (!next) throw new Error("This cycle is already completed")
    if (next === "COMPLETED" && (await prisma.performanceReview.count({ where: { tenantId, cycleId: c.id, status: { not: "COMPLETED" } } }))) {
        throw new Error("Finish every review in the cycle before completing it")
    }
    const { count } = await prisma.appraisalCycle.updateMany({ where: { id: c.id, tenantId, status: c.status }, data: { status: next } })
    if (!count) throw new Error("The cycle changed in another window. Refresh and try again.")
    await logTenantAudit(tenantId, "REVIEW_CYCLE_STATUS", { metadata: { title: c.title, status: next } })
    revalidatePath("/hr/performance")
    return { status: next }
}

/** Adds people to a cycle: one review each, reviewed by their reporting manager (if they have one) */
async function _addReviewees(cycleId: string, employeeIds: string[]) {
    const tenantId = await getTenantManagerId(MODULE)
    await assertPlanFeature(tenantId, FEATURE)
    const c = isUuid(cycleId) ? await prisma.appraisalCycle.findFirst({ where: { id: cycleId, tenantId } }) : null
    if (!c) throw new Error("Cycle not found")
    if (c.status === "COMPLETED") throw new Error("This cycle is completed")
    const ids = [...new Set(employeeIds ?? [])].filter(isUuid)
    if (ids.length > 1000) throw new Error("Add up to 1,000 people at a time")
    const employees = await prisma.employee.findMany({ where: { tenantId, id: { in: ids }, status: { in: ["ACTIVE", "PROBATION", "ON_LEAVE"] } }, select: { id: true, managerId: true } })
    if (!employees.length || employees.length !== ids.length) throw new Error("Choose current employees of this business")
    // One review per person per cycle, even when two people add at once
    const added = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`cycle:${c.id}`}))`
        const existing = new Set((await tx.performanceReview.findMany({ where: { tenantId, cycleId: c.id }, select: { employeeId: true } })).map((r) => r.employeeId))
        let n = 0
        for (const e of employees.filter((x) => !existing.has(x.id))) {
            const reviewCode = await nextSequence(tx, "performanceReview", tenantId, `REV-${c.startDate.getUTCFullYear()}-`, 3)
            // No ratings are filled in in advance: the employee and the reviewer give them
            await tx.performanceReview.create({ data: { tenantId, reviewCode, cycleId: c.id, employeeId: e.id, reviewerId: e.managerId, status: "SELF_REVIEW" } })
            n++
        }
        return n
    }, { timeout: 60_000 })
    await logTenantAudit(tenantId, "REVIEWS_ADDED", { metadata: { cycle: c.title, count: added } })
    revalidatePath("/hr/performance")
    return { added }
}

/* ── One review ── */

async function reviewDetail(tenantId: string, id: string) {
    const r = isUuid(id) ? await prisma.performanceReview.findFirst({
        where: { id, tenantId },
        include: { employee: { select: { displayName: true, employeeNumber: true, userId: true } }, reviewer: { select: { displayName: true } }, cycle: { select: { id: true, title: true, status: true, startDate: true, endDate: true } } },
    }) : null
    if (!r) return null
    const goals = await prisma.employeeGoal.findMany({ where: { tenantId, employeeId: r.employeeId, cycleId: r.cycleId }, orderBy: { createdAt: "asc" } })
    return {
        id: r.id, code: r.reviewCode, status: r.status, employeeId: r.employeeId, employee: r.employee.displayName, number: r.employee.employeeNumber, reviewer: r.reviewer?.displayName ?? null,
        cycle: { id: r.cycle.id, title: r.cycle.title, status: r.cycle.status, startDate: iso(r.cycle.startDate)!, endDate: iso(r.cycle.endDate)! },
        selfRating: r.selfRating == null ? null : Number(r.selfRating), selfFeedback: r.selfFeedback,
        managerRating: r.managerRating == null ? null : Number(r.managerRating), finalRating: r.finalRating == null ? null : Number(r.finalRating),
        managerFeedback: r.managerFeedback, strengths: r.strengths, areasOfImprovement: r.areasOfImprovement, promotionRecommended: r.promotionRecommended,
        completedAt: iso(r.completedAt),
        goals: goals.map((g) => ({ id: g.id, title: g.title, description: g.description, targetMetric: g.targetMetric, weightage: g.weightage, progress: g.progress, status: g.status, dueDate: iso(g.dueDate) })),
        goalsProgress: weightedProgress(goals.filter((g) => g.status !== "CANCELLED")),
    }
}
export type ReviewDetail = NonNullable<Awaited<ReturnType<typeof reviewDetail>>>

/** HR → Performance → a review */
export async function getReview(id: string) {
    const tenantId = await getTenantId(MODULE)
    return reviewDetail(tenantId, id)
}

/** The reviewer (a manager) rates the year and closes the review; not their own */
async function _saveManagerReview(id: string, input: { managerRating: number; finalRating: number; managerFeedback: string; strengths?: string; areasOfImprovement?: string; promotionRecommended: boolean }) {
    const tenantId = await getTenantManagerId(MODULE)
    await assertPlanFeature(tenantId, FEATURE)
    const r = isUuid(id) ? await prisma.performanceReview.findFirst({ where: { id, tenantId }, include: { employee: { select: { userId: true, displayName: true } } } }) : null
    if (!r) throw new Error("Review not found")
    if (r.employeeId === (await findOwnEmployeeId(tenantId)) && !["ADMIN", "SUPER_ADMIN"].includes(await getTenantRole())) throw new Error("Ask another manager or an admin to review you")
    for (const [v, label] of [[input.managerRating, "Manager rating"], [input.finalRating, "Final rating"]] as const) {
        const p = ratingProblem(v, label)
        if (p) throw new Error(p)
    }
    const managerFeedback = text(input.managerFeedback, 4000)
    if (!managerFeedback) throw new Error("Write the reviewer's feedback")
    const cycle = await prisma.appraisalCycle.findFirst({ where: { id: r.cycleId, tenantId }, select: { status: true } })
    if (cycle?.status === "PLANNING") throw new Error("Start the cycle before completing reviews")
    if (cycle?.status === "COMPLETED") throw new Error("This cycle is completed")
    const { count } = await prisma.performanceReview.updateMany({
        where: { id: r.id, tenantId, status: { in: ["SELF_REVIEW", "MANAGER_REVIEW"] } },
        data: {
            managerRating: input.managerRating, finalRating: input.finalRating, managerFeedback,
            strengths: text(input.strengths, 2000) || null, areasOfImprovement: text(input.areasOfImprovement, 2000) || null,
            promotionRecommended: !!input.promotionRecommended, status: "COMPLETED", completedAt: new Date(),
        },
    })
    if (!count) throw new Error("This review is already completed")
    await logTenantAudit(tenantId, "REVIEW_COMPLETED", { target: { type: "employee", id: r.employeeId }, metadata: { employee: r.employee.displayName, finalRating: input.finalRating } })
    revalidatePath("/hr/performance")
    return { completed: true }
}

/* ── Goals ── */

async function _saveGoal(input: { id?: string; employeeId: string; cycleId: string; title: string; description?: string; targetMetric?: string; weightage: number; dueDate?: string }) {
    const tenantId = await getTenantManagerId(MODULE)
    // Editing: the goal's own employee and cycle decide, whatever the request says
    if (input.id) {
        const g = isUuid(input.id) ? await prisma.employeeGoal.findFirst({ where: { id: input.id, tenantId }, select: { employeeId: true, cycleId: true } }) : null
        if (!g || !g.cycleId) throw new Error("Goal not found")
        input = { ...input, employeeId: g.employeeId, cycleId: g.cycleId }
    }
    await assertPlanFeature(tenantId, FEATURE)
    const title = text(input.title, 200)
    if (!title) throw new Error("Give the goal a title")
    const [emp, cycle] = await Promise.all([
        isUuid(input.employeeId) ? prisma.employee.findFirst({ where: { id: input.employeeId, tenantId }, select: { id: true } }) : null,
        isUuid(input.cycleId) ? prisma.appraisalCycle.findFirst({ where: { id: input.cycleId, tenantId }, select: { id: true, status: true } }) : null,
    ])
    if (!emp || !cycle) throw new Error("Employee or cycle not found")
    if (cycle.status === "COMPLETED") throw new Error("This cycle is completed")
    const others = await prisma.employeeGoal.findMany({ where: { tenantId, employeeId: emp.id, cycleId: cycle.id, id: input.id ? { not: input.id } : undefined, status: { not: "CANCELLED" } }, select: { weightage: true } })
    const w = weightProblem(others.map((o) => o.weightage), Number(input.weightage))
    if (w) throw new Error(w)
    const due = input.dueDate ? parseLeaveDate(input.dueDate) : null
    if (input.dueDate && !due) throw new Error("Choose a valid due date")
    const data = { title, description: text(input.description, 1000) || null, targetMetric: text(input.targetMetric, 200) || null, weightage: Number(input.weightage), dueDate: due }
    if (input.id) {
        const { count } = await prisma.employeeGoal.updateMany({ where: { id: input.id, tenantId, employeeId: emp.id, cycleId: cycle.id }, data })
        if (!count) throw new Error("Goal not found")
        revalidatePath("/hr/performance")
        return { id: input.id }
    }
    const goalCode = await nextSequence(prisma, "employeeGoal", tenantId, "GOAL-", 4)
    const g = await prisma.employeeGoal.create({ data: { ...data, tenantId, goalCode, employeeId: emp.id, cycleId: cycle.id } })
    revalidatePath("/hr/performance")
    return { id: g.id }
}

/** Progress on a goal: the employee themselves (portal) or HR */
async function _updateGoalProgress(id: string, progress: number) {
    const tenantId = await getTenantId()
    const g = isUuid(id) ? await prisma.employeeGoal.findFirst({ where: { id, tenantId }, include: { cycle: { select: { status: true } } } }) : null
    if (!g) throw new Error("Goal not found")
    await assertCanActForEmployee(tenantId, g.employeeId)
    await assertPlanFeature(tenantId, FEATURE)
    if (g.cycle?.status === "COMPLETED") throw new Error("This cycle is completed")
    if (g.status === "CANCELLED") throw new Error("This goal was cancelled")
    const p = Number(progress)
    if (!Number.isInteger(p) || p < 0 || p > 100) throw new Error("Progress is a whole number from 0 to 100")
    await prisma.employeeGoal.updateMany({ where: { id: g.id, tenantId, status: { not: "CANCELLED" } }, data: { progress: p, status: p >= 100 ? "ACHIEVED" : p > 0 ? "IN_PROGRESS" : "NOT_STARTED" } })
    revalidatePath("/hr/performance")
    revalidatePath("/hr/portal")
    return { progress: p }
}

/* ── Self-service (Employee Portal) ── */

/** The signed-in employee's own reviews and goals */
export async function getMyPerformance() {
    const tenantId = await getTenantId()
    const own = await findOwnEmployeeId(tenantId)
    if (!own) return null
    const reviews = await prisma.performanceReview.findMany({ where: { tenantId, employeeId: own }, orderBy: { createdAt: "desc" }, take: 10, select: { id: true } })
    return { employeeId: own, reviews: (await Promise.all(reviews.map((r) => reviewDetail(tenantId, r.id)))).filter((r): r is ReviewDetail => !!r) }
}

/** Only the employee themselves writes their self-review (not a manager on their behalf) */
async function _submitSelfReview(id: string, input: { selfRating: number; selfFeedback: string }) {
    const tenantId = await getTenantId()
    await assertPlanFeature(tenantId, FEATURE)
    const own = await findOwnEmployeeId(tenantId)
    const r = isUuid(id) ? await prisma.performanceReview.findFirst({ where: { id, tenantId } }) : null
    if (!r || !own || r.employeeId !== own) throw new Error("Review not found")
    const p = ratingProblem(input.selfRating, "Your rating")
    if (p) throw new Error(p)
    const selfFeedback = text(input.selfFeedback, 4000)
    if (!selfFeedback) throw new Error("Write a few words about your year")
    const { count } = await prisma.performanceReview.updateMany({ where: { id: r.id, tenantId, status: "SELF_REVIEW" }, data: { selfRating: input.selfRating, selfFeedback, status: "MANAGER_REVIEW" } })
    if (!count) throw new Error("Your self-review has already been sent")
    revalidatePath("/hr/portal")
    revalidatePath("/hr/performance")
    return { sent: true }
}

/* ── Training ── */

export async function getPrograms() {
    const tenantId = await getTenantId(MODULE)
    const programs = await prisma.trainingProgram.findMany({ where: { tenantId }, orderBy: [{ status: "asc" }, { startDate: "desc" }], include: { enrollments: { select: { status: true } } } })
    return programs.map((p) => ({
        id: p.id, code: p.programCode, title: p.title, category: p.category, mode: p.mode, status: p.status, trainer: p.trainer,
        startDate: iso(p.startDate), endDate: iso(p.endDate), seats: p.maxParticipants,
        enrolled: p.enrollments.filter((e) => e.status !== "DROPPED").length, completed: p.enrollments.filter((e) => e.status === "COMPLETED").length,
    }))
}

export async function getProgram(id: string) {
    const tenantId = await getTenantId(MODULE)
    if (!isUuid(id)) return null
    const p = await prisma.trainingProgram.findFirst({ where: { id, tenantId }, include: { enrollments: { orderBy: { enrolledAt: "asc" }, include: { employee: { select: { displayName: true, employeeNumber: true } } } } } })
    if (!p) return null
    const enrolled = new Set(p.enrollments.map((e) => e.employeeId))
    const others = await prisma.employee.findMany({ where: { tenantId, status: { in: ["ACTIVE", "PROBATION", "ON_LEAVE"] }, id: { notIn: [...enrolled] } }, orderBy: { displayName: "asc" }, select: { id: true, displayName: true, employeeNumber: true } })
    return {
        program: { id: p.id, code: p.programCode, title: p.title, category: p.category, mode: p.mode, status: p.status, trainer: p.trainer, description: p.description, durationHours: p.durationHours == null ? null : Number(p.durationHours), startDate: iso(p.startDate), endDate: iso(p.endDate), seats: p.maxParticipants },
        enrollments: p.enrollments.map((e) => ({ id: e.id, employee: e.employee.displayName, number: e.employee.employeeNumber, status: e.status, score: e.score == null ? null : Number(e.score), completedAt: iso(e.completedAt) })),
        toEnrol: others.map((e) => ({ id: e.id, name: e.displayName, number: e.employeeNumber })),
    }
}

const CATEGORIES = ["TECHNICAL", "COMPLIANCE", "LEADERSHIP", "SOFT_SKILLS", "PRODUCT"] as const
const MODES = ["ONLINE", "CLASSROOM", "HYBRID"] as const
const PROGRAM_STATUS = ["UPCOMING", "ACTIVE", "COMPLETED", "ARCHIVED"] as const

export interface ProgramInput {
    id?: string
    title: string
    category: (typeof CATEGORIES)[number]
    mode: (typeof MODES)[number]
    status: (typeof PROGRAM_STATUS)[number]
    trainer?: string
    description?: string
    durationHours?: number | null
    startDate?: string
    endDate?: string
    seats: number
}

async function _saveProgram(input: ProgramInput) {
    const tenantId = await getTenantManagerId(MODULE)
    await assertPlanFeature(tenantId, FEATURE)
    const title = text(input.title, 150)
    if (!title) throw new Error("Give the programme a title")
    if (!CATEGORIES.includes(input.category) || !MODES.includes(input.mode) || !PROGRAM_STATUS.includes(input.status)) throw new Error("Choose a category, mode and status")
    const seats = Number(input.seats)
    if (!Number.isInteger(seats) || seats < 1 || seats > 10000) throw new Error("Seats is a whole number from 1")
    const hours = input.durationHours == null || (input.durationHours as unknown) === "" ? null : Number(input.durationHours)
    if (hours !== null && (!Number.isFinite(hours) || hours <= 0 || hours > 9999)) throw new Error("Hours must be more than 0")
    const start = input.startDate ? parseLeaveDate(input.startDate) : null
    const end = input.endDate ? parseLeaveDate(input.endDate) : null
    if ((input.startDate && !start) || (input.endDate && !end)) throw new Error("Choose valid dates")
    if (start && end && end < start) throw new Error("The end date can't be before the start")
    const data = { title, category: input.category, mode: input.mode, status: input.status, trainer: text(input.trainer, 100) || null, description: text(input.description, 2000) || null, durationHours: hours, startDate: start, endDate: end, maxParticipants: seats }
    if (input.id) {
        const { count } = await prisma.trainingProgram.updateMany({ where: { id: input.id, tenantId }, data })
        if (!count) throw new Error("Programme not found")
        revalidatePath("/hr/performance/training")
        return { id: input.id }
    }
    const programCode = await nextSequence(prisma, "trainingProgram", tenantId, "TRN-", 4)
    const p = await prisma.trainingProgram.create({ data: { ...data, tenantId, programCode } })
    await logTenantAudit(tenantId, "TRAINING_PROGRAM_CREATED", { metadata: { title } })
    revalidatePath("/hr/performance/training")
    return { id: p.id }
}

/** Enrols people up to the seats left */
async function _enrol(programId: string, employeeIds: string[]) {
    const tenantId = await getTenantManagerId(MODULE)
    await assertPlanFeature(tenantId, FEATURE)
    const p = isUuid(programId) ? await prisma.trainingProgram.findFirst({ where: { id: programId, tenantId }, include: { enrollments: { select: { employeeId: true, status: true } } } }) : null
    if (!p) throw new Error("Programme not found")
    if (p.status === "COMPLETED" || p.status === "ARCHIVED") throw new Error("This programme is closed")
    const ids = [...new Set(employeeIds ?? [])].filter(isUuid).filter((id) => !p.enrollments.some((e) => e.employeeId === id))
    const employees = await prisma.employee.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true } })
    if (!employees.length || employees.length !== ids.length) throw new Error("Choose people from this business")
    // Seats are counted again under a lock, so two people enrolling at once can't overfill it
    await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`training:${p.id}`}))`
        const taken = await tx.trainingEnrollment.count({ where: { tenantId, programId: p.id, status: { not: "DROPPED" } } })
        const left = p.maxParticipants - taken
        if (employees.length > left) throw new Error(`Only ${left} seat${left === 1 ? "" : "s"} left`)
        await tx.trainingEnrollment.createMany({ data: employees.map((e) => ({ tenantId, programId: p.id, employeeId: e.id })), skipDuplicates: true })
    })
    revalidatePath("/hr/performance/training")
    return { enrolled: employees.length }
}

async function _setEnrollment(id: string, input: { status: "ENROLLED" | "IN_PROGRESS" | "COMPLETED" | "DROPPED"; score?: number | null }) {
    const tenantId = await getTenantManagerId(MODULE)
    await assertPlanFeature(tenantId, FEATURE)
    if (!isUuid(id)) throw new Error("Enrolment not found")
    if (!["ENROLLED", "IN_PROGRESS", "COMPLETED", "DROPPED"].includes(input.status)) throw new Error("Choose a status")
    const score = input.score == null || (input.score as unknown) === "" ? null : Number(input.score)
    if (score !== null && (!Number.isFinite(score) || score < 0 || score > 100)) throw new Error("Score is from 0 to 100")
    const e = await prisma.trainingEnrollment.findFirst({ where: { id, tenantId }, include: { program: { select: { id: true, status: true, maxParticipants: true } } } })
    if (!e) throw new Error("Enrolment not found")
    if (e.program.status === "ARCHIVED") throw new Error("This programme is archived")
    await prisma.$transaction(async (tx) => {
        // Back from dropped takes a seat again: only if one is free
        if (e.status === "DROPPED" && input.status !== "DROPPED") {
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`training:${e.program.id}`}))`
            const taken = await tx.trainingEnrollment.count({ where: { tenantId, programId: e.program.id, status: { not: "DROPPED" } } })
            if (taken >= e.program.maxParticipants) throw new Error("No seats left")
        }
        // The completion date is when it was first marked completed
        const completedAt = input.status === "COMPLETED" ? (e.status === "COMPLETED" && e.completedAt ? e.completedAt : new Date()) : null
        await tx.trainingEnrollment.updateMany({ where: { id: e.id, tenantId }, data: { status: input.status, score, completedAt } })
    })
    revalidatePath("/hr/performance/training")
    return { status: input.status }
}

export async function saveCycle(...a: Parameters<typeof _saveCycle>) { return safeAction(() => _saveCycle(...a)) }
export async function advanceCycle(...a: Parameters<typeof _advanceCycle>) { return safeAction(() => _advanceCycle(...a)) }
export async function addReviewees(...a: Parameters<typeof _addReviewees>) { return safeAction(() => _addReviewees(...a)) }
export async function saveManagerReview(...a: Parameters<typeof _saveManagerReview>) { return safeAction(() => _saveManagerReview(...a)) }
export async function saveGoal(...a: Parameters<typeof _saveGoal>) { return safeAction(() => _saveGoal(...a)) }
export async function updateGoalProgress(...a: Parameters<typeof _updateGoalProgress>) { return safeAction(() => _updateGoalProgress(...a)) }
export async function submitSelfReview(...a: Parameters<typeof _submitSelfReview>) { return safeAction(() => _submitSelfReview(...a)) }
export async function saveProgram(...a: Parameters<typeof _saveProgram>) { return safeAction(() => _saveProgram(...a)) }
export async function enrol(...a: Parameters<typeof _enrol>) { return safeAction(() => _enrol(...a)) }
export async function setEnrollment(...a: Parameters<typeof _setEnrollment>) { return safeAction(() => _setEnrollment(...a)) }
