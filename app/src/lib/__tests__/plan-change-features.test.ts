import { describe, expect, it } from "vitest"
import { calculateSubscriptionProration, PLAN_TIERS } from "@/lib/saas-subscription-engine"

const quote = (currentPlan: "FREE" | "BASIC" | "PRO" | "ENTERPRISE", targetPlan: typeof currentPlan) =>
    calculateSubscriptionProration({ currentPlan, targetPlan, targetBillingCycle: "MONTHLY", currencyCode: "INR" })

describe("plan change feature lists", () => {
    it("a downgrade lists only what is lost, never the 'Everything in' line", () => {
        const q = quote("ENTERPRISE", "PRO")
        expect(q.unlockedFeatures).toEqual([])
        expect(q.reducedFeatures).toEqual(PLAN_TIERS.ENTERPRISE.features.filter((f) => !f.startsWith("Everything in")))
    })

    it("an upgrade across two plans lists both plans' extras", () => {
        const q = quote("BASIC", "ENTERPRISE")
        expect(q.reducedFeatures).toEqual([])
        expect(q.unlockedFeatures).toContain(PLAN_TIERS.PRO.features[1])
        expect(q.unlockedFeatures).toContain(PLAN_TIERS.ENTERPRISE.features[1])
        expect(q.unlockedFeatures.some((f) => f.startsWith("Everything in"))).toBe(false)
    })
})
