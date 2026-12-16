'use server'

import { planPromptPath } from '@/lib/trial-reminders'
import type { Prisma } from "@prisma/client"
import { revalidatePath } from 'next/cache'
import { appUrl } from "@/lib/app-url"
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

import { after } from 'next/server'
import { prisma } from '@/lib/prisma'
import { sendWelcomeEmailOnce } from '@/lib/welcome-email'
import { clientIp, getPlatformGate } from '@/lib/platform-security'
import { cleanWorkspaceSlug } from '@/lib/workspace-slug'
import { cookies, headers } from 'next/headers'
import { LOGIN_LOCK_MINUTES, claimPasswordReset, clearLoginFailures, loginLocked, recordLoginFailure } from '@/lib/login-lockout'
import { IDLE_COOKIE, IDLE_COOKIE_OPTIONS, makeIdleCookie } from '@/lib/idle-session'
import { TURNSTILE_FAILED, turnstileEnabled, verifyTurnstile } from '@/lib/turnstile'
import { SIGNUP_COUNTRIES, getTaxJurisdiction } from '@/lib/tax-jurisdiction'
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
  const company = formData.get('company') as string
  // Cleaned again on the server: never trust the browser's version
  const slug = cleanWorkspaceSlug(String(formData.get('slug') || ''))
  const password = formData.get('password') as string
  const requestedPlan = String(formData.get('plan') || '').toUpperCase()

  // Business country decides currency, number format and document tax
  // Nothing is preselected on the form: a missing country is an error, never India by default
  const countryChoice = String(formData.get('country') || '').toUpperCase()
  let countryCode = countryChoice
  let currencyCode = ''
  if (countryChoice === 'OTHER') {
    countryCode = String(formData.get('otherCountry') || '').trim().toUpperCase()
    currencyCode = String(formData.get('otherCurrency') || '').trim().toUpperCase()
    if (!/^[A-Z]{2}$/.test(countryCode) || !/^[A-Z]{3}$/.test(currencyCode)) {
      redirect('/register?error=Choose+your+country+from+the+list')
    }
  } else if (!(SIGNUP_COUNTRIES as readonly string[]).includes(countryChoice)) {
    redirect('/register?error=Choose+your+business+country')
  } else {
    currencyCode = getTaxJurisdiction(countryChoice).currencyCode
  }
  const marketingOptIn = formData.get('marketingOptIn') === 'yes'
  const intendedPlan = ['BASIC', 'PRO', 'ENTERPRISE'].includes(requestedPlan) ? requestedPlan : null

  if (!(await getPlatformGate()).allowSignups) {
    redirect('/register?error=New+signups+are+currently+closed')
  }

  if (turnstileEnabled() && !(await verifyTurnstile(String(formData.get('cf-turnstile-response') || ''), clientIp(await headers()), 'signup'))) {
    redirect(`/register?error=${encodeURIComponent(TURNSTILE_FAILED)}`)
  }

  if (!slug || slug.length < 3) {
    redirect('/register?error=Choose+a+workspace+URL+of+at+least+3+letters+or+numbers')
  }

  // 1. Check if slug (domain) is already taken
  const existingTenant = await prisma.tenant.findUnique({
    where: { domain: slug.toLowerCase() }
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
        company_name: company,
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

  try {
    // 3. Create Tenant and Profile in Prisma
    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const tenant = await tx.tenant.create({
        data: {
          name: company,
          domain: slug.toLowerCase(),
          plan: 'FREE',
          countryCode,
          currencyCode,
          billingRegion: countryCode,
          fiscalYearStart: getTaxJurisdiction(countryCode).fiscalYearStartMonth ?? 1,
          isTrial: true,
          trialEndsAt: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000), // 15 days trial
          // Remember the plan picked on the pricing page so Billing can offer it
          ...(intendedPlan ? { settings: { subscription: { intendedPlan } } } : {}),
        }
      })

      await tx.user.create({
        data: {
          id: authData.user!.id,
          tenantId: tenant.id,
          fullName: fullName,
          email,
          role: 'ADMIN',
        }
      })
    })
  } catch (dbError) {
    // The same email signing up again before confirming gets its existing user back from Supabase
    if ((dbError as { code?: string })?.code === 'P2002') {
      redirect(`/login?message=${encodeURIComponent(ALREADY_REGISTERED)}`)
    }
    // Nothing was saved (one transaction); the unconfirmed Supabase user can sign up again
    await reportCaught(dbError, 'register: creating the business', { slug, country: countryCode })
    redirect('/register?error=We+couldn%27t+set+up+your+workspace.+Please+try+again+or+contact+support.')
  }

  // Email confirmation off: the account is already active, so welcome them now
  if (authData.session) after(() => sendWelcomeEmailOnce(authData.user!.id))

  redirect('/login?message=Account+created+successfully.+Please+sign+in.')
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
