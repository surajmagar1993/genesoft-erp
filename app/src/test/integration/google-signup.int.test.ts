import crypto from "node:crypto"
import { describe, expect, it, vi } from "vitest"
import { prisma } from "@/lib/prisma"
import { finishSignup } from "@/app/(auth)/actions"
import { signInAs } from "./fake-supabase"
import { addUser, createTestTenant } from "./helpers"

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
