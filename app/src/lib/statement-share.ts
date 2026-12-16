import { createHmac, timingSafeEqual } from "crypto"

/**
 * Signed customer-statement links: "<tenantId>.<contactId>.<from>.<to>.<expiresAtMs>.<hmac>", from/to as
 * yyyymmdd or "-" for an open end. Anyone with the link can download that statement until it expires
 * (STATEMENT_LINK_DAYS), like a customer portal link. Key: ENCRYPTION_KEY, domain-separated.
 */
export const STATEMENT_LINK_DAYS = 30

function signingKey(): string | null {
    const secret = process.env.ENCRYPTION_KEY
    return secret ? `genesoft-statement-link-v1:${secret}` : null
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/

const sign = (payload: string, key: string) => createHmac("sha256", key).update(`statement:${payload}`).digest("base64url")
const pack = (day: string) => (day ? day.replace(/-/g, "") : "-")
const unpack = (v: string) => (v === "-" ? "" : /^\d{8}$/.test(v) ? `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6)}` : null)

export function createStatementToken(tenantId: string, contactId: string, from: string, to: string, expiresAt: Date): string {
    const key = signingKey()
    if (!key) throw new Error("Share links need ENCRYPTION_KEY to be set")
    if (!UUID_RE.test(tenantId) || !UUID_RE.test(contactId)) throw new Error("Customer not found")
    if ((from && !DAY_RE.test(from)) || (to && !DAY_RE.test(to))) throw new Error("Choose valid dates")
    const payload = `${tenantId.toLowerCase()}.${contactId.toLowerCase()}.${pack(from)}.${pack(to)}.${expiresAt.getTime()}`
    return `${payload}.${sign(payload, key)}`
}

/** What a valid, unexpired token shares, else null */
export function verifyStatementToken(token: string | null | undefined, now = Date.now()): { tenantId: string; contactId: string; from: string; to: string; expiresAt: Date } | null {
    const key = signingKey()
    if (!key || !token || token.length > 300) return null
    const parts = token.split(".")
    if (parts.length !== 6) return null
    const [tenantId, contactId, f, t, exp, sig] = parts
    if (!UUID_RE.test(tenantId) || !UUID_RE.test(contactId) || !/^\d{10,16}$/.test(exp)) return null
    const from = unpack(f), to = unpack(t)
    if (from === null || to === null) return null
    const expected = Buffer.from(sign(`${tenantId}.${contactId}.${f}.${t}.${exp}`, key))
    const given = Buffer.from(sig)
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null
    if (Number(exp) < now) return null
    return { tenantId, contactId, from, to, expiresAt: new Date(Number(exp)) }
}
