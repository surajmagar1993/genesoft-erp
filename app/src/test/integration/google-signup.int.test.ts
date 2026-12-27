import crypto from "node:crypto"
import { afterEach, describe, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"
import { prisma } from "@/lib/prisma"
import { finishSignup, signInWithGoogle } from "@/app/(auth)/actions"
import { GET } from "@/app/auth/google/route"
import { resetRateLimits } from "@/lib/rate-limit"
import { idTokenSignIns, signInAs } from "./fake-supabase"
import { addUser, createTestTenant } from "./helpers"

const request = vi.hoisted(() => {
    process.env.NEXT_PUBLIC_ENABLE_GOOGLE_SIGN_IN = "true"
    process.env.GOOGLE_CLIENT_ID = "test-client"
    process.env.GOOGLE_CLIENT_SECRET = "test-secret"
    return { origin: "https://app.example.test", cookies: new Map<string, string>() }
})
vi.mock("next/headers", () => ({
    headers: async () => new Headers({ origin: request.origin }),
    cookies: async () => ({ get: (n: string) => request.cookies.get(n), set: (n: string, v: string) => void request.cookies.set(n, v) }),
}))

// No request here for the welcome email to run after
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: () => {} }))

async function redirectOf(fn: () => Promise<unknown>): Promise<string> {
    try {
        await fn()
    } catch (err) {
        const digest = String((err as { digest?: string }).digest || "")
        if (digest.startsWith("NEXT_REDIRECT")) return decodeURIComponent((digest.split(";")[2] || "").replace(/\+/g, " "))
        throw err
    }
    throw new Error("expected a redirect")
}

function form(fields: Record<string, string> = {}) {
    const fd = new FormData()
    const defaults = { fullName: "Priya Sharma", company: "Sharma Traders", slug: `g-${crypto.randomUUID().slice(0, 8)}`, country: "AU" }
    for (const [k, v] of Object.entries({ ...defaults, ...fields })) fd.set(k, v)
    return fd
}

async function googleUser(email = `g-${crypto.randomUUID().slice(0, 8)}@example.test`, confirmed = true) {
    const id = crypto.randomUUID()
    await prisma.$executeRaw`insert into auth.users (id, email, email_confirmed_at) values (${id}::uuid, ${email}, now())`
    signInAs({ id, email, email_confirmed_at: confirmed ? new Date().toISOString() : undefined, user_metadata: {} })
    return { id, email }
}

describe("finishing a sign-up that came through Google", () => {
    it("creates the business in its own country and currency with the person as ADMIN, once", async () => {
        const user = await googleUser()
        const fd = form()
        expect(await redirectOf(() => finishSignup(fd))).toMatch(/^\/(settings\/plans|reports)/)
        const tenant = await prisma.tenant.findUniqueOrThrow({ where: { domain: String(fd.get("slug")) }, include: { users: true } })
        expect([tenant.countryCode, tenant.currencyCode, tenant.plan, tenant.isTrial]).toEqual(["AU", "AUD", "FREE", true])
        expect(tenant.users.map((u) => [u.id, u.email, u.role])).toEqual([[user.id, user.email, "ADMIN"]])

        const before = await prisma.tenant.count()
        expect(await redirectOf(() => finishSignup(form()))).toBe("/reports")
        expect(await prisma.tenant.count()).toBe(before)
    })

    it("asks again for a missing country, a taken address or a missing name", async () => {
        const { tenant } = await createTestTenant()
        const slug = `taken-${tenant.id.slice(0, 8)}`
        await prisma.tenant.update({ where: { id: tenant.id }, data: { domain: slug } })
        await googleUser()
        expect(await redirectOf(() => finishSignup(form({ country: "" })))).toMatch(/finish-signup\?error=Choose your business country/)
        expect(await redirectOf(() => finishSignup(form({ slug })))).toMatch(/already taken/)
        expect(await redirectOf(() => finishSignup(form({ fullName: " " })))).toMatch(/Enter your full name/)
    })

    it("refuses an unconfirmed email, a signed-out visitor and an email that already has a business", async () => {
        await googleUser(undefined, false)
        expect(await redirectOf(() => finishSignup(form()))).toBe("/login")
        signInAs(null)
        expect(await redirectOf(() => finishSignup(form()))).toBe("/login")

        const { tenant } = await createTestTenant()
        const member = await addUser(tenant.id, "USER")
        await googleUser(member.email.toUpperCase())
        expect(await redirectOf(() => finishSignup(form()))).toMatch(/already belongs to a business/)
        signInAs({ ...member, email_confirmed_at: new Date().toISOString() })
        expect(await redirectOf(() => finishSignup(form()))).toBe("/reports")
    })
})

