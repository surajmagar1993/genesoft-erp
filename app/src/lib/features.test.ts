import { describe, expect, it } from "vitest"
import { isParkedModule, isParkedRoute, parkedFallback, PARKED_MODULES_ENABLED } from "./features"

describe("switched-off modules", () => {
    it("are off unless the environment turns them on", () => {
        expect(PARKED_MODULES_ENABLED).toBe(false)
    })

    it("cover Manufacturing, with its sub-pages", () => {
        for (const path of ["/manufacturing", "/manufacturing/orders"]) {
            expect(isParkedRoute(path)).toBe(true)
        }
    })

    it("leave the rest of each area alone", () => {
        for (const path of [
            "/crm/contacts", "/crm/forms", "/crm/emails", "/crm/whatsapp", "/purchase/rfq", "/finance/budgets", "/reports/builder", "/finance/bills", "/finance/bank-reconciliation", "/finance/reports", "/forms/abc",
            "/hr", "/hr/employees", "/hr/payroll", "/hr/portal", "/hr/performance", "/hr/recruitment", "/purchase", "/purchase/orders/new",
            "/inventory", "/reports", "/manufacturingx",
        ]) {
            expect(isParkedRoute(path)).toBe(false)
        }
    })

    it("send visitors to the nearest page that is on", () => {
        expect(parkedFallback("/manufacturing")).toBe("/reports")
    })

    it("close the Manufacturing access module", () => {
        expect(isParkedModule("manufacturing")).toBe(true)
        expect(isParkedModule("inventory")).toBe(false)
        expect(isParkedModule("hr")).toBe(false)
    })
})
