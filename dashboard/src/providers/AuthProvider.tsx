import type { Session } from '@supabase/supabase-js'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { api, ApiError } from '@/lib/api'
import { queryClient } from '@/lib/queries'
import { supabase } from '@/lib/supabase'
import type { ProfileDto } from '@/lib/types'
import { AuthContext, type AuthStatus } from './contexts'

const STAFF = ['admin', 'manager']
const STAFF_ONLY = 'This dashboard is for admins and managers only.'

/**
 * Ends only this browser's session. The default 'global' scope would also revoke
 * the user's mobile-app sessions (e.g. an employee who tries the dashboard).
 */
const rejectSession = () => supabase.auth.signOut({ scope: 'local' }).then(() => undefined)

const roleClaim = (session: Session) => (session.user.app_metadata as { role?: string } | undefined)?.role

/**
 * Supabase Auth session + the API profile. A session only counts as signed-in
 * once GET /auth/me confirms an admin/manager role; anything else is signed out.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading')
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<ProfileDto | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const hadSession = useRef(false)
  const manualSignOut = useRef(false)

  // keep the React state in sync with supabase-js (login, refresh, logout, other tabs)
  useEffect(() => {
    let active = true
    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      setSession(data.session)
      if (!data.session) setStatus('signed-out')
    })
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next)
      if (!next) {
        if (hadSession.current && !manualSignOut.current) setNotice('Your session has ended — please sign in again.')
        hadSession.current = false
        manualSignOut.current = false
        setProfile(null)
        setStatus('signed-out')
        queryClient.clear()
      }
    })
    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [])

  // resolve the profile whenever the signed-in user changes
  const userId = session?.user.id
  useEffect(() => {
    if (!session || !userId) return
    let cancelled = false
    ;(async () => {
      if (!STAFF.includes(roleClaim(session) ?? '')) {
        setNotice(STAFF_ONLY)
        manualSignOut.current = true
        await rejectSession()
        return
      }
      try {
        const me = await api.get<ProfileDto>('/auth/me')
        if (cancelled) return
        if (!STAFF.includes(me.role)) {
          setNotice(STAFF_ONLY)
          manualSignOut.current = true
          await rejectSession()
          return
        }
        hadSession.current = true
        setProfile(me)
        setStatus('signed-in')
      } catch (error) {
        if (cancelled) return
        setNotice(error instanceof ApiError ? error.message : 'Could not load your profile.')
        manualSignOut.current = true
        await rejectSession()
      }
    })()
    return () => {
      cancelled = true
    }
    // only re-run when the user changes, not on every token refresh
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId])

  const signIn = useCallback(async (email: string, password: string) => {
    setNotice(null)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password })
    if (error) {
      throw new Error(
        error.code === 'email_not_confirmed'
          ? 'Please confirm your email address first.'
          : error.status === 429
            ? 'Too many attempts — please wait a minute.'
            : 'Invalid email or password.',
      )
    }
  }, [])

  const signOut = useCallback(async () => {
    manualSignOut.current = true
    setNotice(null)
    await supabase.auth.signOut()
  }, [])

  const value = useMemo(
    () => ({ status, session, profile, notice, signIn, signOut }),
    [status, session, profile, notice, signIn, signOut],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
