'use server'

import { planPromptPath } from '@/lib/trial-reminders'
import { revalidatePath } from 'next/cache'
import { appUrl } from "@/lib/app-url"
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

import { after } from 'next/server'
import { prisma } from '@/lib/prisma'
import { sendWelcomeEmailOnce } from '@/lib/welcome-email'
import { clientIp, getPlatformGate } from '@/lib/platform-security'
import { createWorkspace, readNewBusiness } from '@/lib/new-workspace'
import { GOOGLE_SIGN_IN } from '@/lib/features'
import { GOOGLE_COOKIE, GOOGLE_COOKIE_OPTIONS, startGoogleSignIn } from '@/lib/google-oauth'
import { cookies, headers } from 'next/headers'
import { LOGIN_LOCK_MINUTES, claimPasswordReset, clearLoginFailures, loginLocked, recordLoginFailure } from '@/lib/login-lockout'
import { IDLE_COOKIE, IDLE_COOKIE_OPTIONS, makeIdleCookie } from '@/lib/idle-session'
import { TURNSTILE_FAILED, turnstileEnabled, verifyTurnstile } from '@/lib/turnstile'
import { reportCaught } from '@/lib/error-reporting'

const ALREADY_REGISTERED = 'This email already has an account. Sign in, or use "Forgot password?". If you never confirmed it, check your inbox for the confirmation email.'

export async function login(formData: FormData) {
  const supabase = await createClient()

  const email = String(formData.get('email') || '').trim()
  const password = String(formData.get('password') || '')

  if (!email || !password) {
    redirect('/login?error=Email+and+password+are+required')
  }

  // Failed-login lockout (Admin → Security)
  const ip = clientIp(await headers())
  const { policy } = await getPlatformGate()
  if (await loginLocked(email, ip, policy.authLockoutAttempts)) {
    redirect(`/login?error=${encodeURIComponent(`Too many failed sign-in attempts. Try again in ${LOGIN_LOCK_MINUTES} minutes or reset your password.`)}`)
  }

  const { data: { user }, error } = await supabase.auth.signInWithPassword({ email, password })

  if (error) {
    if (error.code === 'invalid_credentials') await recordLoginFailure(email, ip)
    redirect(`/login?error=${encodeURIComponent(error.message)}`)
  }

  if (user) {
    await clearLoginFailures(email)

    // Start the inactivity clock (Admin → Security → session timeout)
    const idle = makeIdleCookie(user.id)
    if (idle) (await cookies()).set(IDLE_COOKIE, idle, IDLE_COOKIE_OPTIONS)

    // New business owner who hasn't had the welcome email yet (e.g. confirmed on another device)
    after(() => sendWelcomeEmailOnce(user.id))

    // Get user role to determine redirect destination
    const profile = await prisma.user.findUnique({
      where: { id: user.id },
      select: { role: true }
    })

    revalidatePath('/', 'layout')
    const home = profile?.role === 'SUPER_ADMIN' ? '/admin/dashboard' : (await planPromptPath(user.id)) ?? '/reports'

    // Accounts with an authenticator app enter its code next
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
    if (aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
      redirect(`/two-factor?next=${encodeURIComponent(home)}`)
    }
    redirect(home)
  }

  revalidatePath('/', 'layout')
  redirect('/reports')
}

