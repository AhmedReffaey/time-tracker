import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { CircleAlert, CircleCheck, KeyRound, Lock } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { Logo } from '@/components/layout/AppLayout'
import { Button } from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/Field'
import { Skeleton } from '@/components/ui/States'
import { env } from '@/lib/env'

/**
 * Landing page of the Supabase password-recovery email (PASSWORD_RESET_REDIRECT_URL).
 * Used by every role — employees from the mobile app land here too — so it lives
 * outside the staff guard and uses its own in-memory Supabase client: the recovery
 * session never touches the dashboard's admin session or its role checks.
 */

// read before supabase-js consumes and clears the URL fragment
const recoveryHash = new URLSearchParams(window.location.hash.slice(1))
const linkError = recoveryHash.get('error_description')?.replace(/([^.!?])$/, '$1.')

let recoveryClient: SupabaseClient | null = null
const getRecoveryClient = () =>
  (recoveryClient ??= createClient(env.supabaseUrl, env.supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: true, storageKey: 'tt-recovery-auth' },
  }))

/** Same rules as the API's passwordSchema (backend/src/lib/schemas.ts). */
function validatePassword(password: string): string | null {
  if (password.length < 8) return 'Password must be at least 8 characters.'
  if (password.length > 72) return 'Password must be at most 72 characters.'
  if (!/[A-Za-z]/.test(password)) return 'Password must contain a letter.'
  if (!/\d/.test(password)) return 'Password must contain a number.'
  return null
}

type Phase = 'checking' | 'ready' | 'invalid' | 'done'

export function ResetPasswordPage() {
  const [phase, setPhase] = useState<Phase>('checking')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let active = true
    getRecoveryClient()
      .auth.getSession()
      .then(({ data }) => {
        if (active) setPhase(data.session ? 'ready' : 'invalid')
      })
      .catch(() => {
        if (active) setPhase('invalid')
      })
    return () => {
      active = false
    }
  }, [])

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    const invalid = validatePassword(password)
    if (invalid) return setError(invalid)
    if (password !== confirm) return setError('The passwords do not match.')

    setSaving(true)
    try {
      const client = getRecoveryClient()
      const { error: updateError } = await client.auth.updateUser({ password })
      if (updateError) {
        setError(
          updateError.code === 'same_password'
            ? 'The new password must be different from the old one.'
            : updateError.code === 'weak_password'
              ? 'This password is too weak — choose a stronger one.'
              : updateError.status === 401 || updateError.code === 'session_not_found'
                ? 'The reset link has expired. Request a new one.'
                : updateError.message,
        )
        return
      }
      // end the one-off recovery session; the user signs in with the new password
      await client.auth.signOut({ scope: 'local' }).catch(() => undefined)
      setPhase('done')
      toast.success('Password updated')
    } catch {
      setError('Cannot reach the server — check your connection.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center px-6 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8">
          <Logo />
        </div>

        {phase === 'checking' && (
          <div className="space-y-4" aria-busy>
            <Skeleton className="h-8 w-48" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        )}

        {phase === 'invalid' && (
          <>
            <h2 className="text-2xl font-semibold tracking-tight">Reset link not valid</h2>
            <div className="mt-6 flex gap-2.5 rounded-lg border border-danger/25 bg-danger/8 p-3 text-sm text-danger dark:text-red-300" role="alert">
              <CircleAlert className="mt-0.5 size-4 shrink-0" />
              <span>{linkError ?? 'This password reset link is invalid or has expired.'} Request a new link from the app or the sign-in page.</span>
            </div>
            <Link to="/login" className="mt-6 inline-block text-sm font-medium text-primary-600 hover:underline dark:text-primary-300">
              Back to sign in
            </Link>
          </>
        )}

        {phase === 'done' && (
          <>
            <h2 className="text-2xl font-semibold tracking-tight">Password updated</h2>
            <div className="mt-6 flex gap-2.5 rounded-lg border border-success/25 bg-success/8 p-3 text-sm text-success dark:text-green-300" role="status">
              <CircleCheck className="mt-0.5 size-4 shrink-0" />
              <span>You can now sign in with your new password — in the mobile app or, for admins and managers, here.</span>
            </div>
            <Link to="/login" className="mt-6 inline-block text-sm font-medium text-primary-600 hover:underline dark:text-primary-300">
              Go to sign in
            </Link>
          </>
        )}

        {phase === 'ready' && (
          <>
            <h2 className="text-2xl font-semibold tracking-tight">Choose a new password</h2>
            <p className="mt-1 text-sm text-muted">At least 8 characters, with a letter and a number.</p>
            <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
              <Field label="New password" htmlFor="new-password">
                <div className="relative">
                  <Lock className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
                  <Input
                    id="new-password"
                    type="password"
                    autoComplete="new-password"
                    className="pl-9"
                    value={password}
                    maxLength={72}
                    onChange={(e) => setPassword(e.target.value)}
                    autoFocus
                  />
                </div>
              </Field>
              <Field label="Confirm password" htmlFor="confirm-password" error={error}>
                <div className="relative">
                  <Lock className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
                  <Input
                    id="confirm-password"
                    type="password"
                    autoComplete="new-password"
                    className="pl-9"
                    value={confirm}
                    maxLength={72}
                    onChange={(e) => setConfirm(e.target.value)}
                    aria-invalid={!!error}
                  />
                </div>
              </Field>
              <Button
                type="submit"
                className="w-full"
                loading={saving}
                disabled={!password || !confirm}
                icon={<KeyRound className="size-4" />}
              >
                Update password
              </Button>
            </form>
          </>
        )}
      </div>
    </div>
  )
}
