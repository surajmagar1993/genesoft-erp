import { prisma } from "@/lib/prisma"
import { reportCaught } from "@/lib/error-reporting"

/**
 * Failed-login lockout (Admin → Security → "Brute Force Threshold").
 * Each wrong password is a SECURITY_LOGIN_FAILED entry in the admin audit log
 * (so it shows in the Security audit trail). After `maxAttempts` failures for
 * one email within LOGIN_LOCK_MINUTES, that email can't sign in until the
 * window passes; one IP address gets 4× that across all emails. A successful
 * sign-in clears the email's count (SECURITY_LOGIN_RESET).
 *
 * This guards the app's sign-in form. Supabase Auth's own rate limits cover
 * its API directly.
 */
export const LOGIN_LOCK_MINUTES = 15
const SYSTEM_ACTOR = { adminId: "SYSTEM", adminEmail: "sign-in" }

export function normaliseLoginEmail(email: string): string {
    return email.trim().toLowerCase()
}

export async function loginLocked(email: string, ip: string | null, maxAttempts: number, now = new Date()): Promise<boolean> {
    const since = new Date(now.getTime() - LOGIN_LOCK_MINUTES * 60_000)
    const target = normaliseLoginEmail(email)
    try {
        const lastReset = await prisma.adminAuditLog.findFirst({
            where: { action: "SECURITY_LOGIN_RESET", targetId: target, createdAt: { gte: since } },
            orderBy: { createdAt: "desc" },
            select: { createdAt: true },
        })
        const from = lastReset && lastReset.createdAt > since ? lastReset.createdAt : since
        const [byEmail, byIp] = await Promise.all([
            prisma.adminAuditLog.count({
                where: { action: "SECURITY_LOGIN_FAILED", targetId: target, createdAt: { gt: from } },
            }),
            ip
                ? prisma.adminAuditLog.count({
                    where: { action: "SECURITY_LOGIN_FAILED", createdAt: { gte: since }, metadata: { path: ["ip"], equals: ip } },
                })
                : Promise.resolve(0),
        ])
        return byEmail >= maxAttempts || byIp >= maxAttempts * 4
    } catch (err) {
        // Fail open: a database hiccup mustn't stop everyone signing in
        reportCaught(err, "loginLocked")
        return false
    }
}

export async function recordLoginFailure(email: string, ip: string | null): Promise<void> {
    try {
        await prisma.adminAuditLog.create({
            data: { ...SYSTEM_ACTOR, action: "SECURITY_LOGIN_FAILED", targetId: normaliseLoginEmail(email), targetType: "AUTH", metadata: { ip } },
        })
    } catch (err) {
        reportCaught(err, "recordLoginFailure")
    }
}

/** After a good sign-in: forget earlier failures for this email (only writes when there were some). */
export async function clearLoginFailures(email: string, now = new Date()): Promise<void> {
    const target = normaliseLoginEmail(email)
    try {
        const recent = await prisma.adminAuditLog.count({
            where: { action: "SECURITY_LOGIN_FAILED", targetId: target, createdAt: { gte: new Date(now.getTime() - LOGIN_LOCK_MINUTES * 60_000) } },
        })
        if (recent > 0) {
            await prisma.adminAuditLog.create({
                data: { ...SYSTEM_ACTOR, action: "SECURITY_LOGIN_RESET", targetId: target, targetType: "AUTH", metadata: {} },
            })
        }
    } catch (err) {
        reportCaught(err, "clearLoginFailures")
    }
}

/**
 * Forgot password: each reset email asked for is a SECURITY_RESET_REQUEST entry. One email
 * address gets one a minute and RESET_PER_HOUR an hour; one IP gets RESET_PER_IP_HOUR an hour.
 * The refusal says the same whether or not the address has an account.
 */
export const RESET_GAP_SECONDS = 60
export const RESET_PER_HOUR = 5
export const RESET_PER_IP_HOUR = 20

/** Records a reset request unless it comes too soon; returns why it was refused, else null. */
export async function claimPasswordReset(email: string, ip: string | null, now = new Date()): Promise<string | null> {
    const target = normaliseLoginEmail(email)
    const hourAgo = new Date(now.getTime() - 3_600_000)
    try {
        // shortcut: check then write, so two requests in the same instant can both pass; Supabase's own email limit backs this up
        const [recent, byIp] = await Promise.all([
            prisma.adminAuditLog.findMany({
                where: { action: "SECURITY_RESET_REQUEST", targetId: target, createdAt: { gte: hourAgo } },
                orderBy: { createdAt: "desc" },
                select: { createdAt: true },
            }),
            ip
                ? prisma.adminAuditLog.count({ where: { action: "SECURITY_RESET_REQUEST", createdAt: { gte: hourAgo }, metadata: { path: ["ip"], equals: ip } } })
                : Promise.resolve(0),
        ])
        if (recent[0] && now.getTime() - recent[0].createdAt.getTime() < RESET_GAP_SECONDS * 1000) {
            return "A reset link was just sent to this address. Wait a minute before asking for another."
        }
        if (recent.length >= RESET_PER_HOUR || byIp >= RESET_PER_IP_HOUR) {
            return "Too many reset requests. Try again in an hour."
        }
        await prisma.adminAuditLog.create({
            data: { adminId: "SYSTEM", adminEmail: "password-reset", action: "SECURITY_RESET_REQUEST", targetId: target, targetType: "AUTH", metadata: { ip } },
        })
        return null
    } catch (err) {
        // Fail open: a database hiccup mustn't stop people resetting their password
        reportCaught(err, "claimPasswordReset")
        return null
    }
}
