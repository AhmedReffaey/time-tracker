import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { AlarmClock, ChartColumn, Coffee, Download, Hourglass, TrendingUp, TriangleAlert } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { toast } from 'sonner'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader } from '@/components/ui/Card'
import { ChartTooltip } from '@/components/ui/chart'
import { useChartColors } from '@/hooks/useChartColors'
import { Field, Input, Segmented, Select } from '@/components/ui/Field'
import { PageHeader } from '@/components/ui/PageHeader'
import { Avatar, EmptyState, ErrorState, Skeleton } from '@/components/ui/States'
import { api, errorMessage, saveBlob } from '@/lib/api'
import { cn } from '@/lib/cn'
import { formatDuration, minutesToHours } from '@/lib/format'
import { keys, useEmployees } from '@/lib/queries'
import type { GroupBy, SummaryDto } from '@/lib/types'
import { addDays, endOfMonth, formatLocalDate, startOfMonth, startOfWeek, todayLocal } from '@/lib/tz'

type Preset = 'this-week' | 'last-week' | 'this-month' | 'last-4-weeks' | 'custom'

function presetRange(preset: Exclude<Preset, 'custom'>): { from: string; to: string } {
  const today = todayLocal()
  const week = startOfWeek(today)
  switch (preset) {
    case 'this-week':
      return { from: week, to: addDays(week, 6) }
    case 'last-week':
      return { from: addDays(week, -7), to: addDays(week, -1) }
    case 'this-month':
      return { from: startOfMonth(today), to: endOfMonth(today) }
    case 'last-4-weeks':
      return { from: addDays(week, -21), to: addDays(week, 6) }
  }
}

const PRESETS: { value: Preset; label: string }[] = [
  { value: 'this-week', label: 'This week' },
  { value: 'last-week', label: 'Last week' },
  { value: 'this-month', label: 'This month' },
  { value: 'last-4-weeks', label: 'Last 4 weeks' },
  { value: 'custom', label: 'Custom' },
]

function Total({ label, value, icon, tone }: { label: string; value: ReactNode; icon: ReactNode; tone: string }) {
  return (
    <Card className="flex items-center gap-3 p-4">
      <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-lg [&>svg]:size-5', tone)}>{icon}</span>
      <div className="min-w-0">
        <p className="truncate text-xs text-muted">{label}</p>
        <p className="text-lg font-semibold tabular-nums">{value}</p>
      </div>
    </Card>
  )
}

