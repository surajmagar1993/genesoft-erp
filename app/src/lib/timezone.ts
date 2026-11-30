import { prisma } from "@/lib/prisma"

/** Usual time zone per business country (settings.timezone overrides it). */
const COUNTRY_TZ: Record<string, string> = {
    IN: "Asia/Kolkata",
    AE: "Asia/Dubai",
    SA: "Asia/Riyadh",
    GB: "Europe/London",
    US: "America/New_York",
    AU: "Australia/Sydney",
}

export async function tenantTimeZone(tenantId: string): Promise<string> {
    const t = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { countryCode: true, settings: true } })
    const custom = (t?.settings as { timezone?: unknown } | null)?.timezone
    if (typeof custom === "string" && custom) {
        try {
            new Intl.DateTimeFormat("en-US", { timeZone: custom })
            return custom
        } catch {
            // ignore an invalid saved zone
        }
    }
    return COUNTRY_TZ[t?.countryCode || ""] || "UTC"
}

export { zonedDateTime } from "@/lib/zoned-time"
