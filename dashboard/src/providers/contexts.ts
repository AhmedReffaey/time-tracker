import type { Session } from '@supabase/supabase-js'
import { createContext } from 'react'
import type { ProfileDto } from '@/lib/types'

export type ThemePreference = 'system' | 'light' | 'dark'

export interface ThemeContextValue {
  preference: ThemePreference
  resolved: 'light' | 'dark'
  setPreference: (preference: ThemePreference) => void
}

export const ThemeContext = createContext<ThemeContextValue | null>(null)

export type AuthStatus = 'loading' | 'signed-out' | 'signed-in'

export interface AuthContextValue {
  status: AuthStatus
  session: Session | null
  profile: ProfileDto | null
  /** Shown on the login page, e.g. "admins and managers only" or "session expired" */
  notice: string | null
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)
