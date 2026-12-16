import { useQuery } from '@tanstack/react-query'
import { Check, Coffee, MapPin, Pencil, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { Badge, StatusBadge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Drawer } from '@/components/ui/Overlay'
import { Avatar, ErrorState, Skeleton } from '@/components/ui/States'
import { api, errorMessage } from '@/lib/api'
import { formatDateTime, formatDuration, formatFullDate, formatTime } from '@/lib/format'
import { keys } from '@/lib/queries'
import type { TimeEntryDto } from '@/lib/types'
import { useApproveEntry } from './mutations'

function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: string }) {
  return (
    <div className="rounded-lg bg-surface-2 p-3">
      <p className="text-[11px] font-medium tracking-wide text-muted uppercase">{label}</p>
      <p className={`mt-1 text-sm font-semibold tabular-nums ${tone ?? ''}`}>{value}</p>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-6">
      <h3 className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">{title}</h3>
      {children}
    </section>
  )
}

export function EntryDrawer({
  entryId,
  onClose,
  onCorrect,
}: {
  entryId: string | null
  onClose: () => void
  onCorrect: (entry: TimeEntryDto) => void
}) {
  const query = useQuery({
    queryKey: keys.entry(entryId ?? ''),
    queryFn: () => api.get<TimeEntryDto>(`/time-entries/${entryId}`),
    enabled: !!entryId,
  })
  const approve = useApproveEntry()
  const entry = query.data

  return (
    <Drawer
      open={!!entryId}
      onClose={onClose}
      title="Time entry"
      footer={
        entry && (
          <>
            <Button variant="secondary" icon={<Pencil className="size-4" />} onClick={() => onCorrect(entry)}>
              Correct times
            </Button>
            {entry.status !== 'approved' && entry.clockOut && (
              <Button
                variant="success"
                icon={<Check className="size-4" />}
                loading={approve.isPending}
                onClick={() => approve.mutate(entry.id)}
              >
                Approve
              </Button>
            )}
          </>
        )
      }
    >
      {query.isPending ? (
        <div className="space-y-4">
          <Skeleton className="h-12 w-full" />
          <div className="grid grid-cols-2 gap-3">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-16" />
            ))}
          </div>
          <Skeleton className="h-24 w-full" />
        </div>
      ) : query.isError ? (
        <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
      ) : (
        entry && (
          <>
            <div className="flex items-center gap-3">
              <Avatar name={entry.employee?.fullName ?? '?'} url={entry.employee?.avatarUrl} size="lg" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{entry.employee?.fullName}</p>
                <p className="truncate text-xs text-muted">{entry.employee?.email}</p>
              </div>
              <StatusBadge status={entry.status} />
            </div>

            <div className="mt-4 flex flex-wrap gap-1.5">
              {entry.metrics.isOpen && <Badge tone="success">Clocked in</Badge>}
              {entry.metrics.isLate && <Badge tone="danger">{entry.metrics.lateMinutes} min late</Badge>}
              {entry.breakViolation && (
                <Badge tone="warning" icon={<TriangleAlert />}>
                  Break rule missed · {entry.breakDeficitMinutes} min deducted
                </Badge>
              )}
              {entry.metrics.overtimeMinutes > 0 && <Badge tone="primary">+{formatDuration(entry.metrics.overtimeMinutes)} overtime</Badge>}
            </div>

            <Section title={formatFullDate(entry.clockIn)}>
              <div className="grid grid-cols-2 gap-3">
                <Stat label="Planned" value={entry.shift ? `${formatTime(entry.shift.plannedStart)} – ${formatTime(entry.shift.plannedEnd)}` : 'No shift'} />
                <Stat label="Actual" value={`${formatTime(entry.clockIn)} – ${entry.clockOut ? formatTime(entry.clockOut) : 'now'}`} />
                <Stat label="Worked" value={formatDuration(entry.metrics.workedMinutes)} />
                <Stat label="Planned hours" value={formatDuration(entry.metrics.plannedMinutes)} />
                <Stat label="Breaks" value={formatDuration(entry.metrics.breakMinutes)} />
                <Stat
                  label="Overtime"
                  value={formatDuration(entry.metrics.overtimeMinutes)}
                  tone={entry.metrics.overtimeMinutes > 0 ? 'text-amber-600 dark:text-amber-300' : undefined}
                />
              </div>
              {entry.shift && (
                <p className="mt-3 flex items-center gap-1.5 text-xs text-muted">
                  <MapPin className="size-3.5" /> {entry.shift.location}
                </p>
              )}
            </Section>

            <Section title={`Breaks (${entry.breaks.length})`}>
              {entry.breaks.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border p-3 text-sm text-muted">No breaks recorded.</p>
              ) : (
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {entry.breaks.map((b) => (
                    <li key={b.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
                      <Coffee className="size-4 text-muted" />
                      <span className="tabular-nums">
                        {formatTime(b.startAt)} – {b.endAt ? formatTime(b.endAt) : 'running'}
                      </span>
                      <span className="ml-auto font-medium tabular-nums">{formatDuration(b.durationMinutes)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section title="History">
              <ol className="space-y-3 border-l border-border pl-4 text-sm">
                <li>
                  <p className="font-medium">Clocked in</p>
                  <p className="text-xs text-muted">{formatDateTime(entry.clockIn)}</p>
                </li>
                {entry.clockOut && (
                  <li>
                    <p className="font-medium">Clocked out</p>
                    <p className="text-xs text-muted">{formatDateTime(entry.clockOut)}</p>
                  </li>
                )}
                {entry.correctedAt && (
                  <li>
                    <p className="font-medium">Corrected by {entry.correctedByName ?? 'staff'}</p>
                    <p className="text-xs text-muted">{formatDateTime(entry.correctedAt)}</p>
                    {entry.correctionNote && (
                      <p className="mt-1 rounded-md bg-primary-500/8 px-2.5 py-1.5 text-xs text-fg">“{entry.correctionNote}”</p>
                    )}
                  </li>
                )}
                {entry.approvedAt && (
                  <li>
                    <p className="font-medium">Approved by {entry.approvedByName ?? 'staff'}</p>
                    <p className="text-xs text-muted">{formatDateTime(entry.approvedAt)}</p>
                  </li>
                )}
              </ol>
            </Section>
          </>
        )
      )}
    </Drawer>
  )
}