export async function register(formData: FormData) {
  const supabase = await createClient()

  const fullName = formData.get('fullName') as string
  const email = formData.get('email') as string
  const password = formData.get('password') as string
  const business = readNewBusiness(formData)
  if ('error' in business) redirect(`/register?error=${encodeURIComponent(business.error)}`)
  const marketingOptIn = formData.get('marketingOptIn') === 'yes'

  if (!(await getPlatformGate()).allowSignups) {
    redirect('/register?error=New+signups+are+currently+closed')
  }

  if (turnstileEnabled() && !(await verifyTurnstile(String(formData.get('cf-turnstile-response') || ''), clientIp(await headers()), 'signup'))) {
    redirect(`/register?error=${encodeURIComponent(TURNSTILE_FAILED)}`)
  }

  // 1. Check if slug (domain) is already taken
  const existingTenant = await prisma.tenant.findUnique({
    where: { domain: business.slug }
  })

  if (existingTenant) {
    redirect('/register?error=Workspace+URL+is+already+taken')
  }

  // An email that already has an account (confirmed or not) signs in instead of creating a second business
  if (await prisma.user.findFirst({ where: { email: { equals: email.trim(), mode: 'insensitive' } }, select: { id: true } })) {
    redirect(`/login?message=${encodeURIComponent(ALREADY_REGISTERED)}`)
  }

  // 2. Sign up user in Supabase
  const { data: authData, error: authError } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${appUrl()}/auth/confirm?next=/reports`,
      data: {
        full_name: fullName,
        company_name: business.company,
        // Marketing email consent: unticked by default, recorded with a timestamp
        marketing_opt_in: marketingOptIn,
        marketing_consent_at: new Date().toISOString(),
        marketing_consent_source: 'signup',
      },
    },
  })

  if (authError) {
    redirect(`/register?error=${encodeURIComponent(authError.message)}`)
  }

  if (!authData.user) {
    redirect('/register?error=Failed+to+create+authentication+account')
  }

  // Supabase answers an address it already knows (e.g. someone who used Google and never finished) with a
  // made-up user that has no identities: creating a business for that id would lock its owner out
  if (authData.user.identities?.length === 0) {
    redirect(`/login?message=${encodeURIComponent(ALREADY_REGISTERED)}`)
  }

  try {
    // 3. Create Tenant and Profile in Prisma
    await createWorkspace({ id: authData.user.id, email, fullName }, business)
  } catch (dbError) {
    // The same email signing up again before confirming gets its existing user back from Supabase
    if ((dbError as { code?: string })?.code === 'P2002') {
      redirect(`/login?message=${encodeURIComponent(ALREADY_REGISTERED)}`)
    }
    // Nothing was saved (one transaction); the unconfirmed Supabase user can sign up again
    await reportCaught(dbError, 'register: creating the business', { slug: business.slug, country: business.countryCode })
    redirect('/register?error=We+couldn%27t+set+up+your+workspace.+Please+try+again+or+contact+support.')
  }

  // Email confirmation off: the account is already active, so welcome them now
  if (authData.session) after(() => sendWelcomeEmailOnce(authData.user!.id))

  redirect('/login?message=Account+created+successfully.+Please+sign+in.')
}

/** Continue with Google: off to Google, back at /auth/google. Signs in, or starts a sign-up for a new address. */
export async function signInWithGoogle() {
  if (!GOOGLE_SIGN_IN) redirect('/login')
  // Google only returns to our main address, and the cookies must be set there: start from it
  const origin = (await headers()).get('origin')
  if (origin && origin !== appUrl()) redirect(`${appUrl()}/login`)
  const start = startGoogleSignIn()
  if (!start) {
    await reportCaught(new Error('GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET is missing'), 'signInWithGoogle')
    redirect(`/login?error=${encodeURIComponent("Google sign-in isn't available right now. Please use your email and password.")}`)
  }
  ;(await cookies()).set(GOOGLE_COOKIE, start.cookie, GOOGLE_COOKIE_OPTIONS)
  redirect(start.url)
}

/** Second step for a new person who came through Google: their business. */
export async function finishSignup(formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user?.email || !user.email_confirmed_at) redirect('/login')

  const back = (error: string) => redirect(`/finish-signup?error=${encodeURIComponent(error)}`)
  if (await prisma.user.findUnique({ where: { id: user.id }, select: { id: true } })) redirect('/reports')
  if (!(await getPlatformGate()).allowSignups) return back('New signups are currently closed')

  const business = readNewBusiness(formData)
  if ('error' in business) return back(business.error)
  const fullName = String(formData.get('fullName') || '').trim()
  if (!fullName) return back('Enter your full name')

  if (await prisma.tenant.findUnique({ where: { domain: business.slug }, select: { id: true } })) return back('Workspace URL is already taken')
  if (await prisma.user.findFirst({ where: { email: { equals: user.email, mode: 'insensitive' } }, select: { id: true } })) {
    return back('This email already belongs to a business. Please contact support.')
  }

  try {
    await createWorkspace({ id: user.id, email: user.email, fullName }, business)
  } catch (dbError) {
    if ((dbError as { code?: string })?.code !== 'P2002') await reportCaught(dbError, 'finishSignup: creating the business', { slug: business.slug, country: business.countryCode })
    return back("We couldn't set up your workspace. Please try again or contact support.")
  }

  const { error } = await supabase.auth.updateUser({
    data: {
      full_name: fullName,
      company_name: business.company,
      marketing_opt_in: formData.get('marketingOptIn') === 'yes',
      marketing_consent_at: new Date().toISOString(),
      marketing_consent_source: 'signup',
    },
  })
  if (error) await reportCaught(error, 'finishSignup: saving the email choice')

  after(() => sendWelcomeEmailOnce(user.id))
  redirect((await planPromptPath(user.id)) ?? '/reports')
}

export async function forgotPassword(formData: FormData) {
  const supabase = await createClient()

  const email = formData.get('email') as string

  if (!email) {
    redirect('/forgot-password?error=Email+is+required')
  }

  const refusal = await claimPasswordReset(email, clientIp(await headers()))
  if (refusal) redirect(`/forgot-password?error=${encodeURIComponent(refusal)}`)

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    // The email links to /auth/confirm, which signs the user in and opens /reset-password
    redirectTo: `${appUrl()}/auth/confirm?next=/reset-password`,
  })

  if (error) {
    redirect(`/forgot-password?error=${encodeURIComponent(error.message)}`)
  }

  redirect('/forgot-password?message=Password+reset+link+sent+to+your+email')
}

/**
 * Sets a new password for the user signed in by a password reset link.
 */
export async function updatePassword(formData: FormData) {
  const password = String(formData.get('password') || '')
  const confirmPassword = String(formData.get('confirmPassword') || '')

  if (password.length < 8) {
    redirect('/reset-password?error=Password+must+be+at+least+8+characters')
  }
  if (password !== confirmPassword) {
    redirect('/reset-password?error=Passwords+do+not+match')
  }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    redirect('/forgot-password?error=Your+reset+link+has+expired.+Please+request+a+new+one.')
  }

  const { error } = await supabase.auth.updateUser({ password })
  if (error) {
    redirect(`/reset-password?error=${encodeURIComponent(error.message)}`)
  }

  // Sign out so they sign in again with the new password
  await supabase.auth.signOut()
  redirect('/login?message=Password+updated.+Please+sign+in+with+your+new+password.')
}

export async function logout() {
  const supabase = await createClient()
  await supabase.auth.signOut()
  revalidatePath('/', 'layout')
  redirect('/login')
}
