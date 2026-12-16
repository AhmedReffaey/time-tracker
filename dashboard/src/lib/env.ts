function required(name: string, value: string | undefined): string {
  if (!value) throw new Error(`Missing environment variable ${name} — copy .env.example to .env`)
  return value
}

export const env = {
  apiUrl: required('VITE_API_URL', import.meta.env.VITE_API_URL).replace(/\/$/, ''),
  supabaseUrl: required('VITE_SUPABASE_URL', import.meta.env.VITE_SUPABASE_URL),
  supabaseAnonKey: required('VITE_SUPABASE_ANON_KEY', import.meta.env.VITE_SUPABASE_ANON_KEY),
  timezone: import.meta.env.VITE_APP_TIMEZONE || 'Africa/Cairo',
} as const
