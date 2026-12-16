# Time Tracker — Backend API

Fastify 5 · TypeScript · Zod · Supabase (Postgres, Auth, Storage, Realtime)

The API is the **only write path** to the database. Clients can read their own data (RLS), but every state
change goes through an authenticated, validated route here.

## Setup

```bash
cd backend
npm install
cp .env.example .env          # fill in your Supabase project values
npm run db:setup              # = db:migrate + db:seed
npm run dev                   # http://localhost:4000  ·  API docs: http://localhost:4000/docs
```

### Supabase project checklist

1. Create a project at [supabase.com](https://supabase.com). Copy the **Project URL**, the **anon/publishable** key and
   the **service_role/secret** key (Project Settings → API) into `.env`.
2. Copy the **Session pooler** connection string (Project Settings → Database) into `DATABASE_URL`.
3. `npm run db:migrate` applies `supabase/migrations/*.sql` (tables, RLS, functions, buckets, realtime).
   Without a connection string you can also paste the four files, in order, into the SQL editor, or run
   `npx supabase link && npx supabase db push`.
4. Authentication → URL configuration: add `PASSWORD_RESET_REDIRECT_URL` to the redirect allow-list.
5. Optional: Authentication → Providers → Email → disable "Confirm email" so sign-ups can log in immediately
   (with it enabled, `/auth/register` returns `requiresEmailConfirmation: true`).
6. `npm run db:seed` creates the demo accounts and data. Re-run it any time — it resets the demo accounts and
   rebuilds "today" relative to the current time.

### Test credentials (after seeding)

| Role     | Email                  | Password       |
|----------|------------------------|----------------|
| Admin    | `admin@example.com`    | `Admin123!`    |
| Manager  | `manager@example.com`  | `Manager123!`  |
| Employee | `employee@example.com` | `Employee123!` |

Seed data: 6 employees, 2 weeks of history (shifts, entries, breaks, overtime, late arrivals, missed breaks,
corrections, approvals), 2 weeks of upcoming shifts, and a live "today": three people clocked in (one on a break),
and the demo employee with a running shift who has not clocked in yet.

## Scripts

| Script               | What it does                                          |
|----------------------|-------------------------------------------------------|
| `npm run dev`        | Watch mode with pretty logs                           |
| `npm run build`      | Compile to `dist/`                                    |
| `npm start`          | Run the compiled server                               |
| `npm test`           | Unit, HTTP and SQL tests (Vitest)                     |
| `npm run typecheck`  | `tsc --noEmit`                                        |
| `npm run db:migrate` | Apply pending SQL migrations                          |
| `npm run db:seed`    | (Re)create demo users and data                        |

## API

All errors use one format: `{ "statusCode": 409, "error": "Conflict", "message": "You are already clocked in" }`.
Every route validates params, query and body with Zod. Interactive docs: `GET /docs`.

| Method | Route                          | Access   | Description |
|--------|--------------------------------|----------|-------------|
| POST   | `/auth/register`               | public   | Register: name, email, password |
| POST   | `/auth/login`                  | public   | Login → `{ accessToken, refreshToken, expiresAt, user }` |
| POST   | `/auth/refresh`                | public   | New access token from a refresh token |
| POST   | `/auth/forgot-password`        | public   | Supabase password-reset email (always 202, no account enumeration) |
| GET    | `/auth/me`                     | user     | Current profile incl. role |
| PATCH  | `/auth/me`                     | user     | Update name |
| POST   | `/auth/me/avatar`              | user     | Avatar upload (multipart `file`) → Storage `avatars` |
| POST   | `/auth/logout`                 | user     | Revoke session |
| GET    | `/shifts/my`                   | user     | Own planned shifts (`from`, `to`) |
| GET    | `/shifts`                      | staff    | All shifts (`userId`, `week` or `from`/`to`, `status`) |
| POST   | `/shifts`                      | staff    | Create planned shift |
| PATCH  | `/shifts/:id`                  | staff    | Update / cancel (`status: "cancelled"`) |
| POST   | `/time-entries/clock-in`       | user     | Clock in: server timestamp, linked to today's shift |
| POST   | `/time-entries/clock-out`      | user     | Clock out: closes entry + running break, applies break rules |
| POST   | `/time-entries/:id/breaks`     | user     | Start break on the open entry |
| PATCH  | `/breaks/:id/end`              | user     | End running break |
| GET    | `/time-entries/current`        | user     | Clock status: running entry, today's shift, totals, break rules |
| GET    | `/time-entries/my`             | user     | Own entries, paginated (`page`, `pageSize`, `from`, `to`) |
| GET    | `/time-entries/:id`            | owner/staff | One entry with breaks |
| GET    | `/time-entries`                | staff    | All entries (`userId`, `date`, `from`/`to`, `status`, `open`), paginated |
| PATCH  | `/time-entries/:id`            | staff    | Correct times (mandatory `note`) |
| PATCH  | `/time-entries/:id/approve`    | staff    | Approve entry |
| POST   | `/time-entries/approve`        | staff    | Bulk approve |
| GET    | `/reports/summary`             | staff    | Hours per day/week/month, overtime, late arrivals (`from`, `to`, `groupBy`, `userId`) |
| GET    | `/reports/export`              | staff    | Same report as CSV download (copy stored in Storage `exports`) |
| GET    | `/reports/kpis`                | staff    | Dashboard KPI cards |
| GET    | `/reports/clocked-in`          | staff    | Who is clocked in now |
| GET    | `/employees`                   | staff    | People list for filters and the planner |
| GET    | `/break-rules`                 | user     | Break rules |

*staff* = `admin` or `manager`.

## Architecture

```
src/
  app.ts                 Fastify setup: plugins, security headers, CORS, rate limit, docs, routes
  server.ts              entry point, graceful shutdown
  config/env.ts          Zod-validated environment (fails fast on startup)
  plugins/
    auth.ts              JWT verification (JWKS / HS256), role guard
    error-handler.ts     the single { statusCode, error, message } error format
    context.ts           dependency container (env, Supabase clients, break rules)
  domain/                pure, framework-free business rules (unit tested)
    time-calc.ts         worked / planned / overtime / late / break compliance
    report.ts            aggregation per period, employee, period × employee
    csv.ts               RFC 4180 CSV + formula-injection protection
  lib/                   Supabase clients, row types, DTO mappers, time-zone helpers, errors
  modules/<feature>/     routes (HTTP + Zod schemas) → service (use cases)
supabase/migrations/     schema, RLS, the time-tracking state machine, storage, realtime
scripts/                 migrate + seed
test/                    unit, HTTP (app.inject) and SQL (PGlite) tests
```

### Decisions worth knowing

- **Database-enforced state machine.** Clock-in/out, breaks, corrections and approvals are Postgres functions.
  Each transition runs in one transaction and uses the database clock (`now()`), never a client timestamp.
  Partial unique indexes and exclusion constraints make double clock-ins, overlapping entries, overlapping
  shifts and parallel breaks impossible, even with concurrent requests. The functions can be executed by
  `service_role` only.
- **Two Supabase clients per request.** Reads use a client carrying the caller's JWT, so Postgres RLS applies on
  top of the API's own checks. Writes use the service client, only after the route has verified the JWT and role.
- **Role as a JWT claim.** `profiles.role` is mirrored into `auth.users.raw_app_meta_data.role` by a trigger, so
  it appears in every access token as `app_metadata.role`. Users cannot edit app_metadata, so they cannot raise
  their own role. RLS policies and the API both read this claim. A sign-up is always an `employee`.
- **Local JWT verification.** Tokens are verified against the project's JWKS (cached), or against the HS256
  secret for legacy projects, so a request makes no extra call to Supabase Auth.
- **Authorisation runs before validation.** Role guards are `onRequest` hooks, so an employee gets a 403 from an
  admin route instead of learning its schema from 400 messages.
- **Break rules are applied, not just reported.** On clock-out, a missing statutory break (e.g. 30 min after 6 h)
  is flagged (`breakViolation`) and the missing minutes are deducted from paid time (`breakDeficitMinutes`).
- **Business rules:**
  - Overtime is time worked beyond the shift's planned net time (shift length minus its required break).
    Work without a shift counts entirely as overtime.
  - Late means clock-in after planned start plus `LATE_GRACE_MINUTES`.
  - All day, week and month boundaries use `APP_TIMEZONE`, and weeks start on Monday.
- **Security extras:**
  - Helmet headers, a CORS allow-list, and a global rate limit with a stricter limit on auth routes.
  - Authorization headers are redacted from logs.
  - Avatar uploads are checked by magic bytes as well as MIME type.
  - CSV cells are protected against formula injection.
  - Forgot-password responds the same way whether or not an account exists.
  - Admins cannot approve or correct their own entries.

## Tests

```bash
npm test
```

- `test/db/migrations.test.ts` runs the **real migration files** in an in-process Postgres (PGlite) with a
  minimal Supabase stub. It covers clock-in shift linking, double clock-in, breaks, break-rule deduction,
  corrections, approvals, overlap protection, the role-claim sync, and RLS for employees, staff and anon.
- `test/api.test.ts` covers auth (missing, forged, expired and malformed tokens), 403s on every admin route,
  Zod validation messages and the error format.
- `test/time-calc.test.ts` and `test/report.test.ts` cover the business rules, report aggregation, time zones
  and CSV output.
