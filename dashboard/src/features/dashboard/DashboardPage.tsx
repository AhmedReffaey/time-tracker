import { useQuery } from '@tanstack/react-query'
import { AlarmClock, ArrowRight, ClipboardCheck, Hourglass, TrendingUp, UserCheck } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Card } from '@/components/ui/Card'
import { PageHeader } from '@/components/ui/PageHeader'
import { ErrorState, Skeleton } from '@/components/ui/States'
import { useAuth } from '@/hooks/useAuth'
import { useClockRealtime } from '@/hooks/useRealtime'
import { api, errorMessage } from '@/lib/api'
import { cn } from '@/lib/cn'
import { formatDuration, formatFullDate, greeting } from '@/lib/format'
import { keys } from '@/lib/queries'
import type { KpiDto } from '@/lib/types'
import { LiveBoard } from './LiveBoard'
import { WeekChart } from './WeekChart'

function Kpi({
  label,
  value,
  sub,
  icon,
  tone,
  to,
}: {
  label: string
  value: ReactNode
  sub?: ReactNode
  icon: ReactNode
  tone: string
  to?: string
}) {
  const body = (
    <Card className={cn('group h-full p-4 transition-shadow', to && 'hover:shadow-pop')}>
      <div className="flex items-start justify-between">
        <p className="text-xs font-medium text-muted">{label}</p>
        <span className={cn('flex size-8 items-center justify-center rounded-lg [&>svg]:size-4', tone)}>{icon}</span>
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
      {sub && (
        <p className="mt-1 flex items-center gap-1 text-xs text-muted">
          {sub}
          {to && <ArrowRight className="size-3 opacity-0 transition-opacity group-hover:opacity-100" />}
        </p>
      )}
    </Card>
  )
  return to ? (
    <Link to={to} className="block rounded-xl focus-visible:outline-2">
      {body}
    </Link>
  ) : (
    body
  )
}

function KpiSkeleton() {
  return (
    <Card className="p-4">
      <Skeleton className="h-3 w-24" />
      <Skeleton className="mt-4 h-7 w-16" />
      <Skeleton className="mt-2 h-3 w-28" />
    </Card>
  )
}

export function DashboardPage() {
  const { profile } = useAuth()
  const [openedAt] = useState(() => new Date())
  const live = useClockRealtime()
  const kpis = useQuery({
    queryKey: keys.kpis,
    queryFn: () => api.get<KpiDto>('/reports/kpis'),
    refetchInterval: 60_000,
  })
  const k = kpis.data

  return (
    <>
      <PageHeader
        title={`${greeting()}, ${profile?.fullName.split(' ')[0] ?? ''}`}
        description={`${formatFullDate(openedAt)} · Here’s what is happening today.`}
      />

      {kpis.isError ? (
        <Card>
          <ErrorState message={errorMessage(kpis.error)} onRetry={() => void kpis.refetch()} />
        </Card>
      ) : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          {!k ? (
            Array.from({ length: 5 }, (_, i) => <KpiSkeleton key={i} />)
          ) : (
            <>
              <Kpi
                label="Clocked in now"
                value={k.clockedInNow}
                sub={`${k.onBreakNow} on break · ${k.activeEmployees} employees`}
                icon={<UserCheck />}
                tone="bg-success/10 text-success"
              />
              <Kpi
                label="Hours this week"
                value={formatDuration(k.hoursThisWeekMinutes)}
                sub="all employees, net of breaks"
                icon={<Hourglass />}
                tone="bg-primary-500/10 text-primary-600 dark:text-primary-300"
              />
              <Kpi
                label="Overtime this week"
                value={formatDuration(k.overtimeThisWeekMinutes)}
                sub="beyond planned shifts"
                icon={<TrendingUp />}
                tone="bg-warning/12 text-amber-600 dark:text-amber-300"
                to="/reports"
              />
              <Kpi
                label="Late arrivals today"
                value={k.lateArrivalsToday}
                sub={`of ${k.shiftsToday} shifts planned today`}
                icon={<AlarmClock />}
                tone="bg-danger/10 text-danger"
                to="/time-entries"
              />
              <Kpi
                label="Pending approvals"
                value={k.pendingApprovals}
                sub="closed entries to review"
                icon={<ClipboardCheck />}
                tone="bg-sky-500/10 text-sky-600 dark:text-sky-300"
                to="/time-entries?status=pending"
              />
            </>
          )}
        </div>
      )}

      <div className="mt-6 grid gap-6 xl:grid-cols-5">
        <LiveBoard live={live} className="xl:col-span-3" />
        <WeekChart data={k?.dailyThisWeek} loading={kpis.isPending} className="xl:col-span-2" />
      </div>
    </>
  )
}
