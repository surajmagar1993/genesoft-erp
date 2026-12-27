import { redirect } from 'next/navigation'
import { AlertCircle, Building2 } from 'lucide-react'
import { finishSignup, logout } from '../actions'
import { CountrySelect } from '@/components/auth/country-select'
import { SignupConsent } from '@/components/auth/signup-consent'
import { WorkspaceSlugInput } from '@/components/auth/workspace-slug-input'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SubmitButton } from '@/components/ui/submit-button'
import { createClient } from '@/lib/supabase/server'
import { prisma } from '@/lib/prisma'
import { pageMeta } from '@/lib/seo'

export const metadata = pageMeta({ noIndex: true, title: 'Your business | Genesoft ERP', description: 'Set up your Genesoft ERP workspace.', path: '/finish-signup' })

/** After a first "Continue with Google": the business details the sign-up form would have asked for */
export default async function FinishSignupPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) redirect('/login')
  if (await prisma.user.findUnique({ where: { id: user.id }, select: { id: true } })) redirect('/reports')

  return (
    <div className="space-y-6">
      <div className="space-y-2 text-center">
        <h1 className="text-2xl font-semibold">Your business</h1>
        <p className="text-sm text-muted-foreground">Signed in as {user.email}. A few details start your 15-day free trial.</p>
        <p className="text-sm text-muted-foreground">Joining a team instead? Open the invitation link your admin sent you.</p>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <form action={finishSignup} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="fullName">Full name</Label>
          <Input id="fullName" name="fullName" defaultValue={String(user.user_metadata?.full_name ?? '')} required autoComplete="name" className="h-10" />
        </div>
        <WorkspaceSlugInput />
        <CountrySelect />
        <SignupConsent />
        <SubmitButton className="w-full h-10 font-medium" loadingText="Setting up...">
          <Building2 className="mr-2 h-4 w-4" />
          Create my workspace
        </SubmitButton>
      </form>

      <form action={logout} className="text-center">
        <button type="submit" className="text-sm text-muted-foreground underline hover:text-foreground">Use a different account</button>
      </form>
    </div>
  )
}
