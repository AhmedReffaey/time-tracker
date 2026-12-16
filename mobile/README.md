# Time Tracker — Mobile (Expo)

The employee app for the Time Tracker challenge. Employees use it to clock in and out, take breaks under the break rules, see their upcoming shifts, and review past time entries.

**Stack:** Expo SDK 58 · React Native 0.88 · TypeScript · expo-router (typed routes) · TanStack Query · expo-secure-store · expo-notifications · Reanimated · React Compiler.

The app only talks to the Fastify API in [`../backend`](../backend). It never touches Supabase directly. All writes, RBAC and break-rule logic are enforced on the server.

---

## Quick start

```bash
cd mobile
npm install
cp .env.example .env        # then set EXPO_PUBLIC_API_URL (see below)
npx expo start              # press a (Android), i (iOS) or scan the QR code with Expo Go
```

Start the backend first (`cd ../backend && npm run dev`, port 4000 by default), with the database migrated and seeded.

### Environment

| Variable | Description |
|---|---|
| `EXPO_PUBLIC_API_URL` | Base URL of the API. It must be an address the device can reach. |

| Running on | Value |
|---|---|
| iOS simulator / web | `http://localhost:4000` |
| Android emulator | `http://10.0.2.2:4000` |
| Physical phone (Expo Go) | `http://<your-computer-LAN-IP>:4000`, for example `http://192.168.1.20:4000` |

No secrets live in the mobile app. `.env` is git-ignored. Restart Expo with `npx expo start -c` after you change it.

### Test credentials (from the backend seed)

| Role | Email | Password |
|---|---|---|
| Employee (shift running now, not clocked in) | `employee@example.com` | `Employee123!` |
| Admin (dashboard) | `admin@example.com` | `Admin123!` |
| Manager (dashboard) | `manager@example.com` | `Manager123!` |

Five more seeded employees also use `Employee123!`.

### Scripts

| Command | What it does |
|---|---|
| `npm start` | Expo dev server |
| `npm run android` / `npm run ios` | Open on an emulator or simulator |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | `expo lint` |
| `npm run doctor` | `expo-doctor` |

---

## Features

**Auth**
- Login, register and forgot password. Forgot password triggers Supabase's reset email through `POST /auth/forgot-password`.
- Access and refresh tokens are stored in **Expo SecureStore** (`AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`).
- The session is renewed silently 60 s before the JWT expires. If any request gets a 401, the app tries a refresh once (single-flight).
- **Auto-logout** when the token expires and cannot be refreshed. This is checked on start, on a timer, and when the app returns to the foreground. The user then sees "Your session expired" on the login screen.
- Route guards use `Stack.Protected`: signed-out users can never reach the tabs.

**Clock** (tab 1)
- Large animated clock-in/out button with a live timer that follows server time, so a wrong device clock doesn't skew it. Haptics on every action.
- Today's **planned shift vs. actual**: planned window, clock-in time, late arrival badge, worked time, break time and a progress bar.
- **Start/end break** with a running break timer.
- **Break rules shown in the app**: 30 min after 6 h and 45 min after 9 h, delivered by the API with the clock status (`GET /time-entries/current`). Live warnings appear when a break becomes due or the rule is not met yet.
- After clock-out, a shift summary card explains any break deduction.
- Clock-out asks for confirmation. Pull-to-refresh, skeletons and error/retry states are included.

**Shifts** (tab 2)
- Hero card for the next shift with a countdown.
- Upcoming shifts grouped by day, with date, start, end and location. Includes an empty state.

**History** (tab 3)
- **Week view**: week navigator, totals for worked time, overtime and days, then day sections.
- **All view**: infinite paginated list from `GET /time-entries/my`.
- Each entry shows hours, overtime, a **status badge** (pending / approved / corrected), a late badge, a break-missed badge and any correction note from the manager.

**Profile** (tab 4)
- Avatar upload (image picker → multipart → Supabase Storage `avatars` bucket) and name editing.
- Progress for the week against the target, plus the break rules.
- **Theme**: System / Light / Dark, saved on the device.
- **Reminders** switch, and sign out.

**Bonus**
- **Push reminders**: local Expo notifications 15 min before each upcoming shift, plus a reminder when a break becomes due while clocked in. They are rescheduled from the shifts query and cancelled on sign-out.
- **Dark/light theme** across every screen, the navigation chrome and the splash screen.

Every screen has loading (skeleton), error (retry) and empty states. An error boundary on each route keeps a render crash from blanking the app.

---

## Project structure

```
src/
  app/                      expo-router routes
    _layout.tsx             providers, fonts, splash, auth guards
    (auth)/                 login · register · forgot-password
    (tabs)/                 index (Clock) · shifts · history · profile
  api/                      typed fetch client (refresh, timeout, ApiError), endpoints, DTO types
  auth/                     SecureStore token store, SessionManager, AuthProvider
  hooks/                    useClockStatus / useClockActions, useNow
  lib/                      formatting, client-side break-rule helpers, notifications, validation
  theme/                    design tokens (light/dark), ThemeProvider
  components/
    ui/                     Button, Card, Text, Badge, Skeleton, TextField, Toast, Banner, …
    clock/                  ClockButton, ShiftComparison, BreakRulesCard, ClockSkeleton
    entries/                EntryRow
    auth/                   AuthShell
```

## Notes
- The server is the source of truth for durations, overtime and break compliance. The client copy in `lib/break-rules.ts` only drives the live timers and warnings between refreshes.
- The web target (`npx expo start --web`) works as a development preview. On web, tokens fall back to `localStorage` because SecureStore doesn't exist there. The real targets are Android and iOS.
- Reminders are local notifications, so they work in Expo Go without push credentials.
