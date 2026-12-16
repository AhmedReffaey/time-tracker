import { useQuery } from '@tanstack/react-query'
import { Coffee, MapPin, Radio, Users } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Card, CardHeader } from '@/components/ui/Card'
import { Avatar, EmptyState, ErrorState, Skeleton } from '@/components/ui/States'
import { useNow } from '@/hooks/useNow'
import type { LiveStatus } from '@/hooks/useRealtime'
import { api, errorMessage } from '@/lib/api'
import { cn } from '@/lib/cn'
import { formatClock, formatTime } from '@/lib/format'
import { keys } from '@/lib/queries'
import type { TimeEntryDto } from '@/lib/types'

const liveLabel: Record<LiveStatus, { text: string; dot: string }> = {
  live: { text: 'Live', dot: 'bg-success' },
  connecting: { text: 'Connecting', dot: 'bg-warning' },
  offline: { text: 'Offline · polling', dot: 'bg-danger' },
}

/** Seconds worked so far: elapsed minus completed and running breaks. */
function workedSeconds(entry: TimeEntryDto, now: number): number {
  const start = new Date(entry.clockIn).getTime()
  const breakMs = entry.breaks.reduce(
    (sum, b) => sum + ((b.endAt ? new Date(b.endAt).getTime() : now) - new Date(b.startAt).getTime()),
    0,
  )
  return (now - start - breakMs) / 1000
}

function Row({ entry, now }: { entry: TimeEntryDto; now: number }) {
  const activeBreak = entry.breaks.find((b) => !b.endAt)
  const name = entry.employee?.fullName ?? 'Unknown'
  return (
    <li className="flex items-center gap-3 px-5 py-3">
      <div className="relative">
        <Avatar name={name} url={entry.employee?.avatarUrl} />
        <span
          className={cn(
            'absolute -right-0.5 -bottom-0.5 size-3 rounded-full ring-2 ring-surface',
            activeBreak ? 'bg-warning' : 'bg-success',
          )}
          aria-hidden
        />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate text-sm font-medium">{name}</p>
          {entry.metrics.isLate && (
            <Badge tone="danger" className="hidden sm:inline-flex">
              {entry.metrics.lateMinutes}m late
            </Badge>
          )}
        </div>
        <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-muted">
          since {formatTime(entry.clockIn)}
          {entry.shift && (
            <>
              <span aria-hidden>·</span>
              <MapPin className="size-3 shrink-0" />
              <span className="truncate">{entry.shift.location}</span>
            </>
          )}
        </p>
      </div>
      <div className="text-right">
        <p className="font-mono text-sm font-semibold tabular-nums">{formatClock(workedSeconds(entry, now))}</p>
        {activeBreak ? (
          <Badge tone="warning" icon={<Coffee />} className="mt-1">
            Break {formatClock((now - new Date(activeBreak.startAt).getTime()) / 1000).slice(3)}
          </Badge>
        ) : (
          <Badge tone="success" className="mt-1">
            Working
          </Badge>
        )}
      </div>
    </li>
  )
}

export function LiveBoard({ live, className }: { live: LiveStatus; className?: string }) {
  const now = useNow(1000)
  const board = useQuery({
    queryKey: keys.clockedIn,
    queryFn: () => api.get<TimeEntryDto[]>('/reports/clocked-in'),
    // realtime pushes changes; polling is only the safety net
    refetchInterval: live === 'live' ? 120_000 : 15_000,
  })
  const label = liveLabel[live]

  return (
    <Card className={cn('flex flex-col', className)}>
      <CardHeader
        title="Who is clocked in"
        description={board.data ? `${board.data.length} on the clock right now` : 'Updated in real time'}
        action={
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs font-medium">
            <span className="relative flex size-2">
              {live === 'live' && <span className={cn('absolute inline-flex size-full animate-ping rounded-full opacity-60', label.dot)} />}
              <span className={cn('relative inline-flex size-2 rounded-full', label.dot)} />
            </span>
            <Radio className="size-3 text-muted" />
            {label.text}
          </span>
        }
      />
      {board.isPending ? (
        <ul className="divide-y divide-border">
          {Array.from({ length: 4 }, (_, i) => (
            <li key={i} className="flex items-center gap-3 px-5 py-3">
              <Skeleton className="size-9 rounded-full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-3.5 w-32" />
                <Skeleton className="h-3 w-48" />
              </div>
              <Skeleton className="h-5 w-16" />
            </li>
          ))}
        </ul>
      ) : board.isError ? (
        <ErrorState message={errorMessage(board.error)} onRetry={() => void board.refetch()} />
      ) : board.data.length === 0 ? (
        <EmptyState icon={<Users />} title="Nobody is clocked in" description="Employees appear here the moment they clock in on the mobile app." />
      ) : (
        <ul className="max-h-[420px] divide-y divide-border overflow-y-auto">
          {board.data.map((entry) => (
            <Row key={entry.id} entry={entry} now={now} />
          ))}
        </ul>
      )}
    </Card>
  )
}
