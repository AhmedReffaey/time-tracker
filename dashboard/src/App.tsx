import { lazy, Suspense, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router'
import { AppLayout } from '@/components/layout/AppLayout'
import { Skeleton } from '@/components/ui/States'
import { LoginPage } from '@/features/auth/LoginPage'
import { useAuth } from '@/hooks/useAuth'

const DashboardPage = lazy(() => import('@/features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })))
const TimeEntriesPage = lazy(() =>
  import('@/features/time-entries/TimeEntriesPage').then((m) => ({ default: m.TimeEntriesPage })),
)
const ShiftsPage = lazy(() => import('@/features/shifts/ShiftsPage').then((m) => ({ default: m.ShiftsPage })))
const ReportsPage = lazy(() => import('@/features/reports/ReportsPage').then((m) => ({ default: m.ReportsPage })))
const ResetPasswordPage = lazy(() =>
  import('@/features/auth/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage })),
)

function FullScreenLoader() {
  return (
    <div className="flex h-dvh items-center justify-center">
      <div className="flex flex-col items-center gap-3">
        <img src="/favicon.svg" alt="" className="size-10 animate-pulse" />
        <p className="text-sm text-muted">Loading your workspace…</p>
      </div>
    </div>
  )
}

function PageFallback() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-8 w-56" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-24 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-80 rounded-xl" />
    </div>
  )
}

function RequireStaff({ children }: { children: ReactNode }) {
  const { status } = useAuth()
  const location = useLocation()
  if (status === 'loading') return <FullScreenLoader />
  if (status === 'signed-out') return <Navigate to="/login" replace state={{ from: location.pathname }} />
  return children
}

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        {/* public: the recovery email of every role (employees too) lands here */}
        <Route path="/reset-password" element={<Suspense fallback={<FullScreenLoader />}><ResetPasswordPage /></Suspense>} />
        <Route
          element={
            <RequireStaff>
              <AppLayout />
            </RequireStaff>
          }
        >
          <Route index element={<Suspense fallback={<PageFallback />}><DashboardPage /></Suspense>} />
          <Route path="time-entries" element={<Suspense fallback={<PageFallback />}><TimeEntriesPage /></Suspense>} />
          <Route path="shifts" element={<Suspense fallback={<PageFallback />}><ShiftsPage /></Suspense>} />
          <Route path="reports" element={<Suspense fallback={<PageFallback />}><ReportsPage /></Suspense>} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
