import { z } from 'zod';

const booleanString = z
  .enum(['true', 'false', '1', '0'])
  .transform((value) => value === 'true' || value === '1');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().positive().default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  SUPABASE_URL: z.url(),
  /** anon / publishable key — used for user-scoped (RLS) queries and auth flows */
  SUPABASE_ANON_KEY: z.string().min(20),
  /** service-role / secret key — server only, never shipped to a client */
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
  /** Optional: legacy HS256 JWT secret. Without it tokens are verified via the project's JWKS. */
  SUPABASE_JWT_SECRET: z.string().min(16).optional(),

  /** Comma separated list of allowed browser origins (dashboard). */
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:5173')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),
  /** Where the Supabase password-reset email links to. */
  PASSWORD_RESET_REDIRECT_URL: z.url().optional(),

  APP_TIMEZONE: z.string().default('Africa/Cairo'),
  LATE_GRACE_MINUTES: z.coerce.number().int().min(0).max(120).default(5),

  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(300),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(20),
  ENABLE_DOCS: booleanString.default(true),
  /** Only enable behind a reverse proxy — otherwise X-Forwarded-For could be spoofed to dodge rate limits. */
  TRUST_PROXY: booleanString.default(false),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  // `KEY=` in a .env file means "not set" — treat empty strings as undefined
  const cleaned = Object.fromEntries(Object.entries(source).filter(([, value]) => value !== undefined && value.trim() !== ''));
  const parsed = envSchema.safeParse(cleaned);
  if (!parsed.success) {
    const details = parsed.error.issues.map((issue) => `  • ${issue.path.join('.')}: ${issue.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${details}`);
  }
  return parsed.data;
}
