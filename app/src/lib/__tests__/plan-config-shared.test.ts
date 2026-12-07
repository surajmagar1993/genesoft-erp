import { describe, expect, it } from "vitest"
import { defaultPlanConfig, normalizePlanConfig, PLAN_MODULES } from "../plan-config-shared"

describe("plan parts", () => {
    it("HR parts are listed after HR and on every plan by default; rentals come with Pro and Enterprise", () => {
        const keys = PLAN_MODULES.map((m) => m.key)
        expect(keys.slice(keys.indexOf("hr"), keys.indexOf("hr") + 5)).toEqual(["hr", "leave", "shifts", "performance", "recruitment"])
        const d = defaultPlanConfig()
        for (const k of ["leave", "shifts", "performance", "recruitment"]) expect(d.FREE.modules[k]).toBe(true)
        expect([d.FREE, d.BASIC, d.PRO, d.ENTERPRISE].map((p) => p.modules.rentals)).toEqual([false, false, true, true])
        expect(d.ENTERPRISE.modules.manufacturing).toBe(true)
        expect(d.PRO.modules.manufacturing).toBe(false)
    })
    it("a saved switch is kept, so admins can move a part between plans later", () => {
        expect(normalizePlanConfig({ BASIC: { modules: { shifts: false } } }).BASIC.modules.shifts).toBe(false)
    })
})
