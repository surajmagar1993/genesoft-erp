import { getTenantSettings } from "@/app/actions/settings/tenant"
import { getBillingPricing } from "@/app/actions/saas/subscription"
import { getTenantRole } from "@/lib/get-tenant-id"
import { getPlanConfig, PLAN_ORDER } from "@/lib/plan-config"
import BillingTab from "../billing-tab"

export const metadata = { title: "Choose your plan | Genesoft ERP" }
export const dynamic = "force-dynamic"

export default async function ChoosePlanPage() {
    const [settings, pricing, planConfig, role] = await Promise.all([
        getTenantSettings(),
        getBillingPricing().catch(() => undefined),
        getPlanConfig(),
        getTenantRole(),
    ])
    const planFeatures = Object.fromEntries(PLAN_ORDER.map((t) => [t, planConfig[t].features]))
    const isAdmin = role === "ADMIN" || role === "SUPER_ADMIN"

    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-xl font-semibold tracking-tight">Choose your plan</h1>
                <p className="text-muted-foreground mt-1">
                    Pick what fits your business. Prices are in your business&apos;s currency, and you can change plans later.
                </p>
            </div>
            <BillingTab settings={settings} pricing={pricing} planFeatures={planFeatures} mode="choose" canBuy={isAdmin} />
        </div>
    )
}
