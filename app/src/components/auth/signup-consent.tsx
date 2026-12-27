import Link from 'next/link'

/** The optional marketing tick and the terms line, on both sign-up forms */
export function SignupConsent() {
  return (
    <>
      <label htmlFor="marketingOptIn" className="flex items-start gap-2.5 text-xs text-muted-foreground leading-relaxed cursor-pointer">
        <input
          id="marketingOptIn"
          name="marketingOptIn"
          type="checkbox"
          value="yes"
          className="mt-0.5 h-4 w-4 shrink-0 rounded border-input accent-primary"
        />
        <span>
          Send me product news, tips and offers by email. Optional. You can unsubscribe anytime.
        </span>
      </label>

      <p className="text-xs text-muted-foreground leading-relaxed">
        By creating an account you agree to our{' '}
        <Link href="/terms" target="_blank" className="underline hover:text-foreground">Terms of Service</Link>,{' '}
        <Link href="/privacy" target="_blank" className="underline hover:text-foreground">Privacy Policy</Link> and{' '}
        <Link href="/refund-policy" target="_blank" className="underline hover:text-foreground">Refund Policy</Link>.
      </p>
    </>
  )
}
