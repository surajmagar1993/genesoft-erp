import { describe, expect, it } from "vitest"
import { parseSerialList } from "./serial-list"

describe("parseSerialList", () => {
    it("reads lines, commas, tabs and a CSV header, and reports repeats", () => {
        expect(parseSerialList("Serial number\r\nSN1, SN2\n\n\"SN3\"\tSN4;sn1\n")).toEqual({ serials: ["SN1", "SN2", "SN3", "SN4"], repeated: ["sn1"] })
        expect(parseSerialList("  ")).toEqual({ serials: [], repeated: [] })
    })
})