export function ReportsPage() {
  const [preset, setPreset] = useState<Preset>('last-4-weeks')
  const [custom, setCustom] = useState(() => presetRange('last-4-weeks'))
  const [groupBy, setGroupBy] = useState<GroupBy>('week')
  const [userId, setUserId] = useState('')
  const colors = useChartColors()
  const employees = useEmployees()

  const range = preset === 'custom' ? custom : presetRange(preset)
  const validRange = !!range.from && !!range.to && range.from <= range.to
  const params = { from: range.from, to: range.to, groupBy, userId: userId || undefined }

  const report = useQuery({
    queryKey: keys.report(params),
    queryFn: () => api.get<SummaryDto>('/reports/summary', params),
    enabled: validRange,
    placeholderData: keepPreviousData,
  })

  const exportCsv = useMutation({
    mutationFn: () => api.download('/reports/export', params),
    onSuccess: ({ blob, filename, storageUrl }) => {
      saveBlob(blob, filename)
      toast.success(`Downloaded ${filename}`, {
        description: storageUrl ? 'A copy was stored in Supabase Storage.' : undefined,
        action: storageUrl ? { label: 'Open copy', onClick: () => window.open(storageUrl, '_blank', 'noopener') } : undefined,
      })
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  const data = report.data
  const chartRows = (data?.periods ?? []).map((p) => ({
    label: groupBy === 'week' ? p.period.replace(/^\d{4}-/, '') : groupBy === 'day' ? formatLocalDate(p.period, { day: 'numeric', month: 'short' }) : p.label,
    Worked: minutesToHours(p.workedMinutes),
    Overtime: minutesToHours(p.overtimeMinutes),
    Planned: minutesToHours(p.plannedMinutes),
  }))

  return (
    <>
      <PageHeader
        title="Reports"
        description="Hours per day, week or month · overtime · late arrivals."
        actions={
          <Button
            icon={<Download className="size-4" />}
            loading={exportCsv.isPending}
            disabled={!validRange}
            onClick={() => exportCsv.mutate()}
          >
            Export CSV
          </Button>
        }
      />

      <Card className="mb-6 p-4">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Period" htmlFor="r-preset" className="w-44">
            <Select id="r-preset" value={preset} onChange={(e) => {
              const next = e.target.value as Preset
              if (next === 'custom') setCustom(range)
              setPreset(next)
            }}>
              {PRESETS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="From" htmlFor="r-from" className="w-40">
            <Input
              id="r-from"
              type="date"
              value={range.from}
              onChange={(e) => {
                setPreset('custom')
                setCustom({ ...range, from: e.target.value })
              }}
            />
          </Field>
          <Field label="To" htmlFor="r-to" className="w-40">
            <Input
              id="r-to"
              type="date"
              value={range.to}
              min={range.from}
              onChange={(e) => {
                setPreset('custom')
                setCustom({ ...range, to: e.target.value })
              }}
            />
          </Field>
          <Field label="Employee" htmlFor="r-employee" className="w-52">
            <Select id="r-employee" value={userId} onChange={(e) => setUserId(e.target.value)}>
              <option value="">All employees</option>
              {employees.data?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName}
                </option>
              ))}
            </Select>
          </Field>
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-muted">Group by</span>
            <Segmented<GroupBy>
              label="Group by"
              value={groupBy}
              onChange={setGroupBy}
              options={[
                { value: 'day', label: 'Day' },
                { value: 'week', label: 'Week' },
                { value: 'month', label: 'Month' },
              ]}
            />
          </div>
        </div>
        {!validRange && <p className="mt-3 text-xs text-danger">Choose a valid date range.</p>}
      </Card>

      {report.isError ? (
        <Card>
          <ErrorState message={errorMessage(report.error)} onRetry={() => void report.refetch()} />
        </Card>
      ) : (
        <div className={cn('space-y-6', report.isPlaceholderData && 'opacity-60 transition-opacity')}>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            {!data ? (
              Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-[74px] rounded-xl" />)
            ) : (
              <>
                <Total label="Worked" value={formatDuration(data.totals.workedMinutes)} icon={<Hourglass />} tone="bg-primary-500/10 text-primary-600 dark:text-primary-300" />
                <Total label="Planned" value={formatDuration(data.totals.plannedMinutes)} icon={<ChartColumn />} tone="bg-surface-2 text-muted" />
                <Total label="Overtime" value={formatDuration(data.totals.overtimeMinutes)} icon={<TrendingUp />} tone="bg-warning/12 text-amber-600 dark:text-amber-300" />
                <Total label="Late arrivals" value={data.totals.lateArrivals} icon={<AlarmClock />} tone="bg-danger/10 text-danger" />
                <Total label="Break violations" value={data.totals.breakViolations} icon={<Coffee />} tone="bg-sky-500/10 text-sky-600 dark:text-sky-300" />
              </>
            )}
          </div>

          <Card>
            <CardHeader
              title={`Hours per ${groupBy}`}
              description={data ? `${formatLocalDate(data.range.from, { day: 'numeric', month: 'short', year: 'numeric' })} – ${formatLocalDate(data.range.to, { day: 'numeric', month: 'short', year: 'numeric' })} · ${data.range.timezone}` : undefined}
            />
            <div className="h-80 p-4">
              {!data ? (
                <Skeleton className="h-full w-full" />
              ) : data.totals.entries === 0 ? (
                <EmptyState icon={<ChartColumn />} title="No time recorded in this period" />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={chartRows} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke={colors.grid} />
                    <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: colors.muted, fontSize: 12 }} minTickGap={8} />
                    <YAxis tickLine={false} axisLine={false} tick={{ fill: colors.muted, fontSize: 12 }} unit="h" />
                    <Tooltip cursor={{ fill: colors.cursor }} content={<ChartTooltip unit="h" />} />
                    <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: colors.muted }} />
                    <Bar dataKey="Worked" fill={colors.primary} radius={[4, 4, 0, 0]} maxBarSize={44} />
                    <Bar dataKey="Overtime" fill={colors.warning} radius={[4, 4, 0, 0]} maxBarSize={44} />
                    <Line dataKey="Planned" type="monotone" stroke={colors.muted} strokeDasharray="4 4" strokeWidth={2} dot={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              )}
            </div>
          </Card>

          <Card className="overflow-hidden">
            <CardHeader title="By employee" description="Worked time against the weekly target, pro-rated to the period" />
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead className="border-b border-border bg-surface-2/60 text-left text-xs font-medium text-muted">
                  <tr>
                    <th className="px-5 py-3">Employee</th>
                    <th className="px-3 py-3 text-right">Entries</th>
                    <th className="px-3 py-3">Worked vs target</th>
                    <th className="px-3 py-3 text-right">Overtime</th>
                    <th className="px-3 py-3 text-right">Late</th>
                    <th className="px-5 py-3 text-right">Break violations</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {!data
                    ? Array.from({ length: 5 }, (_, i) => (
                        <tr key={i}>
                          <td className="px-5 py-3.5" colSpan={6}>
                            <Skeleton className="h-4 w-full" />
                          </td>
                        </tr>
                      ))
                    : data.employees.map((e) => {
                        const pct = e.targetMinutes ? Math.min(100, Math.round((e.workedMinutes / e.targetMinutes) * 100)) : 0
                        return (
                          <tr key={e.userId}>
                            <td className="px-5 py-3">
                              <div className="flex items-center gap-2.5">
                                <Avatar name={e.fullName} size="sm" />
                                <div className="min-w-0">
                                  <p className="truncate font-medium">{e.fullName}</p>
                                  <p className="truncate text-xs text-muted">{e.email}</p>
                                </div>
                              </div>
                            </td>
                            <td className="px-3 py-3 text-right tabular-nums">{e.entries}</td>
                            <td className="px-3 py-3">
                              <div className="flex items-center gap-3">
                                <div className="h-2 w-28 overflow-hidden rounded-full bg-surface-2">
                                  <div
                                    className={cn('h-full rounded-full', pct >= 100 ? 'bg-success' : 'bg-primary-500')}
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                                <span className="text-xs tabular-nums">
                                  <span className="font-medium">{formatDuration(e.workedMinutes)}</span>
                                  <span className="text-muted"> / {formatDuration(e.targetMinutes)}</span>
                                </span>
                              </div>
                            </td>
                            <td className={cn('px-3 py-3 text-right tabular-nums', e.overtimeMinutes > 0 ? 'font-medium text-amber-600 dark:text-amber-300' : 'text-muted')}>
                              {e.overtimeMinutes > 0 ? `+${formatDuration(e.overtimeMinutes)}` : '—'}
                            </td>
                            <td className={cn('px-3 py-3 text-right tabular-nums', e.lateArrivals > 0 ? 'font-medium text-danger' : 'text-muted')}>
                              {e.lateArrivals}
                            </td>
                            <td className="px-5 py-3 text-right tabular-nums">
                              {e.breakViolations > 0 ? (
                                <span className="inline-flex items-center gap-1 font-medium text-amber-600 dark:text-amber-300">
                                  <TriangleAlert className="size-3.5" /> {e.breakViolations}
                                </span>
                              ) : (
                                <span className="text-muted">0</span>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                </tbody>
              </table>
              {data && data.employees.length === 0 && <EmptyState title="No employees in this report" />}
            </div>
          </Card>

          <Card className="overflow-hidden">
            <CardHeader title={`Per ${groupBy} and employee`} description="The same rows as the CSV export" />
            <div className="max-h-[480px] overflow-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead className="sticky top-0 border-b border-border bg-surface-2 text-left text-xs font-medium text-muted">
                  <tr>
                    <th className="px-5 py-3">Period</th>
                    <th className="px-3 py-3">Employee</th>
                    <th className="px-3 py-3 text-right">Worked</th>
                    <th className="px-3 py-3 text-right">Planned</th>
                    <th className="px-3 py-3 text-right">Overtime</th>
                    <th className="px-3 py-3 text-right">Breaks</th>
                    <th className="px-5 py-3 text-right">Late</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data?.rows.map((r) => (
                    <tr key={`${r.period}-${r.userId}`} className="hover:bg-surface-2/50">
                      <td className="px-5 py-2.5 whitespace-nowrap text-muted">{r.label}</td>
                      <td className="px-3 py-2.5 font-medium">{r.fullName}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{formatDuration(r.workedMinutes)}</td>
                      <td className="px-3 py-2.5 text-right text-muted tabular-nums">{formatDuration(r.plannedMinutes)}</td>
                      <td className={cn('px-3 py-2.5 text-right tabular-nums', r.overtimeMinutes > 0 && 'text-amber-600 dark:text-amber-300')}>
                        {r.overtimeMinutes > 0 ? `+${formatDuration(r.overtimeMinutes)}` : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right text-muted tabular-nums">{formatDuration(r.breakMinutes)}</td>
                      <td className={cn('px-5 py-2.5 text-right tabular-nums', r.lateArrivals > 0 ? 'text-danger' : 'text-muted')}>{r.lateArrivals}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {data && data.rows.length === 0 && <EmptyState title="Nothing to show for this period" />}
              {!data && (
                <div className="space-y-2 p-5">
                  {Array.from({ length: 6 }, (_, i) => (
                    <Skeleton key={i} className="h-4 w-full" />
                  ))}
                </div>
              )}
            </div>
          </Card>
        </div>
      )}
    </>
  )
}
