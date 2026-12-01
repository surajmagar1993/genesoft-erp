import { getTenantId } from "@/lib/get-tenant-id"
import { getEffectivePlan, planAllows, type PlanFeature } from "@/lib/plan-limits"
import { getPlanConfig } from "@/lib/plan-config"

/** Whether the signed-in member's plan includes a feature (and, for HR parts, HR itself), for showing parts of a page */
export async function planIncludes(feature: PlanFeature): Promise<boolean> {
    const tenantId = await getTenantId()
    const [plan, config] = await Promise.all([getEffectivePlan(tenantId), getPlanConfig()])
    return planAllows(config, plan.tier, feature) && (feature !== "lifecycle" || planAllows(config, plan.tier, "hr"))
}
