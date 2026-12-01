"use server"

import { getCurrentUser } from "@/lib/current-user"
import { recordSalaryRevision } from "@/lib/salary"
import { revalidatePath } from "next/cache"
import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { nextSequence } from "@/lib/sequence"
import { getTenantId, getTenantManagerId, getTenantWriterId } from "@/lib/get-tenant-id"
import { getTenantDefaults } from "@/lib/tenant-defaults"
import { assertPlanFeature } from "@/lib/plan-limits"
import { safeAction } from "@/lib/safe-action"
import { logTenantAudit } from "@/lib/tenant-audit"
import { isUuid } from "@/lib/utils"
import { tenantTimeZone, zonedDateTime } from "@/lib/timezone"
import { documentKind, removeFiles, signedDownloadUrl, storageConfigured, uploadPrivateFile } from "@/lib/storage"
import { parseLeaveDate } from "@/lib/leave-days"
import { dayDate } from "@/lib/attendance-days"
import { businessToday } from "@/lib/attendance"
import { nextStages, stageProblem, type Stage } from "@/lib/recruitment-rules"
import { fireWorkflowEvent } from "@/lib/workflow-engine"

const MODULE = "hr" as const
const FEATURE = "recruitment" as const
/** CVs are private files: stored as "private:<path>" in resume_url, downloaded through short-lived links */
const CV_BUCKET = "site-private"
const CV_PREFIX = "private:"
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "")
const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null)
const money = (v: unknown, label: string) => {
    if (v == null || v === "") return null
    const n = Number(v)
    if (!Number.isFinite(n) || n < 0) throw new Error(`${label} must be 0 or more`)
    return n
}

/* ── Job openings ── */

export async function getJobs() {
    const tenantId = await getTenantId(MODULE)
    await assertPlanFeature(tenantId, FEATURE)
    const jobs = await prisma.jobOpening.findMany({
        where: { tenantId },
        orderBy: [{ status: "asc" }, { createdAt: "desc" }],
        include: { department: { select: { name: true } }, applicants: { select: { stage: true } } },
    })
    return jobs.map((j) => ({
        id: j.id, code: j.jobCode, title: j.title, status: j.status, department: j.department?.name ?? null, location: j.location, positions: j.positionsCount,
        candidates: j.applicants.length, active: j.applicants.filter((a) => !["HIRED", "REJECTED"].includes(a.stage)).length, hired: j.applicants.filter((a) => a.stage === "HIRED").length,
    }))
}

export async function getJob(id: string) {
    const tenantId = await getTenantId(MODULE)
    await assertPlanFeature(tenantId, FEATURE)
    if (!isUuid(id)) return null
    const j = await prisma.jobOpening.findFirst({
        where: { id, tenantId },
        include: { department: { select: { id: true, name: true } }, designation: { select: { id: true, title: true } }, applicants: { orderBy: { createdAt: "desc" }, select: { id: true, applicantNumber: true, fullName: true, email: true, stage: true, rating: true, createdAt: true, currentRole: true } } },
    })
    if (!j) return null
    return {
        job: {
            id: j.id, code: j.jobCode, title: j.title, status: j.status, departmentId: j.department?.id ?? null, department: j.department?.name ?? null, designationId: j.designation?.id ?? null, designation: j.designation?.title ?? null,
            employmentType: j.employmentType, location: j.location, positions: j.positionsCount, description: j.description, requirements: j.requirements,
            salaryMin: j.salaryMin == null ? null : Number(j.salaryMin), salaryMax: j.salaryMax == null ? null : Number(j.salaryMax), currencyCode: j.currencyCode, targetDate: iso(j.targetDate),
        },
        candidates: j.applicants.map((a) => ({ id: a.id, number: a.applicantNumber, name: a.fullName, email: a.email, stage: a.stage as Stage, rating: a.rating, role: a.currentRole, applied: iso(a.createdAt)! })),
    }
}

