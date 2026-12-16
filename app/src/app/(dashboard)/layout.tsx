import { getMyAccess } from "@/lib/get-tenant-id"
import { getTenantSettings } from "@/app/actions/settings/tenant"
import { getAnnouncement } from "@/app/actions/announcement"
import { getCurrentUser } from "@/lib/current-user"
import { prisma } from "@/lib/prisma"
import { isOwnStorageUrl } from "@/lib/storage"
import { resolveTaxRegime } from "@/lib/tax-jurisdiction"
import { DashboardShell } from "./dashboard-shell"
import { planBanner } from "@/lib/plan-alerts"
import { RENEWAL_GRACE_DAYS } from "@/lib/plan-change"
import type { PlanBannerData } from "@/components/plan-banner"

export const dynamic = "force-dynamic"

/**
 * Loads who the user is and what they may open once, on the server, so the
 * menu is complete on first paint (no "Loading…" menu) and the business's own
 * country is known before anything is drawn.
 */
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
    const [{ role, access, planModules }, settings, announcement, authUser] = await Promise.all([
        getMyAccess(),
        getTenantSettings(),
        getAnnouncement(),
        getCurrentUser(),
    ])
    const profile = authUser
        ? await prisma.user.findUnique({ where: { id: authUser.id }, select: { fullName: true, email: true } })
        : null

    // Same rule as getTenantTaxContext, so the first paint matches what the screens load later
    const regime = resolveTaxRegime(settings?.country_code, settings?.settings as { tax?: never } | undefined, settings?.currency_code)

    // Trial or renewal reminder for the people who can choose the plan
    let banner: PlanBannerData | null = null
    if (settings && (role === "ADMIN" || role === "SUPER_ADMIN")) {
        const sub = (settings.settings?.subscription || {}) as { renewalDate?: string | null; compedByPlatform?: boolean }
        const b = planBanner(
            { plan: settings.plan || "FREE", isTrial: !!settings.is_trial, trialEndsAt: settings.trial_ends_at ?? null, renewalDate: sub.renewalDate, compedByPlatform: sub.compedByPlatform },
            RENEWAL_GRACE_DAYS,
        )
        banner = b?.kind === "renew" ? { kind: "renew", by: b.by.toISOString() } : b
    }

    return (
        <DashboardShell
            initial={{
                role,
                access,
                planModules,
                countryCode: settings?.country_code || "",
                currency: settings?.currency_code || regime.currencyCode,
                locale: regime.locale,
                multiJurisdiction: !!settings?.settings?.enable_multijurisdiction,
                tenantName: settings?.name || "",
                // Only a logo uploaded to our own storage (never a typed URL)
                tenantLogoUrl: settings?.logo_url && isOwnStorageUrl(settings.logo_url, "tenant-logos") ? settings.logo_url : "",
                announcement,
                planBanner: banner,
                userName: profile?.fullName || "",
                userEmail: profile?.email || authUser?.email || "",
            }}
        >
            {children}
        </DashboardShell>
    )
}
