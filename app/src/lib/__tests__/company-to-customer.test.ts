import { describe, expect, it } from "vitest"
import { companyToCustomer, type CompanyRow } from "@/lib/company-to-customer"

const row = (over: Partial<CompanyRow>): CompanyRow => ({
    name: " Gulf Co ", industry: null, website: "", phone: "", email: "", address: "", city: "Dammam", state: "", country: "", countryCode: "IN", gstin: "", isActive: true, ...over,
})

describe("company → business customer", () => {
    it("a Saudi business's company saved with the old IN default becomes Saudi, CR number filed as CR", () => {
        const c = companyToCustomer(row({ gstin: "CR6355558447", industry: "logistics" }), { countryCode: "SA", currencyCode: "SAR" })
        expect(c).toMatchObject({ type: "COMPANY", displayName: "Gulf Co", countryCode: "SA", currencyCode: "SAR", crNumber: "6355558447", notes: "Industry: logistics" })
        expect(c).not.toHaveProperty("gstin")
    })

    it("an Indian business keeps IN and the GSTIN", () => {
        const c = companyToCustomer(row({ gstin: "29ABCDE1234F1Z5" }), { countryCode: "IN", currencyCode: "INR" })
        expect(c).toMatchObject({ countryCode: "IN", gstin: "29ABCDE1234F1Z5", currencyCode: "INR" })
    })

    it("a country other than the old default is kept; other numbers go to the generic tax number", () => {
        const c = companyToCustomer(row({ countryCode: "AE", gstin: "100000000000003" }), { countryCode: "SA", currencyCode: "SAR" })
        expect(c).toMatchObject({ countryCode: "AE", taxNumber: "100000000000003" })
        expect(companyToCustomer(row({}), { countryCode: "SA", currencyCode: "SAR" })).not.toHaveProperty("taxNumber")
    })
})