/** Departments and designations to pick from on the job form */
export async function getJobFormLookups() {
    const tenantId = await getTenantId(MODULE)
    const [departments, designations, defaults] = await Promise.all([
        prisma.department.findMany({ where: { tenantId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
        prisma.designation.findMany({ where: { tenantId }, orderBy: { title: "asc" }, select: { id: true, title: true } }),
        getTenantDefaults(tenantId),
    ])
    return { departments, designations, currencyCode: defaults.currencyCode }
}

export interface JobInput {
    id?: string
    title: string
    departmentId?: string | null
    designationId?: string | null
    employmentType: "FULL_TIME" | "PART_TIME" | "CONTRACT" | "INTERN"
    location: string
    positions: number
    description?: string
    requirements?: string
    salaryMin?: number | null
    salaryMax?: number | null
    targetDate?: string
    status: "DRAFT" | "PUBLISHED" | "ON_HOLD" | "CLOSED"
}

async function _saveJob(input: JobInput) {
    const tenantId = await getTenantWriterId(MODULE)
    await assertPlanFeature(tenantId, FEATURE)
    const title = text(input.title, 150)
    if (!title) throw new Error("Give the job a title")
    const location = text(input.location, 100)
    if (!location) throw new Error("Say where the job is (a city, or remote)")
    if (!["FULL_TIME", "PART_TIME", "CONTRACT", "INTERN"].includes(input.employmentType)) throw new Error("Choose the kind of job")
    if (!["DRAFT", "PUBLISHED", "ON_HOLD", "CLOSED"].includes(input.status)) throw new Error("Choose a status")
    const positions = Number(input.positions)
    if (!Number.isInteger(positions) || positions < 1 || positions > 1000) throw new Error("Openings is a whole number from 1")
    const salaryMin = money(input.salaryMin, "Salary from")
    const salaryMax = money(input.salaryMax, "Salary to")
    if (salaryMin !== null && salaryMax !== null && salaryMax < salaryMin) throw new Error("Salary to can't be below salary from")
    const target = input.targetDate ? parseLeaveDate(input.targetDate) : null
    if (input.targetDate && !target) throw new Error("Choose a valid hire-by date")
    if ((input.id && !isUuid(input.id)) || (input.departmentId && !isUuid(input.departmentId)) || (input.designationId && !isUuid(input.designationId))) throw new Error("Job, department or designation not found")
    const [dept, desig] = await Promise.all([
        input.departmentId ? prisma.department.findFirst({ where: { id: input.departmentId, tenantId }, select: { id: true } }) : null,
        input.designationId ? prisma.designation.findFirst({ where: { id: input.designationId, tenantId }, select: { id: true } }) : null,
    ])
    if ((input.departmentId && !dept) || (input.designationId && !desig)) throw new Error("Department or designation not found")
    const data = {
        title, location, positionsCount: positions, employmentType: input.employmentType, status: input.status, departmentId: dept?.id ?? null, designationId: desig?.id ?? null,
        description: text(input.description, 5000) || null, requirements: text(input.requirements, 5000) || null, salaryMin, salaryMax, targetDate: target,
    }
    if (input.id) {
        const { count } = await prisma.jobOpening.updateMany({ where: { id: input.id, tenantId }, data })
        if (!count) throw new Error("Job not found")
        revalidatePath("/hr/recruitment")
        return { id: input.id }
    }
    const jobCode = await nextSequence(prisma, "jobOpening", tenantId, "JOB-", 4)
    const j = await prisma.jobOpening.create({ data: { ...data, tenantId, jobCode, currencyCode: (await getTenantDefaults(tenantId)).currencyCode } })
    await logTenantAudit(tenantId, "JOB_OPENING_CREATED", { metadata: { title } })
    revalidatePath("/hr/recruitment")
    return { id: j.id }
}

/* ── Candidates ── */

/** Adds a candidate to a job, with their CV (PDF or Word, up to 4 MB) kept private */
async function _addCandidate(form: FormData) {
    const tenantId = await getTenantWriterId(MODULE)
    await assertPlanFeature(tenantId, FEATURE)
    const jobId = String(form.get("jobId") || "")
    const job = isUuid(jobId) ? await prisma.jobOpening.findFirst({ where: { id: jobId, tenantId }, select: { id: true, status: true } }) : null
    if (!job) throw new Error("Job not found")
    if (job.status === "CLOSED") throw new Error("This job is closed")
    const fullName = text(form.get("fullName"), 120)
    const email = text(form.get("email"), 200).toLowerCase()
    if (!fullName) throw new Error("Enter the candidate's name")
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email")
    if (await prisma.jobApplicant.findFirst({ where: { tenantId, jobOpeningId: job.id, email } })) throw new Error("This person has already applied for this job")
    const years = form.get("experienceYears") ? Number(form.get("experienceYears")) : null
    if (years !== null && (!Number.isFinite(years) || years < 0 || years > 70)) throw new Error("Experience is years from 0")
    const notice = form.get("noticePeriodDays") ? Number(form.get("noticePeriodDays")) : null
    if (notice !== null && (!Number.isInteger(notice) || notice < 0 || notice > 365)) throw new Error("Notice period is days from 0 to 365")
    const portfolio = text(form.get("portfolioUrl"), 300)
    if (portfolio && !/^https:\/\/[^\s]+$/.test(portfolio)) throw new Error("Give the portfolio or LinkedIn as a full https:// link, or leave it empty")

    const expectedSalary = money(form.get("expectedSalary"), "Expected salary")
    const currentSalary = money(form.get("currentSalary"), "Current salary")
    let resumeUrl: string | null = null
    const file = form.get("cv")
    if (file instanceof File && file.size > 0) {
        if (file.size > 4 * 1024 * 1024) throw new Error("The CV must be 4 MB or smaller")
        const buf = Buffer.from(await file.arrayBuffer())
        const kind = documentKind(buf)
        if (!kind) throw new Error("Attach the CV as a PDF or Word file")
        if (!storageConfigured()) throw new Error("File uploads aren't set up yet, so the CV can't be stored")
        const path = `tenant-cvs/${tenantId}/${crypto.randomUUID()}.${kind.ext}`
        await uploadPrivateFile(CV_BUCKET, path, buf, kind.type)
        resumeUrl = CV_PREFIX + path
    }
    // If saving fails after the upload, the file goes too (no CV left without its candidate)
    const a = await (async () => {
        const applicantNumber = await nextSequence(prisma, "jobApplicant", tenantId, "CAN-", 5)
        return prisma.jobApplicant.create({
        data: {
            tenantId, jobOpeningId: job.id, applicantNumber, fullName, email, stage: "APPLIED", rating: null,
            phone: text(form.get("phone"), 40) || null, currentCompany: text(form.get("currentCompany"), 120) || null, currentRole: text(form.get("currentRole"), 120) || null,
            experienceYears: years, noticePeriodDays: notice, expectedSalary, currentSalary,
            portfolioUrl: portfolio || null, resumeUrl, notes: text(form.get("notes"), 3000) || null,
        },
        })
    })().catch(async (error) => {
        if (resumeUrl) await removeFiles(CV_BUCKET, [resumeUrl.slice(CV_PREFIX.length)])
        throw error
    })
    revalidatePath("/hr/recruitment")
    return { id: a.id }
}

export async function getCandidate(id: string) {
    const tenantId = await getTenantId(MODULE)
    await assertPlanFeature(tenantId, FEATURE)
    if (!isUuid(id)) return null
    const [a, zone] = await Promise.all([
        prisma.jobApplicant.findFirst({
            where: { id, tenantId },
            include: { jobOpening: { select: { id: true, title: true, currencyCode: true, departmentId: true, designationId: true, employmentType: true } }, interviews: { orderBy: { scheduledAt: "asc" }, include: { interviewer: { select: { displayName: true } } } }, convertedEmployee: { select: { id: true, displayName: true } } },
        }),
        tenantTimeZone(tenantId),
    ])
    if (!a) return null
    const when = new Intl.DateTimeFormat("en-GB", { timeZone: zone, dateStyle: "medium", timeStyle: "short" })
    const interviewers = await prisma.employee.findMany({ where: { tenantId, status: { in: ["ACTIVE", "PROBATION"] } }, orderBy: { displayName: "asc" }, select: { id: true, displayName: true } })
    return {
        candidate: {
            id: a.id, number: a.applicantNumber, name: a.fullName, email: a.email, phone: a.phone, company: a.currentCompany, role: a.currentRole,
            experienceYears: a.experienceYears == null ? null : Number(a.experienceYears), noticePeriodDays: a.noticePeriodDays,
            currentSalary: a.currentSalary == null ? null : Number(a.currentSalary), expectedSalary: a.expectedSalary == null ? null : Number(a.expectedSalary),
            hasCv: !!a.resumeUrl?.startsWith(CV_PREFIX), portfolioUrl: a.portfolioUrl, stage: a.stage as Stage, next: nextStages(a.stage as Stage), rating: a.rating, notes: a.notes, rejectionReason: a.rejectionReason,
            hiredDate: iso(a.hiredDate), employee: a.convertedEmployee ? { id: a.convertedEmployee.id, name: a.convertedEmployee.displayName } : null, applied: iso(a.createdAt)!,
        },
        job: a.jobOpening,
        interviews: a.interviews.map((i) => ({ id: i.id, round: i.roundName, when: when.format(i.scheduledAt), minutes: i.durationMinutes, interviewer: i.interviewer?.displayName ?? i.interviewerName, link: i.meetingLink, status: i.status, rating: i.rating, feedback: i.feedback, recommendation: i.recommendation })),
        interviewers: interviewers.map((e) => ({ id: e.id, name: e.displayName })),
    }
}

/** A short-lived link to download the candidate's CV */
async function _cvLink(id: string) {
    const tenantId = await getTenantId(MODULE)
    await assertPlanFeature(tenantId, FEATURE)
    const a = isUuid(id) ? await prisma.jobApplicant.findFirst({ where: { id, tenantId }, select: { resumeUrl: true } }) : null
    if (!a?.resumeUrl?.startsWith(CV_PREFIX)) throw new Error("No CV on file")
    return { url: await signedDownloadUrl(CV_BUCKET, a.resumeUrl.slice(CV_PREFIX.length), 120) }
}

async function _moveCandidate(id: string, input: { stage: Stage; reason?: string; rating?: number | null }) {
    const tenantId = await getTenantWriterId(MODULE)
    await assertPlanFeature(tenantId, FEATURE)
    const a = isUuid(id) ? await prisma.jobApplicant.findFirst({ where: { id, tenantId }, select: { id: true, stage: true } }) : null
    if (!a) throw new Error("Candidate not found")
    if (input.stage !== a.stage) {
        const p = stageProblem(a.stage as Stage, input.stage)
        if (p) throw new Error(p)
    }
    const reason = text(input.reason, 500)
    if (input.stage === "REJECTED" && input.stage !== a.stage && !reason) throw new Error("Say why the candidate isn't going ahead")
    const rating = input.rating == null ? undefined : Number(input.rating)
    if (rating !== undefined && (!Number.isInteger(rating) || rating < 1 || rating > 5)) throw new Error("Rating is from 1 to 5")
    const { count } = await prisma.jobApplicant.updateMany({
        where: { id: a.id, tenantId, stage: a.stage },
        data: { stage: input.stage, rejectionReason: input.stage === "REJECTED" ? reason || undefined : null, ...(rating !== undefined ? { rating } : {}) },
    })
    if (!count) throw new Error("The candidate changed in another window. Refresh and try again.")
    revalidatePath("/hr/recruitment")
    return { stage: input.stage }
}

/** Schedules an interview round (time in the business's zone); a candidate still applied or screening moves to interviewing */
async function _scheduleInterview(applicantId: string, input: { round: string; date: string; time: string; minutes: number; interviewerId?: string | null; link?: string }) {
    const tenantId = await getTenantWriterId(MODULE)
    await assertPlanFeature(tenantId, FEATURE)
    const a = isUuid(applicantId) ? await prisma.jobApplicant.findFirst({ where: { id: applicantId, tenantId }, select: { id: true, stage: true } }) : null
    if (!a) throw new Error("Candidate not found")
    if (a.stage === "HIRED" || a.stage === "REJECTED") throw new Error("This candidate is no longer in the running")
    const round = text(input.round, 100)
    if (!round) throw new Error("Name the round")
    if (!parseLeaveDate(input.date ?? "") || !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time ?? "")) throw new Error("Choose the date and time")
    const minutes = Number(input.minutes)
    if (!Number.isInteger(minutes) || minutes < 5 || minutes > 480) throw new Error("Length is 5 to 480 minutes")
    const link = text(input.link, 500)
    if (link && !/^https:\/\/[^\s]+$/.test(link)) throw new Error("Give the meeting link as a full https:// link")
    // Current staff only (as offered on screen)
    const interviewer = input.interviewerId && isUuid(input.interviewerId) ? await prisma.employee.findFirst({ where: { id: input.interviewerId, tenantId, status: { in: ["ACTIVE", "PROBATION"] } }, select: { id: true, displayName: true } }) : null
    if (input.interviewerId && !interviewer) throw new Error("Interviewer not found")
    const scheduledAt = zonedDateTime(input.date, input.time, await tenantTimeZone(tenantId))
    await prisma.$transaction(async (tx) => {
        await tx.applicantInterview.create({ data: { tenantId, applicantId: a.id, roundName: round, scheduledAt, durationMinutes: minutes, interviewerId: interviewer?.id ?? null, interviewerName: interviewer?.displayName ?? null, meetingLink: link || null, status: "SCHEDULED" } })
        if (a.stage === "APPLIED" || a.stage === "SCREENING") await tx.jobApplicant.updateMany({ where: { id: a.id, tenantId, stage: a.stage }, data: { stage: "INTERVIEWING" } })
    })
    revalidatePath("/hr/recruitment")
    return { scheduled: true }
}

async function _recordInterview(id: string, input: { status: "COMPLETED" | "CANCELLED" | "NO_SHOW"; rating?: number | null; feedback?: string; recommendation?: "STRONG_HIRE" | "HIRE" | "NEUTRAL" | "NO_HIRE" | null }) {
    const tenantId = await getTenantWriterId(MODULE)
    await assertPlanFeature(tenantId, FEATURE)
    if (!["COMPLETED", "CANCELLED", "NO_SHOW"].includes(input.status)) throw new Error("Choose what happened")
    const done = input.status === "COMPLETED"
    const rating = done ? Number(input.rating) : null
    if (done && (!Number.isInteger(rating) || rating! < 1 || rating! > 5)) throw new Error("Rate the interview from 1 to 5")
    const feedback = text(input.feedback, 4000)
    if (done && !feedback) throw new Error("Write the interview feedback")
    if (done && input.recommendation && !["STRONG_HIRE", "HIRE", "NEUTRAL", "NO_HIRE"].includes(input.recommendation)) throw new Error("Choose a recommendation")
    const { count } = await prisma.applicantInterview.updateMany({
        where: { id: isUuid(id) ? id : "00000000-0000-0000-0000-000000000000", tenantId, status: "SCHEDULED" },
        data: { status: input.status, rating, feedback: feedback || null, recommendation: done ? input.recommendation ?? null : null },
    })
    if (!count) throw new Error("Interview not found, or already recorded")
    revalidatePath("/hr/recruitment")
    return { status: input.status }
}

export interface HireInput { firstName: string; lastName?: string; email: string; joiningDate: string; basicSalary: number }

/** Makes an offered candidate an employee (one transaction); the job closes when all its openings are filled */
async function _hireCandidate(id: string, input: HireInput) {
    const tenantId = await getTenantManagerId(MODULE)
    await assertPlanFeature(tenantId, FEATURE)
    const firstName = text(input.firstName, 80)
    const email = text(input.email, 200).toLowerCase()
    if (!firstName) throw new Error("Enter the first name")
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid work email")
    const joining = parseLeaveDate(input.joiningDate ?? "") ?? dayDate((await businessToday(tenantId)).today)
    const salary = Number(input.basicSalary)
    if (!Number.isFinite(salary) || salary <= 0) throw new Error("Enter the monthly salary")
    const { today } = await businessToday(tenantId)
    const hiredBy = (await getCurrentUser())?.id ?? null
    try {
        const employee = await prisma.$transaction(async (tx) => {
            // Lock the candidate first: an offer letter issued at this moment waits, then sees them hired
            if (isUuid(id)) await tx.$queryRaw`SELECT id FROM job_applicants WHERE id = ${id}::uuid AND tenant_id = ${tenantId}::uuid FOR UPDATE`
            const a = isUuid(id) ? await tx.jobApplicant.findFirst({ where: { id, tenantId }, include: { jobOpening: true } }) : null
            if (!a) throw new Error("Candidate not found")
            if (a.convertedEmployeeId) throw new Error("This candidate is already an employee")
            if (a.stage !== "OFFERED") throw new Error("Make an offer before hiring (move the candidate to Offered)")
            if (await tx.employee.findFirst({ where: { tenantId, email } })) throw new Error("An employee already has this email")
            const employeeNumber = await nextSequence(tx, "employee", tenantId, "EMP-", 4)
            const lastName = text(input.lastName, 80) || null
            const e = await tx.employee.create({
                data: {
                    tenantId, employeeNumber, firstName, lastName, displayName: lastName ? `${firstName} ${lastName}` : firstName, email, phone: a.phone,
                    departmentId: a.jobOpening.departmentId, designationId: a.jobOpening.designationId, employmentType: a.jobOpening.employmentType,
                    joiningDate: joining, status: "ACTIVE", basicSalary: salary, currencyCode: a.jobOpening.currencyCode,
                },
            })
            await recordSalaryRevision(tx, { tenantId, employeeId: e.id, effectiveDate: joining.toISOString().slice(0, 10), monthlySalary: salary, reason: "Salary when hired", createdBy: hiredBy, today })
            // Letters issued to the candidate (offer) now belong to the employee too
            await tx.employeeLetter.updateMany({ where: { tenantId, applicantId: a.id }, data: { employeeId: e.id } })
            const { count } = await tx.jobApplicant.updateMany({ where: { id: a.id, tenantId, stage: "OFFERED", convertedEmployeeId: null }, data: { stage: "HIRED", hiredDate: joining, convertedEmployeeId: e.id } })
            if (!count) throw new Error("The candidate changed in another window. Refresh and try again.")
            const hired = await tx.jobApplicant.count({ where: { tenantId, jobOpeningId: a.jobOpeningId, stage: "HIRED" } })
            if (hired >= a.jobOpening.positionsCount) await tx.jobOpening.updateMany({ where: { id: a.jobOpeningId, tenantId }, data: { status: "CLOSED" } })
            return e
        })
        await logTenantAudit(tenantId, "CANDIDATE_HIRED", { target: { type: "employee", id: employee.id }, metadata: { name: employee.displayName } })
        const [dept, desig] = await Promise.all([
            employee.departmentId ? prisma.department.findFirst({ where: { id: employee.departmentId, tenantId }, select: { name: true } }) : null,
            employee.designationId ? prisma.designation.findFirst({ where: { id: employee.designationId, tenantId }, select: { title: true } }) : null,
        ])
        fireWorkflowEvent(tenantId, "EMPLOYEE_JOINED", { employeeName: employee.displayName, department: dept?.name ?? null, designation: desig?.title ?? null }, employee.id)
        revalidatePath("/hr/recruitment")
        revalidatePath("/hr")
        return { employeeId: employee.id }
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new Error("An employee already has this email or number. Try again.")
        throw error
    }
}

/** Deletes a candidate who wasn't hired, with their CV and interviews (e.g. when asked to remove their data) */
async function _deleteCandidate(id: string) {
    const tenantId = await getTenantManagerId(MODULE)
    const a = isUuid(id) ? await prisma.jobApplicant.findFirst({ where: { id, tenantId }, select: { id: true, fullName: true, resumeUrl: true, convertedEmployeeId: true } }) : null
    if (!a) throw new Error("Candidate not found")
    if (a.convertedEmployeeId) throw new Error("A hired candidate is kept with their employee record")
    const { count } = await prisma.jobApplicant.deleteMany({ where: { id: a.id, tenantId, convertedEmployeeId: null } })
    if (!count) throw new Error("Candidate not found")
    if (a.resumeUrl?.startsWith(CV_PREFIX)) await removeFiles(CV_BUCKET, [a.resumeUrl.slice(CV_PREFIX.length)])
    await logTenantAudit(tenantId, "CANDIDATE_DELETED", { metadata: { name: a.fullName } })
    revalidatePath("/hr/recruitment")
    return { deleted: true }
}

export async function saveJob(...a: Parameters<typeof _saveJob>) { return safeAction(() => _saveJob(...a)) }
export async function addCandidate(...a: Parameters<typeof _addCandidate>) { return safeAction(() => _addCandidate(...a)) }
export async function cvLink(...a: Parameters<typeof _cvLink>) { return safeAction(() => _cvLink(...a)) }
export async function moveCandidate(...a: Parameters<typeof _moveCandidate>) { return safeAction(() => _moveCandidate(...a)) }
export async function scheduleInterview(...a: Parameters<typeof _scheduleInterview>) { return safeAction(() => _scheduleInterview(...a)) }
export async function recordInterview(...a: Parameters<typeof _recordInterview>) { return safeAction(() => _recordInterview(...a)) }
export async function hireCandidate(...a: Parameters<typeof _hireCandidate>) { return safeAction(() => _hireCandidate(...a)) }
export async function deleteCandidate(...a: Parameters<typeof _deleteCandidate>) { return safeAction(() => _deleteCandidate(...a)) }
