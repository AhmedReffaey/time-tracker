import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarDays, ChevronLeft, ChevronRight, Copy, MapPin, Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { PageHeader } from '@/components/ui/PageHeader'
import { Avatar, EmptyState, ErrorState, Skeleton } from '@/components/ui/States'
import { api, ApiError, errorMessage } from '@/lib/api'
import { cn } from '@/lib/cn'
import { formatDuration, formatTime } from '@/lib/format'
import { keys, useEmployees } from '@/lib/queries'
import type { ShiftDto } from '@/lib/types'
import { addDays, formatLocalDate, startOfWeek, toLocalDate, todayLocal, toWallTime, wallTimeToIso, weekDays } from '@/lib/tz'
import { ShiftModal, type ShiftDraft } from './ShiftModal'

function useWeekShifts(week: string) {
  return useQuery({
    queryKey: keys.shifts(week),
    queryFn: () => api.get<ShiftDto[]>('/shifts', { week }),
  })
}

/** Same wall-clock time one week later in the company zone (DST-safe). */
function plusWeek(iso: string): string {
  const wall = toWallTime(iso)
  return wallTimeToIso(`${addDays(wall.slice(0, 10), 7)}${wall.slice(10)}`)
}

export function ShiftsPage() {
  const [params, setParams] = useSearchParams()
  const today = todayLocal()
  const week = startOfWeek(/^\d{4}-\d{2}-\d{2}$/.test(params.get('week') ?? '') ? params.get('week')! : today)
  const days = weekDays(week)
  const setWeek = (next: string) => setParams(next === startOfWeek(today) ? {} : { week: next }, { replace: true })

  const employees = useEmployees('employee')
  const shifts = useWeekShifts(week)
  const [draft, setDraft] = useState<ShiftDraft | null>(null)
  const queryClient = useQueryClient()

  const byCell = useMemo(() => {
    const map = new Map<string, ShiftDto[]>()
    for (const shift of shifts.data ?? []) {
      const key = `${shift.userId}|${toLocalDate(shift.plannedStart)}`
      map.set(key, [...(map.get(key) ?? []), shift])
    }
    return map
  }, [shifts.data])

  const locations = useMemo(
    () => [...new Set((shifts.data ?? []).map((s) => s.location))].sort(),
    [shifts.data],
  )

  const copyLastWeek = useMutation({
    mutationFn: async () => {
      const previous = await api.get<ShiftDto[]>('/shifts', { week: addDays(week, -7), status: 'scheduled' })
      let created = 0
      const conflicts: string[] = []
      for (const shift of previous) {
        try {
          await api.post('/shifts', {
            userId: shift.userId,
            plannedStart: plusWeek(shift.plannedStart),
            plannedEnd: plusWeek(shift.plannedEnd),
            location: shift.location,
            notes: shift.notes,
          })
          created += 1
        } catch (error) {
          if (error instanceof ApiError && error.statusCode === 409) conflicts.push(shift.id)
          else throw error
        }
      }
      return { created, skipped: conflicts.length, total: previous.length }
    },
    onSuccess: ({ created, skipped, total }) => {
      if (total === 0) toast.info('Last week has no scheduled shifts to copy')
      else toast.success(`${created} shift${created === 1 ? '' : 's'} copied`, skipped ? { description: `${skipped} skipped — already planned` } : undefined)
    },
    onError: (error) => toast.error(errorMessage(error)),
    // also after a failure part-way through: the shifts created so far must show up
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: keys.shifts() })
      void queryClient.invalidateQueries({ queryKey: keys.kpis })
    },
  })

  const loading = employees.isPending || shifts.isPending
  const error = employees.error ?? shifts.error
  const weekLabel = `${formatLocalDate(days[0]!, { day: 'numeric', month: 'short' })} – ${formatLocalDate(days[6]!, { day: 'numeric', month: 'short', year: 'numeric' })}`
  const plannedTotal = (shifts.data ?? []).filter((s) => s.status === 'scheduled').reduce((t, s) => t + s.plannedMinutes, 0)

  return (
    <>
      <PageHeader
        title="Shift planner"
        description={shifts.data ? `${shifts.data.filter((s) => s.status === 'scheduled').length} shifts · ${formatDuration(plannedTotal)} planned this week` : 'Plan the week for your team.'}
        actions={
          <>
            <Button variant="secondary" icon={<Copy className="size-4" />} loading={copyLastWeek.isPending} onClick={() => copyLastWeek.mutate()}>
              Copy last week
            </Button>
            <Button icon={<Plus className="size-4" />} onClick={() => setDraft({ mode: 'create', userId: '', date: days.includes(today) ? today : week })}>
              New shift
            </Button>
          </>
        }
      />

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
          <div className="flex items-center gap-1">
            <Button size="icon" variant="ghost" aria-label="Previous week" onClick={() => setWeek(addDays(week, -7))}>
              <ChevronLeft className="size-4" />
            </Button>
            <Button size="icon" variant="ghost" aria-label="Next week" onClick={() => setWeek(addDays(week, 7))}>
              <ChevronRight className="size-4" />
            </Button>
            <h2 className="ml-1 text-sm font-semibold">{weekLabel}</h2>
          </div>
          <Button size="sm" variant="secondary" disabled={week === startOfWeek(today)} onClick={() => setWeek(startOfWeek(today))}>
            This week
          </Button>
        </div>

        {error ? (
          <ErrorState message={errorMessage(error)} onRetry={() => void Promise.all([employees.refetch(), shifts.refetch()])} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] table-fixed border-collapse text-sm">
              <thead>
                <tr className="border-b border-border bg-surface-2/60 text-xs text-muted">
                  <th className="sticky left-0 z-10 w-48 bg-surface-2 px-4 py-2.5 text-left font-medium">Employee</th>
                  {days.map((day) => (
                    <th key={day} className={cn('px-2 py-2.5 text-left font-medium', day === today && 'text-primary-600 dark:text-primary-300')}>
                      <span className="block">{formatLocalDate(day, { weekday: 'short' })}</span>
                      <span className={cn('text-base font-semibold', day === today ? '' : 'text-fg')}>{formatLocalDate(day, { day: 'numeric' })}</span>
                    </th>
                  ))}
                  <th className="w-20 px-3 py-2.5 text-right font-medium">Planned</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {loading
                  ? Array.from({ length: 5 }, (_, i) => (
                      <tr key={i}>
                        <td className="sticky left-0 bg-surface px-4 py-3">
                          <div className="flex items-center gap-2">
                            <Skeleton className="size-7 rounded-full" />
                            <Skeleton className="h-3.5 w-24" />
                          </div>
                        </td>
                        {Array.from({ length: 7 }, (__, j) => (
                          <td key={j} className="p-1.5">
                            {(i + j) % 3 !== 0 && <Skeleton className="h-14 w-full rounded-lg" />}
                          </td>
                        ))}
                        <td className="px-3">
                          <Skeleton className="ml-auto h-3.5 w-10" />
                        </td>
                      </tr>
                    ))
                  : employees.data!.map((employee) => {
                      const planned = days.reduce(
                        (t, day) =>
                          t + (byCell.get(`${employee.id}|${day}`) ?? []).filter((s) => s.status === 'scheduled').reduce((a, s) => a + s.plannedMinutes, 0),
                        0,
                      )
                      return (
                        <tr key={employee.id} className="align-top">
                          <td className="sticky left-0 z-10 bg-surface px-4 py-3">
                            <div className="flex items-center gap-2.5">
                              <Avatar name={employee.fullName} url={employee.avatarUrl} size="sm" />
                              <div className="min-w-0">
                                <p className="truncate font-medium">{employee.fullName}</p>
                                <p className="text-[11px] text-muted">{employee.weeklyTargetHours} h / week</p>
                              </div>
                            </div>
                          </td>
                          {days.map((day) => {
                            const cell = byCell.get(`${employee.id}|${day}`) ?? []
                            return (
                              <td key={day} className={cn('p-1.5', day === today && 'bg-primary-500/[0.03]')}>
                                <div className="flex min-h-14 flex-col gap-1">
                                  {cell.map((shift) => (
                                    <button
                                      key={shift.id}
                                      onClick={() => setDraft({ mode: 'edit', shift })}
                                      className={cn(
                                        'w-full rounded-lg border px-2 py-1.5 text-left text-xs transition-colors',
                                        shift.status === 'cancelled'
                                          ? 'border-dashed border-border text-muted line-through opacity-70 hover:opacity-100'
                                          : 'border-primary-500/25 bg-primary-500/10 text-primary-800 hover:bg-primary-500/15 dark:text-primary-100',
                                      )}
                                      title={shift.notes ?? undefined}
                                    >
                                      <span className="block font-semibold tabular-nums">
                                        {formatTime(shift.plannedStart)}–{formatTime(shift.plannedEnd)}
                                      </span>
                                      <span className="mt-0.5 flex items-center gap-1 truncate opacity-80">
                                        <MapPin className="size-3 shrink-0" />
                                        <span className="truncate">{shift.location}</span>
                                      </span>
                                    </button>
                                  ))}
                                  <button
                                    onClick={() => setDraft({ mode: 'create', userId: employee.id, date: day })}
                                    aria-label={`Add shift for ${employee.fullName} on ${day}`}
                                    className={cn(
                                      'flex flex-1 items-center justify-center rounded-lg border border-dashed border-transparent text-muted transition-colors',
                                      'hover:border-primary-300 hover:bg-primary-500/5 hover:text-primary-600 focus-visible:border-primary-300',
                                      cell.length ? 'min-h-6 opacity-0 hover:opacity-100 focus-visible:opacity-100' : 'min-h-14',
                                    )}
                                  >
                                    <Plus className="size-3.5" />
                                  </button>
                                </div>
                              </td>
                            )
                          })}
                          <td className="px-3 py-3 text-right text-xs font-medium tabular-nums">{formatDuration(planned)}</td>
                        </tr>
                      )
                    })}
              </tbody>
            </table>
            {!loading && employees.data?.length === 0 && (
              <EmptyState icon={<CalendarDays />} title="No employees yet" description="Employees appear here after they register in the mobile app." />
            )}
          </div>
        )}
      </Card>

      <ShiftModal draft={draft} employees={employees.data ?? []} locations={locations} onClose={() => setDraft(null)} />
    </>
  )
}