describe("going to Google and back", () => {
    afterEach(() => {
        vi.unstubAllGlobals()
        resetRateLimits()
        request.origin = "https://app.example.test"
    })

    const back = (query: string, cookie = request.cookies.get("gs_google")) =>
        GET(new NextRequest(`https://app.example.test/auth/google?${query}`, { headers: cookie ? { cookie: `gs_google=${cookie}` } : {} }))

    it("sends the visitor to Google with our own address, and signs in only the reply that belongs to this browser", async () => {
        await googleUser()
        const google = new URL(await redirectOf(signInWithGoogle))
        const q = google.searchParams
        expect(google.origin).toBe("https://accounts.google.com")
        expect(q.get("redirect_uri")).toBe("https://app.example.test/auth/google")
        const [state, nonce, verifier] = request.cookies.get("gs_google")!.split(".")
        expect(q.get("state")).toBe(state)
        expect(q.get("nonce")).toBe(crypto.createHash("sha256").update(nonce).digest("hex"))
        expect(q.get("code_challenge")).toBe(crypto.createHash("sha256").update(verifier).digest("base64url"))

        const fetched = vi.fn(async (_url: string, _init: { body: URLSearchParams }) => Response.json({ id_token: "id", access_token: "at" }))
        vi.stubGlobal("fetch", fetched)
        // Someone else's reply, no cookie, or the visitor pressed Cancel: nothing is asked of Google
        for (const res of [await back("code=c&state=other"), await back(`code=c&state=${state}`, ""), await back(`error=access_denied&state=${state}`)]) {
            expect(res.headers.get("location")).toContain("/login?error=")
        }
        expect(fetched).not.toHaveBeenCalled()

        const res = await back(`code=c&state=${state}`)
        expect(res.headers.get("location")).toBe("https://app.example.test/finish-signup")
        expect(res.headers.get("set-cookie")).toMatch(/gs_google=;.*Max-Age=0/)
        expect(Object.fromEntries(fetched.mock.calls[0][1].body)).toMatchObject({ code: "c", code_verifier: verifier, redirect_uri: "https://app.example.test/auth/google" })
        expect(idTokenSignIns.at(-1)).toEqual({ provider: "google", token: "id", access_token: "at", nonce })
    })

    it("goes back to sign in when Google or Supabase refuses, and starts from the main address only", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {})
        await redirectOf(signInWithGoogle)
        const state = request.cookies.get("gs_google")!.split(".")[0]
        vi.stubGlobal("fetch", async () => Response.json({ error: "invalid_grant" }, { status: 400 }))
        expect((await back(`code=c&state=${state}`)).headers.get("location")).toContain("/login?error=")
        expect(await prisma.systemLog.count({ where: { message: { contains: "Google refused" } } })).toBe(0) // a stale code isn't an error
        signInAs(null)
        vi.stubGlobal("fetch", async () => Response.json({ id_token: "id", access_token: "at" }))
        expect((await back(`code=c&state=${state}`)).headers.get("location")).toContain("/login?error=")

        // A loop with a made-up cookie stops reaching Google
        const asked = vi.fn(async () => Response.json({ error: "invalid_grant" }, { status: 400 }))
        vi.stubGlobal("fetch", asked)
        for (let i = 0; i < 40; i++) await back("code=x&state=a", "a.b.c")
        expect(asked.mock.calls.length).toBeLessThanOrEqual(20)

        request.origin = "https://other.example.test"
        expect(await redirectOf(signInWithGoogle)).toBe("https://app.example.test/login")
    })
})
