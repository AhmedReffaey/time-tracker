# Time Tracker — Admin Dashboard

React (Vite) · TypeScript · Tailwind CSS v4 · TanStack Query · Supabase Auth & Realtime

The web console for **admins and managers**. It shows who is clocked in right now, lets you review, correct and approve time entries, plan the weekly shifts, and run hours, overtime and late-arrival reports with CSV export.

## Setup

```bash
cd dashboard
cp .env.example .env      # then fill in the values
npm install
npm run dev               # http://localhost:5173
```

The backend (`../backend`) must be running, and the database must be migrated and seeded first (see the backend README).

| Variable | Description |
| --- | --- |
| `VITE_API_URL` | Fastify API base URL, e.g. `http://localhost:4000` |
| `VITE_SUPABASE_URL` | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | anon / publishable key. **Never** put the service-role key here. |
| `VITE_APP_TIMEZONE` | Company time zone. Must match the API's `APP_TIMEZONE`. Default: `Africa/Cairo`. |

The API's `CORS_ORIGINS` must include the dashboard origin (`http://localhost:5173` by default).

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Starts the dev server with HMR |
| `npm run build` | Typechecks (`tsc -b`), then builds for production into `dist/` |
| `npm run preview` | Serves the production build |
| `npm run lint` | Runs oxlint |

## Test credentials (from the seed)

| Role | Email | Password |
| --- | --- | --- |
| Admin | admin@example.com | Admin123! |
| Manager | manager@example.com | Manager123! |

Employee accounts (for example `employee@example.com` / `Employee123!`) are rejected with *"This dashboard is for admins and managers only."*

## Features

- **Login** — Supabase Auth (`signInWithPassword`). The role comes from the JWT `app_metadata.role` claim and is confirmed with `GET /auth/me`. Employees are signed out immediately. A rejected token (401) ends the session and shows a notice. "Forgot password?" sends the Supabase reset email.
- **Dashboard** — five KPI cards: clocked in now (and how many are on break), hours this week, overtime this week, late arrivals today, and pending approvals. A stacked chart shows this week's hours per day, with overtime highlighted.
- **Live "who is clocked in" board (bonus)** — subscribes through Supabase Realtime to `postgres_changes` on `time_entries` and `breaks`. Events are filtered by RLS, so only staff receive other people's rows. Each event invalidates the queries (debounced). Each card shows a ticking work timer, the break timer, late and location info, and a Live / Connecting / Offline indicator. Polling is used as a fallback.
- **Time entries**
  - Server-paginated table with filters for employee, a single day or a date range, and status. Filters are kept in the URL, so views can be shared.
  - Late and break-violation flags.
  - Approve one entry, or select several and approve them in bulk.
  - **Correct times** modal: datetime inputs in the company time zone and a mandatory note.
  - Detail drawer: planned vs actual, metrics, breaks, and the correction and approval history.
- **Shift planner**
  - Week grid of employees × Mon–Sun.
  - Click an empty cell to plan a shift; overnight shifts are handled.
  - Click a shift to edit, cancel or restore it. Cancelled shifts are shown struck through.
  - Planned hours per employee per week.
  - "Copy last week" copies the previous week's scheduled shifts and skips any that would overlap.
- **Reports**
  - Presets (this week, last week, this month, last 4 weeks, custom), grouped by day, week or month, filtered by employee.
  - Totals for worked, planned, overtime, late arrivals and break violations.
  - Chart of worked, overtime and planned hours.
  - Per-employee table showing worked time against the target, pro-rated to the period.
  - Period × employee table.
  - **CSV export** — downloads the file and reports the copy stored in Supabase Storage (from the `X-Export-Url` header).
- **UX**
  - Sidebar navigation that becomes an off-canvas drawer below `lg` (tablet).
  - Skeletons on every data view, empty and error states with a retry button, and sonner toasts for every action.
  - **Dark / light / system theme (bonus)**, saved between visits and applied before the first paint.

## Structure

```
src/
├─ main.tsx, App.tsx          providers, routes (lazy-loaded pages), auth guard
├─ index.css                  Tailwind v4 + design tokens (light/dark CSS variables)
├─ lib/
│  ├─ api.ts                  typed fetch client → ApiError { statusCode, error, message }
│  ├─ supabase.ts             browser client (auth + realtime only)
│  ├─ queries.ts              QueryClient, query keys, shared queries
│  ├─ tz.ts                   company-time-zone calendar math (no date library)
│  ├─ format.ts               durations ("7h 30m"), dates, times
│  └─ types.ts                mirrors of the backend DTOs
├─ providers/                 AuthProvider, ThemeProvider (+ contexts)
├─ hooks/                     useAuth/useTheme, useClockRealtime, useNow, useChartColors
├─ components/
│  ├─ layout/AppLayout.tsx    sidebar, mobile header, theme switch, user menu
│  └─ ui/                     Button, Card, Badge, Field/Input/Select/Segmented, Modal/Drawer, Skeleton, Empty/Error states, chart tooltip
└─ features/
   ├─ auth/                   LoginPage
   ├─ dashboard/              KPIs, LiveBoard, WeekChart
   ├─ time-entries/           table, CorrectEntryModal, EntryDrawer, mutations
   ├─ shifts/                 weekly planner, ShiftModal
   └─ reports/                ReportsPage
```

### Design decisions

- **All data goes through the API.** Supabase is only used directly for auth and Realtime. Writes are therefore always validated and authorised by the backend, and the browser only ever holds the anon key.
- **Time-zone correctness.** Every date the user sees or types is in the company zone, not the browser's zone. Inputs are converted to ISO strings with an explicit offset (`2026-12-16T09:00:00+02:00`), using a two-pass offset lookup so DST transitions are handled.
- **Realtime → query invalidation.** Realtime is used as a signal, not as data. The REST endpoints stay the single source of truth, including the computed metrics.
