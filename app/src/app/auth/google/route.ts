import { after, NextResponse, type NextRequest } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { prisma } from "@/lib/prisma"
import { IDLE_COOKIE, IDLE_COOKIE_OPTIONS, makeIdleCookie } from "@/lib/idle-session"
import { planPromptPath } from "@/lib/trial-reminders"
import { sendWelcomeEmailOnce } from "@/lib/welcome-email"

export const dynamic = "force-dynamic"

/**
 * Back from Google. An address that already has an account signs in to it (Supabase links the two by
 * verified email); a new one goes on to name its business. Two-factor is asked for by the proxy.
 */
export async function GET(request: NextRequest) {
    const { searchParams, origin } = request.nextUrl
    const to = (path: string) => NextResponse.redirect(new URL(path, origin))
    const code = searchParams.get("code")
    const supabase = await createClient()
    const { data, error } = code ? await supabase.auth.exchangeCodeForSession(code) : { data: null, error: true }
    const user = data?.user
    if (error || !user) return to(`/login?error=${encodeURIComponent("Google sign-in didn't finish. Please try again.")}`)

    const profile = await prisma.user.findUnique({ where: { id: user.id }, select: { role: true } })
    if (profile) after(() => sendWelcomeEmailOnce(user.id))
    const home = !profile ? "/finish-signup" : profile.role === "SUPER_ADMIN" ? "/admin/dashboard" : (await planPromptPath(user.id)) ?? "/reports"
    const res = to(home)
    // Start the inactivity clock, as the password sign-in does (an old cookie would sign them straight out)
    const idle = makeIdleCookie(user.id)
    if (idle) res.cookies.set(IDLE_COOKIE, idle, IDLE_COOKIE_OPTIONS)
    return res
}
