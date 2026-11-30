import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { unwrap } from "@/lib/action-result"
import { addCandidate, deleteCandidate, getCandidate, getJob, hireCandidate, moveCandidate, recordInterview, saveJob, scheduleInterview } from "@/app/actions/recruitment"
import { actAs, addUser, createTestTenant } from "./helpers"

const job = { title: "Accountant", location: "Pune", positions: 1, employmentType: "FULL_TIME" as const, status: "PUBLISHED" as const }
const candidate = (jobId: string, extra: Record<string, string | File> = {}) => {
    const f = new FormData()
    f.set("jobId", jobId)
    f.set("fullName", "Ria Shah")
    f.set("email", "ria@example.test")
    for (const [k, v] of Object.entries(extra)) f.set(k, v)
    return f
}

describe("recruitment (Phase 2 Step 9)", () => {
    it("a candidate moves through the pipeline, interviews are in the business's time, hiring needs an offer and closes the filled job", async () => {
        const { tenant, user } = await createTestTenant({ country: "IN" })
        actAs(user)
        const { id: jobId } = unwrap(await saveJob(job))
        expect((await prisma.jobOpening.findFirstOrThrow({ where: { id: jobId } })).currencyCode).toBe(tenant.currencyCode)
        const { id } = unwrap(await addCandidate(candidate(jobId, { experienceYears: "4" })))
        await expect(addCandidate(candidate(jobId)).then(unwrap)).rejects.toThrow(/already applied/)
        expect((await getCandidate(id))!.candidate).toMatchObject({ stage: "APPLIED", rating: null, noticePeriodDays: null, hasCv: false }) // nothing assumed

        await expect(moveCandidate(id, { stage: "HIRED" }).then(unwrap)).rejects.toThrow(/Make employee/)
        await expect(moveCandidate(id, { stage: "OFFERED" }).then(unwrap)).rejects.toThrow(/can't move/)
        unwrap(await scheduleInterview(id, { round: "Technical", date: "2026-12-10", time: "11:00", minutes: 45 }))
        const iv = await prisma.applicantInterview.findFirstOrThrow({ where: { applicantId: id } })
        expect(iv.scheduledAt.toISOString()).toBe("2026-12-10T05:30:00.000Z") // 11:00 IST
        expect((await getCandidate(id))!.candidate.stage).toBe("INTERVIEWING")
        await expect(recordInterview(iv.id, { status: "COMPLETED", rating: 4, feedback: "" }).then(unwrap)).rejects.toThrow(/feedback/)
        unwrap(await recordInterview(iv.id, { status: "COMPLETED", rating: 4, feedback: "Solid", recommendation: "HIRE" }))
        await expect(recordInterview(iv.id, { status: "COMPLETED", rating: 4, feedback: "Again" }).then(unwrap)).rejects.toThrow(/already recorded/)

        await expect(hireCandidate(id, { firstName: "Ria", email: "ria@work.test", joiningDate: "2027-01-04", basicSalary: 50000 }).then(unwrap)).rejects.toThrow(/Make an offer/)
        unwrap(await moveCandidate(id, { stage: "OFFERED" }))
        const staff = await addUser(tenant.id, "USER")
        actAs(staff)
        await expect(hireCandidate(id, { firstName: "Ria", email: "ria@work.test", joiningDate: "2027-01-04", basicSalary: 50000 }).then(unwrap)).rejects.toThrow()
        actAs(user)
        const { employeeId } = unwrap(await hireCandidate(id, { firstName: "Ria", lastName: "Shah", email: "ria@work.test", joiningDate: "2027-01-04", basicSalary: 50000 }))
        const e = await prisma.employee.findUniqueOrThrow({ where: { id: employeeId } })
        expect([e.displayName, e.joiningDate.toISOString().slice(0, 10), Number(e.basicSalary)]).toEqual(["Ria Shah", "2027-01-04", 50000])
        expect(e.employeeNumber).toMatch(/^EMP-\d{4}$/) // the same series as HR → Employees
        expect((await getJob(jobId))!.job.status).toBe("CLOSED") // 1 of 1 filled
        await expect(deleteCandidate(id).then(unwrap)).rejects.toThrow(/kept with their employee record/)
    })

    it("rejecting needs a reason and can be reconsidered; CVs must be PDF or Word; other businesses' jobs and people are refused; candidates can be deleted", async () => {
        const { user } = await createTestTenant()
        actAs(user)
        const { id: jobId } = unwrap(await saveJob(job))
        await expect(addCandidate(candidate(jobId, { cv: new File(["hello"], "cv.txt", { type: "text/plain" }) })).then(unwrap)).rejects.toThrow(/PDF or Word/)
        // every field is checked before a CV would be stored
        await expect(addCandidate(candidate(jobId, { expectedSalary: "-5", cv: new File(["%PDF-1.4"], "cv.pdf", { type: "application/pdf" }) })).then(unwrap)).rejects.toThrow(/Expected salary must be 0 or more/)
        const { id } = unwrap(await addCandidate(candidate(jobId)))
        await expect(moveCandidate(id, { stage: "REJECTED" }).then(unwrap)).rejects.toThrow(/Say why/)
        unwrap(await moveCandidate(id, { stage: "REJECTED", reason: "Not enough experience" }))
        unwrap(await moveCandidate(id, { stage: "SCREENING" }))
        expect((await getCandidate(id))!.candidate).toMatchObject({ stage: "SCREENING", rejectionReason: null })

        const other = await createTestTenant()
        const stranger = await prisma.employee.create({ data: { tenantId: other.tenant.id, employeeNumber: "X", firstName: "X", displayName: "X", email: "x@example.test" } as never })
        await expect(scheduleInterview(id, { round: "HR", date: "2026-12-10", time: "10:00", minutes: 30, interviewerId: stranger.id }).then(unwrap)).rejects.toThrow(/Interviewer not found/)
        actAs(other.user)
        await expect(addCandidate(candidate(jobId)).then(unwrap)).rejects.toThrow(/Job not found/)
        actAs(user)
        unwrap(await deleteCandidate(id))
        expect(await prisma.jobApplicant.count({ where: { id } })).toBe(0)
    })
})
