import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { SIGNUP_COUNTRIES, getTaxJurisdiction } from "@/lib/tax-jurisdiction"
import { cleanWorkspaceSlug } from "@/lib/workspace-slug"

export type NewBusiness = { company: string; slug: string; countryCode: string; currencyCode: string; intendedPlan: string | null }

/** The business part of the sign-up forms, checked. `error` is written for the person signing up. */
export function readNewBusiness(formData: FormData): NewBusiness | { error: string } {
    const company = String(formData.get("company") || "").trim()
    // Cleaned again on the server: never trust the browser's version
    const slug = cleanWorkspaceSlug(String(formData.get("slug") || "")).toLowerCase()
    const requestedPlan = String(formData.get("plan") || "").toUpperCase()

    // Business country decides currency, number format and document tax
    // Nothing is preselected on the form: a missing country is an error, never India by default
    const countryChoice = String(formData.get("country") || "").toUpperCase()
    let countryCode = countryChoice
    let currencyCode = ""
    if (countryChoice === "OTHER") {
        countryCode = String(formData.get("otherCountry") || "").trim().toUpperCase()
        currencyCode = String(formData.get("otherCurrency") || "").trim().toUpperCase()
        if (!/^[A-Z]{2}$/.test(countryCode) || !/^[A-Z]{3}$/.test(currencyCode)) return { error: "Choose your country from the list" }
    } else if (!(SIGNUP_COUNTRIES as readonly string[]).includes(countryChoice)) {
        return { error: "Choose your business country" }
    } else {
        currencyCode = getTaxJurisdiction(countryChoice).currencyCode
    }
    if (!company) return { error: "Enter your company name" }
    if (slug.length < 3) return { error: "Choose a workspace URL of at least 3 letters or numbers" }
    return { company, slug, countryCode, currencyCode, intendedPlan: ["BASIC", "PRO", "ENTERPRISE"].includes(requestedPlan) ? requestedPlan : null }
}

/** Creates the business on a 15-day trial with its owner as ADMIN, in one transaction. */
export async function createWorkspace(owner: { id: string; email: string; fullName: string }, b: NewBusiness) {
    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        const tenant = await tx.tenant.create({
            data: {
                name: b.company,
                domain: b.slug,
                plan: "FREE",
                countryCode: b.countryCode,
                currencyCode: b.currencyCode,
                billingRegion: b.countryCode,
                fiscalYearStart: getTaxJurisdiction(b.countryCode).fiscalYearStartMonth ?? 1,
                isTrial: true,
                trialEndsAt: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000), // 15 days trial
                // Remember the plan picked on the pricing page so Billing can offer it
                ...(b.intendedPlan ? { settings: { subscription: { intendedPlan: b.intendedPlan } } } : {}),
            },
        })
        await tx.user.create({ data: { id: owner.id, tenantId: tenant.id, fullName: owner.fullName, email: owner.email, role: "ADMIN" } })
    })
}
