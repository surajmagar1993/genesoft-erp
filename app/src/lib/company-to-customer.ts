/**
 * Companies (the old separate CRM list, which invoices can't use) become business customers
 * in `contacts`. Used once by scripts/merge-companies-into-customers.mts.
 */

export interface CompanyRow {
    name: string
    industry: string | null
    website: string | null
    phone: string | null
    email: string | null
    address: string | null
    city: string | null
    state: string | null
    country: string | null
    countryCode: string | null
    gstin: string | null
    isActive: boolean | null
}

export interface BusinessDefaults {
    countryCode: string | null
    currencyCode: string
}

const clean = (v: string | null | undefined) => (v ?? "").trim()

/** The contact to create for a company. "IN" was the companies table's default, so it only counts for an Indian business. */
export function companyToCustomer(co: CompanyRow, business: BusinessDefaults) {
    const saved = clean(co.countryCode).toUpperCase()
    const countryCode = saved && (saved !== "IN" || business.countryCode === "IN") ? saved : business.countryCode || saved || null
    const taxId = clean(co.gstin)
    // The one "gstin" column held whatever registration number people typed: file it where it belongs
    const ids =
        !taxId ? {}
        : countryCode === "IN" ? { gstin: taxId }
        : /^CR/i.test(taxId) ? { crNumber: taxId.replace(/^CR\s*/i, "") }
        : { taxNumber: taxId }
    const industry = clean(co.industry)
    return {
        type: "COMPANY" as const,
        displayName: clean(co.name),
        companyName: clean(co.name),
        email: clean(co.email) || null,
        phone: clean(co.phone) || null,
        website: clean(co.website) || null,
        billingAddress: {
            street: clean(co.address),
            city: clean(co.city),
            state: clean(co.state),
            zip: "",
            country: clean(co.country),
        },
        countryCode,
        currencyCode: business.currencyCode,
        notes: industry ? `Industry: ${industry}` : null,
        isActive: co.isActive ?? true,
        ...ids,
    }
}
