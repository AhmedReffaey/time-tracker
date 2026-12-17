# Time Tracker

Mobile time clock · REST API · admin dashboard, built as one connected system in TypeScript.

| Sub-project | Stack | Docs |
|---|---|---|
| [`/mobile`](mobile) | Expo (React Native), expo-router, TanStack Query, SecureStore, Expo Notifications | [mobile/README.md](mobile/README.md) |
| [`/backend`](backend) | Node.js, Fastify 5, Zod, Supabase (Postgres, Auth, Storage, Realtime) | [backend/README.md](backend/README.md) |
| [`/dashboard`](dashboard) | React (Vite), Tailwind CSS, TanStack Query, Recharts, Supabase Realtime | [dashboard/README.md](dashboard/README.md) |

## Videos

- Walkthrough (4–5 min): https://www.awesomescreenshot.com/video/59268888?key=4587e05e4d6e5618eaed382380a633a3
- Strength Showcase (2–3 min): https://www.awesomescreenshot.com/video/59269644?key=cc40deca4c72b8cd23369d1333f7e7a1

## Quick start

```bash
# 1. Backend + database (needs a Supabase project, see backend/README.md)
cd backend && npm install && cp .env.example .env   # fill in Supabase values
npm run db:setup                                    # migrations + demo data
npm run dev                                         # http://localhost:4000  (docs: /docs)

# 2. Dashboard
cd ../dashboard && npm install && cp .env.example .env
npm run dev                                         # http://localhost:5173

# 3. Mobile
cd ../mobile && npm install && cp .env.example .env # set EXPO_PUBLIC_API_URL
npx expo start                                      # scan with Expo Go
```

## Test credentials

| Role | Email | Password | Use in |
|---|---|---|---|
| Admin | `admin@example.com` | `Admin123!` | Dashboard |
| Manager | `manager@example.com` | `Manager123!` | Dashboard |
| Employee | `employee@example.com` | `Employee123!` | Mobile app |

The seed creates 6 employees with 2 weeks of shifts and time entries, including:

- overtime, late arrivals and missed breaks
- corrected and approved entries
- 2 weeks of upcoming shifts
- a live "today": three people clocked in, one of them on a break

The demo employee has a shift running right now and is ready to clock in. Re-run `npm run db:seed` before a
demo to refresh "today".

## Architecture

```
 Mobile (Expo) ──────┐                       ┌── Postgres: tables, RLS, state-machine functions
                     ├──► Fastify API ──────►├── Auth: JWT with app_metadata.role
 Dashboard (Vite) ───┘    (single write path)└── Storage: avatars · CSV exports
        │
        └── Supabase Auth (login) + Realtime ("who is clocked in")
```

- **The API is the only write path.** Clients may only read, and RLS scopes those reads: employees see their own
  rows, admins and managers see everything. Every change goes through validated, role-checked routes.
- **Clock-in, clock-out and breaks are atomic Postgres functions.** They use the server clock. Constraints make
  double clock-ins and overlapping entries, breaks or shifts impossible, even with concurrent requests.
- **The role lives in the JWT** (`app_metadata.role`). A database trigger syncs it, and users cannot change it.
- **Break rules are enforced on clock-out.** For example, 30 min is required after 6 h. A missing break is
  flagged and deducted, and the app warns the employee live while they are clocked in.

More detail, including the full endpoint list, is in [backend/README.md](backend/README.md).

## Requirements checklist

- **Mobile:**
  - Login, register and forgot password; JWT in SecureStore; auto-logout on expiry.
  - Clock in/out with a live timer; planned shift vs actual time.
  - Breaks with a timer and break-rule warnings.
  - Upcoming shifts; history per day/week with status badges.
  - Bottom tabs: Clock · Shifts · History · Profile.
  - Loading, error and empty states on every screen.
- **API:** every endpoint from the spec, plus refresh, logout, avatar upload, clock status, bulk approve, KPIs,
  the live board, employees and break rules.
  - Zod validation on every route.
  - One error format: `{ statusCode, error, message }`.
  - RLS plus the JWT role claim.
  - Avatars and CSV exports stored in Supabase Storage.
  - All secrets in `.env`.
- **Dashboard:**
  - Supabase Auth login, for admins and managers only.
  - KPI cards.
  - Time entries: filters, correct with a note, approve and bulk approve.
  - Weekly shift planner.
  - Reports per day, week and month, with CSV export.
  - Sidebar that adapts to desktop and tablet; skeletons and toasts.
- **Bonus:** live "who is clocked in" board (Supabase Realtime) · reminders before shifts and when a break is
  due (Expo Notifications) · dark/light theme on mobile and dashboard.
- **Tests:** `cd backend && npm test` runs unit, HTTP and SQL tests. The SQL tests run the real migrations in an
  in-process Postgres.
