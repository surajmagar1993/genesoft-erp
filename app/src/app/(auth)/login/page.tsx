import Link from 'next/link'
import { login } from '../actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { SubmitButton } from '@/components/ui/submit-button'
import { PasswordInput } from '@/components/ui/password-input'
import { Label } from '@/components/ui/label'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { AlertCircle, CheckCircle2, LogIn } from 'lucide-react'
import { pageMeta } from '@/lib/seo'
import { GoogleButton } from '@/components/auth/google-button'

export const metadata = pageMeta({ noIndex: true, title: 'Sign in | Genesoft ERP', description: 'Sign in to your Genesoft ERP workspace.', path: '/login' })

interface LoginPageProps {
  searchParams: Promise<{ error?: string; message?: string }>
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams
  const error = params.error
  const message = params.message

  return (
    <div className="space-y-6">
      {/* Heading */}
      <div className="space-y-2 text-center">
        <h1 className="text-2xl font-semibold">Sign in</h1>
        <p className="text-sm text-muted-foreground">
          With your Genesoft email and password
        </p>
      </div>

      {/* Status messages */}
      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{decodeURIComponent(error)}</AlertDescription>
        </Alert>
      )}
      {message && (
        <Alert className="border-success/50 bg-success-tint text-success">
          <CheckCircle2 className="h-4 w-4" />
          <AlertDescription>{decodeURIComponent(message)}</AlertDescription>
        </Alert>
      )}

      <GoogleButton />

      {/* Form */}
      <form action={login} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="email">Email address</Label>
          <Input
            id="email"
            name="email"
            type="email"
            placeholder="you@company.com"
            required
            autoComplete="email"
            className="h-10"
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Password</Label>
            <Link
              href="/forgot-password"
              className="text-xs text-muted-foreground hover:text-primary transition-colors"
            >
              Forgot password?
            </Link>
          </div>
          <PasswordInput
            id="password"
            name="password"
            placeholder="••••••••"
            required
            autoComplete="current-password"
            className="h-10"
          />
        </div>

        <SubmitButton className="w-full h-10 font-medium" loadingText="Signing in...">
          <LogIn className="mr-2 h-4 w-4" />
          Sign in
        </SubmitButton>
      </form>

      {/* Divider */}
      <div className="relative">
        <div className="absolute inset-0 flex items-center">
          <span className="w-full border-t border-border" />
        </div>
        <div className="relative flex justify-center text-xs">
          <span className="bg-background px-2 text-muted-foreground">
            New to Genesoft?
          </span>
        </div>
      </div>

      <Button size="lg" variant="outline" className="w-full" asChild>
        <Link href="/register">Create an account</Link>
      </Button>
    </div>
  )
}
