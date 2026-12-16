import { createClient } from '@supabase/supabase-js'
import { env } from './env'

/**
 * Browser client — anon/publishable key only. Used for Supabase Auth (login,
 * session refresh) and Realtime. All data goes through the Fastify API.
 */
export const supabase = createClient(env.supabaseUrl, env.supabaseAnonKey, {
  // detectSessionInUrl: false — password login only; recovery links are handled by
  // the reset page's own client, so they never create an (employee) admin session
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'tt-admin-auth' },
})
