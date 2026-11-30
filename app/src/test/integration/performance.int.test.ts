import { describe, expect, it } from "vitest"
import { prisma } from "@/lib/prisma"
import { unwrap } from "@/lib/action-result"
import { addReviewees, advanceCycle, enrol, getCycle, getMyPerformance, getProgram, getReview, saveCycle, saveGoal, saveManagerReview, saveProgram, setEnrollment, submitSelfReview, updateGoalProgress } from "@/app/actions/hr/performance"
import { actAs, addUser, createTestTenant } from "./helpers"

async function setup() {
    const { tenant, user } = await createTestTenant()
    actAs(user)
    const mgrUser = await addUser(tenant.id, "MANAGER")
    const staffUser = await addUser(tenant.id, "USER")
    const mgr = await prisma.employee.create({ data: { tenantId: tenant.id, employeeNumber: "M1", firstName: "Mia", displayName: "Mia", email: "mia@example.test", userId: mgrUser.id } as never })
    const emp = await prisma.employee.create({ data: { tenantId: tenant.id, employeeNumber: "E1", firstName: "Eli", displayName: "Eli", email: "eli@example.test", userId: staffUser.id, managerId: mgr.id } as never })
    return { tenant, user, mgrUser, staffUser, mgr, emp }
}

describe("performance and training (Phase 2 Step 8)", () => {
    it("a cycle runs: people added with their manager as reviewer, goals within 100, self-review by the employee only, manager completes, cycle completes", async () => {
        const { user, mgrUser, staffUser, mgr, emp } = await setup()
        const { id: cycleId } = unwrap(await saveCycle({ title: "2026", startDate: "2026-01-01", endDate: "2026-12-31" }))
        await expect(saveCycle({ title: "Bad", startDate: "2026-12-01", endDate: "2026-01-01" }).then(unwrap)).rejects.toThrow(/before the start/)
        expect(unwrap(await addReviewees(cycleId, [emp.id, mgr.id])).added).toBe(2)
        expect(unwrap(await addReviewees(cycleId, [emp.id])).added).toBe(0) // already in
        unwrap(await advanceCycle(cycleId)) // ACTIVE: reviews can be completed from now
        const reviewId = (await getCycle(cycleId))!.reviews.find((r) => r.employeeId === emp.id)!.id
        const review = (await getReview(reviewId))!
        expect([review.status, review.reviewer, review.selfRating, review.managerRating]).toEqual(["SELF_REVIEW", "Mia", null, null]) // nothing pre-filled

        const g1 = unwrap(await saveGoal({ employeeId: emp.id, cycleId, title: "Ship the app", weightage: 70 }))
        await expect(saveGoal({ employeeId: emp.id, cycleId, title: "Too much", weightage: 40 }).then(unwrap)).rejects.toThrow(/at most 100 \(30 left\)/)
        unwrap(await saveGoal({ employeeId: emp.id, cycleId, title: "Mentor", weightage: 30 }))

        // HR can't write the self-review for them; the employee can, once
        await expect(submitSelfReview(reviewId, { selfRating: 4, selfFeedback: "x" }).then(unwrap)).rejects.toThrow(/not found/)
        actAs(staffUser)
        unwrap(await updateGoalProgress(g1.id, 100))
        await expect(submitSelfReview(reviewId, { selfRating: 6, selfFeedback: "Good year" }).then(unwrap)).rejects.toThrow(/1 to 5/)
        unwrap(await submitSelfReview(reviewId, { selfRating: 4, selfFeedback: "Good year" }))
        await expect(submitSelfReview(reviewId, { selfRating: 4, selfFeedback: "Again" }).then(unwrap)).rejects.toThrow(/already been sent/)
        expect((await getMyPerformance())!.reviews[0]).toMatchObject({ status: "MANAGER_REVIEW", goalsProgress: 70 })

        // the manager completes the review; can't complete the cycle while their own is open; can't review themselves
        actAs(mgrUser)
        const done = { managerRating: 4, finalRating: 4.5, managerFeedback: "Strong delivery", promotionRecommended: true }
        unwrap(await saveManagerReview(reviewId, done))
        await expect(saveManagerReview(reviewId, done).then(unwrap)).rejects.toThrow(/already completed/)
        const own = (await getCycle(cycleId))!.reviews.find((r) => r.employeeId === mgr.id)!.id
        await expect(saveManagerReview(own, done).then(unwrap)).rejects.toThrow(/review you/)
        actAs(user)
        unwrap(await advanceCycle(cycleId)) // EVALUATION
        await expect(advanceCycle(cycleId).then(unwrap)).rejects.toThrow(/Finish every review/)
        unwrap(await saveManagerReview(own, done)) // an admin may
        expect(unwrap(await advanceCycle(cycleId)).status).toBe("COMPLETED")
        await expect(updateGoalProgress(g1.id, 50).then(unwrap)).rejects.toThrow(/completed/)
    })

    it("reviews and goals only take people and cycles from this business", async () => {
        const { emp } = await setup()
        const { id: cycleId } = unwrap(await saveCycle({ title: "H1", startDate: "2026-01-01", endDate: "2026-06-30" }))
        const other = await createTestTenant()
        const stranger = await prisma.employee.create({ data: { tenantId: other.tenant.id, employeeNumber: "X", firstName: "X", displayName: "X", email: "x@example.test" } as never })
        await expect(addReviewees(cycleId, [stranger.id]).then(unwrap)).rejects.toThrow(/this business/)
        await expect(saveGoal({ employeeId: stranger.id, cycleId, title: "x", weightage: 10 }).then(unwrap)).rejects.toThrow(/not found/)
        expect(unwrap(await addReviewees(cycleId, [emp.id])).added).toBe(1)
    })

    it("training: seats are limited, scores 0–100, completion recorded", async () => {
        const { mgr, emp } = await setup()
        const { id } = unwrap(await saveProgram({ title: "Safety", category: "COMPLIANCE", mode: "CLASSROOM", status: "UPCOMING", seats: 1 }))
        await expect(enrol(id, [emp.id, mgr.id]).then(unwrap)).rejects.toThrow(/Only 1 seat left/)
        unwrap(await enrol(id, [emp.id]))
        const e = (await getProgram(id))!.enrollments[0]
        await expect(setEnrollment(e.id, { status: "COMPLETED", score: 120 }).then(unwrap)).rejects.toThrow(/0 to 100/)
        unwrap(await setEnrollment(e.id, { status: "COMPLETED", score: 92 }))
        expect((await getProgram(id))!.enrollments[0]).toMatchObject({ status: "COMPLETED", score: 92 })
    })

    it("review fixes: goals keep their own cycle; dropped people take a seat back only if free; completion date kept; cancelled goals frozen", async () => {
        const { emp, mgr } = await setup()
        const a = unwrap(await saveCycle({ title: "A", startDate: "2026-01-01", endDate: "2026-06-30" })).id
        const b = unwrap(await saveCycle({ title: "B", startDate: "2026-07-01", endDate: "2026-12-31" })).id
        unwrap(await addReviewees(a, [emp.id]))
        const g = unwrap(await saveGoal({ employeeId: emp.id, cycleId: a, title: "Goal", weightage: 60 }))
        unwrap(await advanceCycle(a)); unwrap(await advanceCycle(a))
        const rid = (await getCycle(a))!.reviews[0].id
        unwrap(await saveManagerReview(rid, { managerRating: 3, finalRating: 3, managerFeedback: "ok", promotionRecommended: false }))
        unwrap(await advanceCycle(a)) // completed
        // naming another (open) cycle doesn't let a completed cycle's goal be edited
        await expect(saveGoal({ id: g.id, employeeId: emp.id, cycleId: b, title: "Changed", weightage: 100 }).then(unwrap)).rejects.toThrow(/completed/)

        const { id: pid } = unwrap(await saveProgram({ title: "First aid", category: "COMPLIANCE", mode: "CLASSROOM", status: "ACTIVE", seats: 1 }))
        unwrap(await enrol(pid, [emp.id]))
        const first = (await getProgram(pid))!.enrollments[0]
        unwrap(await setEnrollment(first.id, { status: "DROPPED" }))
        unwrap(await enrol(pid, [mgr.id]))
        await expect(setEnrollment(first.id, { status: "ENROLLED" }).then(unwrap)).rejects.toThrow(/No seats left/)
        const second = (await getProgram(pid))!.enrollments.find((x) => x.employee === "Mia")!
        unwrap(await setEnrollment(second.id, { status: "COMPLETED", score: 80 }))
        const doneAt = (await prisma.trainingEnrollment.findUniqueOrThrow({ where: { id: second.id } })).completedAt
        await new Promise((r) => setTimeout(r, 20))
        unwrap(await setEnrollment(second.id, { status: "COMPLETED", score: 85 }))
        expect((await prisma.trainingEnrollment.findUniqueOrThrow({ where: { id: second.id } })).completedAt).toEqual(doneAt)

        const g2 = unwrap(await saveGoal({ employeeId: emp.id, cycleId: b, title: "Later", weightage: 50 }))
        await prisma.employeeGoal.update({ where: { id: g2.id }, data: { status: "CANCELLED" } })
        await expect(updateGoalProgress(g2.id, 10).then(unwrap)).rejects.toThrow(/cancelled/)
    })
})

