import { describe, expect, it } from "vitest"
import { createElement as h, Fragment } from "react"
import { renderToString } from "react-dom/server"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "./select"

const pick = (props: Record<string, unknown>, value?: Parameters<typeof h>[2]) =>
    renderToString(
        h(Select, props,
            h(SelectTrigger, null, h(SelectValue, { placeholder: "Choose a status" }, value)),
            h(SelectContent, null,
                h(SelectItem, { value: "draft" }, "Draft"),
                h(SelectGroup, null, h(Fragment, null, ["sent", "paid"].map((v) => h(SelectItem, { key: v, value: v }, `Label ${v}`))))
            )
        )
    )

describe("Select in server HTML", () => {
    it("shows the chosen item's text before hydration, also inside groups and lists", () => {
        expect(pick({ value: "draft" })).toContain(">Draft<")
        expect(pick({ defaultValue: "paid" })).toContain(">Label paid<")
    })

    it("keeps the placeholder with no value, and a label given by the page wins", () => {
        expect(pick({ value: "" })).toContain("Choose a status")
        expect(pick({ value: "sent" }, "Own label")).toContain(">Own label<")
        expect(pick({ value: "sent" }, "Own label")).not.toContain("Label sent")
    })
})
