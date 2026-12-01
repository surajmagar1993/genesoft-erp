import { describe, expect, it } from "vitest"
import { addDays, canTick, cleanChecklistItems } from "@/lib/checklists"

describe("checklists", () => {
    it("checks the task list", () => {
        expect(cleanChecklistItems([{ title: " Laptop ", owner: "MANAGER", dueDays: "2" }])).toEqual([{ title: "Laptop", owner: "MANAGER", dueDays: 2 }])
        expect(() => cleanChecklistItems([])).toThrow(/at least one/)
        expect(() => cleanChecklistItems([{ title: "x", owner: "BOSS", dueDays: 0 }])).toThrow(/who does/)
        expect(() => cleanChecklistItems([{ title: "x", owner: "HR", dueDays: -1 }])).toThrow(/between 0 and 365/)
        expect(() => cleanChecklistItems([{ title: "", owner: "HR", dueDays: 0 }])).toThrow(/name/)
    })
    it("counts due days on calendar days", () => {
        expect(addDays("2026-12-30", 3)).toBe("2027-01-02")
    })
    it("lets each owner tick only their tasks; HR any", () => {
        const person = { id: "e1", managerId: "m1" }
        expect(canTick("HR", { hr: false, ownEmployeeId: "e1" }, person)).toBe(false)
        expect(canTick("EMPLOYEE", { hr: false, ownEmployeeId: "e1" }, person)).toBe(true)
        expect(canTick("EMPLOYEE", { hr: false, ownEmployeeId: "m1" }, person)).toBe(false)
        expect(canTick("MANAGER", { hr: false, ownEmployeeId: "m1" }, person)).toBe(true)
        expect(canTick("MANAGER", { hr: false, ownEmployeeId: null }, { id: "e1", managerId: null })).toBe(false)
        expect(canTick("MANAGER", { hr: true, ownEmployeeId: null }, person)).toBe(true)
    })
})
