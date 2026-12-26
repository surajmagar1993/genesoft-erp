import { NextRequest } from "next/server"
import { describe, expect, it, vi } from "vitest"

vi.mock("@/lib/supabase/middleware", () => ({ updateSession: vi.fn() }))
vi.mock("@/lib/platform-security", () => ({ clientIp: vi.fn(), getPlatformGate: vi.fn() }))
import { proxy, withoutTrailingBackslash } from "@/proxy"

describe("addresses ending in a stray backslash", () => {
    it("are cleaned; every other address is left alone", () => {
        expect(withoutTrailingBackslash("/contact%5C")).toBe("/contact")
        expect(withoutTrailingBackslash("/erp/pricing%5c%5C/")).toBe("/erp/pricing")
        expect(withoutTrailingBackslash("/%5C")).toBe("/")
        for (const ok of ["/", "/contact", "/a%5Cb"]) expect(withoutTrailingBackslash(ok)).toBeNull()
    })

    it("redirect on the same site, never to another one", async () => {
        for (const path of ["/contact%5C?x=1", "//evil.example%5C"]) {
            const res = await proxy(new NextRequest(`https://genesoftinfotech.com${path}`))
            expect(res.status).toBe(308)
            expect(new URL(res.headers.get("location")!, "https://genesoftinfotech.com").host).toBe("genesoftinfotech.com")
        }
    })
})
