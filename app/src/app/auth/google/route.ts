import { after, NextResponse, type NextRequest } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { prisma } from "@/lib/prisma"
import { IDLE_COOKIE, IDLE_COOKIE_OPTIONS, makeIdleCookie } from "@/lib/idle-session"
import { planPromptPath } from "@/lib/trial-reminders"
import { sendWelcomeEmailOnce } from "@/lib/welcome-email"
import { GOOGLE_COOKIE, GOOGLE_COOKIE_OPTIONS, googleTokens, readGoogleReply } from "@/lib/google-oauth"
import { hitRateLimit } from "@/lib/rate-limit"
import { clientIp } from "@/lib/platform-security"
import { reportCaught } from "@/lib/error-reporting"

export const dynamic = "force-dynamic"

/**
 * Back from Google. An address that already has an account signs in to it (Supabase links the two by
 * verified email); a new one goes on to name its business. Two-factor is asked for by the proxy.
 */
export async function GET(request: NextRequest) {
    const { searchParams, origin } = request.nextUrl
    const to = (path: string) => {
        const res = NextResponse.redirect(new URL(path, origin))
        res.cookies.set(GOOGLE_COOKIE, "", { ...GOOGLE_COOKIE_OPTIONS, maxAge: 0 }) // one use only
        return res
    }
    const failed = () => to(`/login?error=${encodeURIComponent("Google sign-in didn't finish. Please try again.")}`)
    const code = searchParams.get("code")
    const reply = readGoogleReply(request.cookies.get(GOOGLE_COOKIE)?.value, searchParams.get("state"))
    if (!code || !reply) return failed()
    // Open to anyone (the cookie can be made up), and each call asks Google
    if (hitRateLimit(`google:${clientIp(request.headers) ?? "unknown"}`, 20).limited) return failed()

    let user
    try {
        const tokens = await googleTokens(code, reply.verifier)
        if (!tokens) return failed()
        const supabase = await createClient()
        const { data, error } = await supabase.auth.signInWithIdToken({ provider: "google", token: tokens.idToken, access_token: tokens.accessToken, nonce: reply.nonce })
        if (error) throw error
        user = data.user
    } catch (err) {
        await reportCaught(err, "auth/google")
        return failed()
    }

    const profile = await prisma.user.findUnique({ where: { id: user.id }, select: { role: true } })
    if (profile) after(() => sendWelcomeEmailOnce(user.id))
    const home = !profile ? "/finish-signup" : profile.role === "SUPER_ADMIN" ? "/admin/dashboard" : (await planPromptPath(user.id)) ?? "/reports"
    const res = to(home)
    // Start the inactivity clock, as the password sign-in does (an old cookie would sign them straight out)
    const idle = makeIdleCookie(user.id)
    if (idle) res.cookies.set(IDLE_COOKIE, idle, IDLE_COOKIE_OPTIONS)
    return res
}
