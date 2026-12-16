import { ArrowRight, CircleAlert, Lock, Mail } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router'
import { toast } from 'sonner'
import { Logo } from '@/components/layout/AppLayout'
import { Button } from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/Field'
import { useAuth } from '@/hooks/useAuth'
import { api, errorMessage } from '@/lib/api'

export function LoginPage() {
  const { status, notice, signIn } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [resetting, setResetting] = useState(false)

  if (status === 'signed-in') return <Navigate to="/" replace />

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      await signIn(email, password)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  const onForgot = async () => {
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      setError('Enter your email address first, then click “Forgot password?”.')
      return
    }
    setResetting(true)
    try {
      await api.post('/auth/forgot-password', { email })
      toast.success('If an account exists for this email, a reset link is on its way.')
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setResetting(false)
    }
  }

  const busy = submitting || (status === 'loading' && !!email)
  const message = error ?? notice

  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      {/* brand panel */}
      <div className="relative hidden overflow-hidden bg-primary-700 lg:block">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(165,166,246,0.45),transparent_45%),radial-gradient(circle_at_80%_70%,rgba(91,91,214,0.9),transparent_55%)]" />
        <div className="relative flex h-full flex-col justify-between p-12 text-white">
          <div className="flex items-center gap-2.5">
            <img src="/favicon.svg" alt="" className="size-9 rounded-lg ring-2 ring-white/20" />
            <span className="font-semibold tracking-tight">Time Tracker</span>
          </div>
          <div className="max-w-md">
            <h1 className="text-4xl leading-tight font-semibold tracking-tight">
              Every hour accounted for — live.
            </h1>
            <p className="mt-4 text-primary-100">
              See who is on the clock right now, approve and correct time entries, plan the week’s shifts and export
              payroll-ready reports.
            </p>
          </div>
          <div className="grid max-w-md grid-cols-3 gap-3 text-sm">
            {[
              ['Live', 'clock-in board'],
              ['1-click', 'approvals'],
              ['CSV', 'report export'],
            ].map(([big, small]) => (
              <div key={big} className="rounded-xl bg-white/10 p-3 ring-1 ring-white/15 backdrop-blur">
                <p className="text-lg font-semibold">{big}</p>
                <p className="text-primary-100">{small}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* form */}
      <div className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <Logo />
          </div>
          <h2 className="text-2xl font-semibold tracking-tight">Sign in</h2>
          <p className="mt-1 text-sm text-muted">Admin and manager accounts only.</p>

          {message && (
            <div className="mt-6 flex gap-2.5 rounded-lg border border-danger/25 bg-danger/8 p-3 text-sm text-danger dark:text-red-300" role="alert">
              <CircleAlert className="mt-0.5 size-4 shrink-0" />
              <span>{message}</span>
            </div>
          )}

          <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
            <Field label="Email" htmlFor="email">
              <div className="relative">
                <Mail className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="admin@example.com"
                  className="pl-9"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoFocus
                />
              </div>
            </Field>
            <Field label="Password" htmlFor="password">
              <div className="relative">
                <Lock className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
                <Input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  placeholder="••••••••"
                  className="pl-9"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
            </Field>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onForgot}
                disabled={resetting}
                className="text-xs font-medium text-primary-600 hover:underline disabled:opacity-50 dark:text-primary-300"
              >
                {resetting ? 'Sending…' : 'Forgot password?'}
              </button>
            </div>
            <Button
              type="submit"
              className="w-full"
              loading={busy}
              disabled={!email || !password}
              icon={!busy ? <ArrowRight className="size-4" /> : undefined}
            >
              Sign in
            </Button>
          </form>
        </div>
      </div>
    </div>
  )
}
