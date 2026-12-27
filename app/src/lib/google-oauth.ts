import { createHash, randomBytes, timingSafeEqual } from "crypto"
import { appUrl } from "@/lib/app-url"

/**
 * "Continue with Google" on our own address, so Google's screen names genesoftinfotech.com and not
 * the Supabase project. Google returns a code to /auth/google; we swap it for Google's signed ID
 * token, and Supabase checks that token (signature, our client id, nonce) and signs the person in.
 */
export const GOOGLE_COOKIE = "gs_google"
export const GOOGLE_COOKIE_OPTIONS = {
    httpOnly: true,
    sameSite: "lax" as const, // sent when Google brings the visitor back
    secure: process.env.NODE_ENV === "production",
    path: "/auth/google",
    maxAge: 60 * 10,
}

const sha256 = (value: string) => createHash("sha256").update(value)
const redirectUri = () => `${appUrl()}/auth/google`

/** Google's sign-in address and the cookie that proves the reply belongs to this browser; null when the keys aren't set. */
export function startGoogleSignIn(): { url: string; cookie: string } | null {
    const clientId = process.env.GOOGLE_CLIENT_ID
    if (!clientId || !process.env.GOOGLE_CLIENT_SECRET) return null
    const [state, nonce, verifier] = [0, 1, 2].map(() => randomBytes(32).toString("base64url"))
    const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri(),
        response_type: "code",
        scope: "openid email profile",
        prompt: "select_account",
        state,
        nonce: sha256(nonce).digest("hex"), // Supabase hashes the raw nonce and compares
        code_challenge: sha256(verifier).digest("base64url"),
        code_challenge_method: "S256",
    })
    return { url: `https://accounts.google.com/o/oauth2/v2/auth?${params}`, cookie: `${state}.${nonce}.${verifier}` }
}

/** The nonce and verifier in the cookie, if Google's reply carries the same state. */
export function readGoogleReply(cookie: string | undefined, state: string | null): { nonce: string; verifier: string } | null {
    const [expected, nonce, verifier] = (cookie ?? "").split(".")
    if (!expected || !nonce || !verifier || !state) return null
    const a = Buffer.from(expected)
    const b = Buffer.from(state)
    return a.length === b.length && timingSafeEqual(a, b) ? { nonce, verifier } : null
}

/** Swaps Google's one-time code for its tokens; null for a used, expired or made-up code. Throws on any other refusal. */
export async function googleTokens(code: string, verifier: string): Promise<{ idToken: string; accessToken: string } | null> {
    const res = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        body: new URLSearchParams({
            code,
            client_id: process.env.GOOGLE_CLIENT_ID ?? "",
            client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
            redirect_uri: redirectUri(),
            grant_type: "authorization_code",
            code_verifier: verifier,
        }),
        signal: AbortSignal.timeout(10_000),
    })
    const body = (await res.json().catch(() => ({}))) as { id_token?: string; access_token?: string; error?: string }
    if (body.error === "invalid_grant") return null
    if (!res.ok || !body.id_token || !body.access_token) throw new Error(`Google refused the sign-in code: ${res.status} ${body.error ?? ""}`)
    return { idToken: body.id_token, accessToken: body.access_token }
}
