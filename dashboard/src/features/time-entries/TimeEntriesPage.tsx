import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Check, CheckCheck, ChevronLeft, ChevronRight, Clock, Pencil, RotateCcw, TriangleAlert } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { Badge, StatusBadge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Checkbox, Field, Input, Segmented, Select } from '@/components/ui/Field'
import { PageHeader } from '@/components/ui/PageHeader'
import { Avatar, EmptyState, ErrorState, Skeleton } from '@/components/ui/States'
import { api, errorMessage } from '@/lib/api'
import { cn } from '@/lib/cn'
import { formatDate, formatDuration, formatTime } from '@/lib/format'
import { keys, useEmployees } from '@/lib/queries'
import type { EntryStatus, Paginated, TimeEntryDto } from '@/lib/types'
import { CorrectEntryModal } from './CorrectEntryModal'
import { EntryDrawer } from './EntryDrawer'
import { useApproveEntry, useBulkApprove } from './mutations'

type StatusFilter = EntryStatus | 'all'
const PAGE_SIZES = [20, 50, 100]

const canApprove = (e: TimeEntryDto) => !!e.clockOut && e.status !== 'approved'

export function TimeEntriesPage() {
  const [params, setParams] = useSearchParams()
  const filters = {
    userId: params.get('userId') ?? '',
    status: (params.get('status') ?? 'all') as StatusFilter,
    from: params.get('from') ?? '',
    to: params.get('to') ?? '',
    page: Math.max(1, Number(params.get('page') ?? 1) || 1),
    pageSize: PAGE_SIZES.includes(Number(params.get('pageSize'))) ? Number(params.get('pageSize')) : 20,
  }

  const update = (patch: Partial<Record<keyof typeof filters, string | number>>) => {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(patch)) {
      if (value === '' || value === 'all' || value === undefined) next.delete(key)
      else next.set(key, String(value))
    }
    if (!('page' in patch)) next.delete('page')
    setParams(next, { replace: true })
  }

  // one date → that day; two → range
  const dateQuery =
    filters.from && filters.to
      ? { from: filters.from <= filters.to ? filters.from : filters.to, to: filters.from <= filters.to ? filters.to : filters.from }
      : filters.from || filters.to
        ? { date: filters.from || filters.to }
        : {}

  const query = {
    userId: filters.userId || undefined,
    status: filters.status === 'all' ? undefined : filters.status,
    page: filters.page,
    pageSize: filters.pageSize,
    ...dateQuery,
  }

  const employees = useEmployees()
  const entries = useQuery({
    queryKey: keys.entries(query),
    queryFn: () => api.get<Paginated<TimeEntryDto>>('/time-entries', query),
    placeholderData: keepPreviousData,
  })

  // page beyond the last one (stale link, or the last page emptied by approvals) → jump to the last page
  const totalPages = entries.isPlaceholderData ? undefined : entries.data?.pagination.totalPages
  useEffect(() => {
    if (!totalPages || filters.page <= totalPages) return
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (totalPages > 1) next.set('page', String(totalPages))
        else next.delete('page')
        return next
      },
      { replace: true },
    )
  }, [totalPages, filters.page, setParams])

  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [openId, setOpenId] = useState<string | null>(null)
  const [correcting, setCorrecting] = useState<TimeEntryDto | null>(null)
  const approve = useApproveEntry()
  const bulk = useBulkApprove()

  const rows = useMemo(() => entries.data?.data ?? [], [entries.data])
  const selectable = rows.filter(canApprove)
  const selectedOnPage = selectable.filter((e) => selected.has(e.id))
  const allSelected = selectable.length > 0 && selectedOnPage.length === selectable.length

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const hasFilters = !!(filters.userId || filters.status !== 'all' || filters.from || filters.to)
  const pagination = entries.data?.pagination

  return (
    <>
      <PageHeader title="Time entries" description="Review, correct and approve recorded working time." />

      {/* filters */}
      <Card className="mb-4 p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.2fr_1fr_1fr_auto] lg:items-end">
          <Field label="Employee" htmlFor="f-employee">
            <Select id="f-employee" value={filters.userId} onChange={(e) => update({ userId: e.target.value })}>
              <option value="">All employees</option>
              {employees.data?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName}
                  {p.role !== 'employee' ? ` (${p.role})` : ''}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="From (or single day)" htmlFor="f-from">
            <Input id="f-from" type="date" value={filters.from} onChange={(e) => update({ from: e.target.value })} />
          </Field>
          <Field label="To" htmlFor="f-to">
            <Input id="f-to" type="date" value={filters.to} min={filters.from || undefined} onChange={(e) => update({ to: e.target.value })} />
          </Field>
          <Button
            variant="ghost"
            icon={<RotateCcw className="size-4" />}
            disabled={!hasFilters}
            onClick={() => setParams(new URLSearchParams(), { replace: true })}
          >
            Reset
          </Button>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <Segmented<StatusFilter>
            label="Status"
            value={filters.status}
            onChange={(status) => update({ status })}
            options={[
              { value: 'all', label: 'All' },
              { value: 'pending', label: 'Pending' },
              { value: 'corrected', label: 'Corrected' },
              { value: 'approved', label: 'Approved' },
            ]}
          />
          {selectedOnPage.length > 0 && (
            <div className="flex animate-pop-in items-center gap-3 rounded-lg bg-primary-500/10 py-1 pr-1 pl-3 text-sm">
              <span className="font-medium text-primary-700 dark:text-primary-200">{selectedOnPage.length} selected</span>
              <Button
                size="sm"
                variant="success"
                icon={<CheckCheck className="size-3.5" />}
                loading={bulk.isPending}
                onClick={() =>
                  bulk.mutate(
                    selectedOnPage.map((e) => e.id),
                    { onSuccess: () => setSelected(new Set()) },
                  )
                }
              >
                Approve selected
              </Button>
            </div>
          )}
        </div>
      </Card>

      {/* table */}
      <Card className="overflow-hidden">
        {entries.isError ? (
          <ErrorState message={errorMessage(entries.error)} onRetry={() => void entries.refetch()} />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px] text-sm">
                <thead className="border-b border-border bg-surface-2/60 text-left text-xs font-medium text-muted">
                  <tr>
                    <th className="w-10 py-3 pl-5">
                      <Checkbox
                        aria-label="Select all approvable entries on this page"
                        checked={allSelected}
                        disabled={selectable.length === 0}
                        onChange={() =>
                          setSelected((prev) => {
                            const next = new Set(prev)
                            for (const e of selectable) {
                              if (allSelected) next.delete(e.id)
                              else next.add(e.id)
                            }
                            return next
                          })
                        }
                      />
                    </th>
                    <th className="px-3 py-3">Employee</th>
                    <th className="px-3 py-3">Date</th>
                    <th className="px-3 py-3">In – Out</th>
                    <th className="px-3 py-3 text-right">Break</th>
                    <th className="px-3 py-3 text-right">Worked</th>
                    <th className="px-3 py-3 text-right">Overtime</th>
                    <th className="px-3 py-3">Flags</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="py-3 pr-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className={cn('divide-y divide-border', entries.isPlaceholderData && 'opacity-60 transition-opacity')}>
                  {entries.isPending
                    ? Array.from({ length: 8 }, (_, i) => (
                        <tr key={i}>
                          <td className="py-3.5 pl-5">
                            <Skeleton className="size-4" />
                          </td>
                          <td className="px-3 py-3.5">
                            <div className="flex items-center gap-2.5">
                              <Skeleton className="size-7 rounded-full" />
                              <Skeleton className="h-3.5 w-28" />
                            </div>
                          </td>
                          {Array.from({ length: 7 }, (__, j) => (
                            <td key={j} className="px-3 py-3.5">
                              <Skeleton className="h-3.5 w-14" />
                            </td>
                          ))}
                          <td className="py-3.5 pr-5">
                            <Skeleton className="ml-auto h-7 w-24" />
                          </td>
                        </tr>
                      ))
                    : rows.map((e) => (
                        <tr
                          key={e.id}
                          onClick={() => setOpenId(e.id)}
                          className={cn('cursor-pointer transition-colors hover:bg-surface-2/60', selected.has(e.id) && 'bg-primary-500/5')}
                        >
                          <td className="py-3 pl-5" onClick={(ev) => ev.stopPropagation()}>
                            <Checkbox
                              aria-label={`Select entry of ${e.employee?.fullName}`}
                              checked={selected.has(e.id)}
                              disabled={!canApprove(e)}
                              onChange={() => toggle(e.id)}
                            />
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex items-center gap-2.5">
                              <Avatar name={e.employee?.fullName ?? '?'} url={e.employee?.avatarUrl} size="sm" />
                              <span className="truncate font-medium">{e.employee?.fullName}</span>
                            </div>
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap text-muted">{formatDate(e.clockIn)}</td>
                          <td className="px-3 py-3 whitespace-nowrap tabular-nums">
                            {formatTime(e.clockIn)} – {e.clockOut ? formatTime(e.clockOut) : <Badge tone="success">running</Badge>}
                          </td>
                          <td className="px-3 py-3 text-right text-muted tabular-nums">{formatDuration(e.metrics.breakMinutes)}</td>
                          <td className="px-3 py-3 text-right font-medium tabular-nums">{formatDuration(e.metrics.workedMinutes)}</td>
                          <td
                            className={cn(
                              'px-3 py-3 text-right tabular-nums',
                              e.metrics.overtimeMinutes > 0 ? 'font-medium text-amber-600 dark:text-amber-300' : 'text-muted',
                            )}
                          >
                            {e.metrics.overtimeMinutes > 0 ? `+${formatDuration(e.metrics.overtimeMinutes)}` : '—'}
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex gap-1">
                              {e.metrics.isLate && (
                                <Badge tone="danger" title={`${e.metrics.lateMinutes} minutes after the planned start`}>
                                  Late
                                </Badge>
                              )}
                              {e.breakViolation && (
                                <Badge tone="warning" icon={<TriangleAlert />} title={`${e.breakDeficitMinutes} min break deducted`}>
                                  Break
                                </Badge>
                              )}
                              {!e.metrics.isLate && !e.breakViolation && <span className="text-muted">—</span>}
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <StatusBadge status={e.status} />
                          </td>
                          <td className="py-3 pr-5" onClick={(ev) => ev.stopPropagation()}>
                            <div className="flex justify-end gap-1.5">
                              <Button size="sm" variant="secondary" icon={<Pencil className="size-3.5" />} onClick={() => setCorrecting(e)}>
                                Correct
                              </Button>
                              {canApprove(e) && (
                                <Button
                                  size="sm"
                                  variant="success"
                                  icon={<Check className="size-3.5" />}
                                  loading={approve.isPending && approve.variables === e.id}
                                  onClick={() => approve.mutate(e.id)}
                                >
                                  Approve
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                </tbody>
              </table>
            </div>

            {!entries.isPending && rows.length === 0 && (
              <EmptyState
                icon={<Clock />}
                title="No time entries found"
                description={hasFilters ? 'Try other filters or reset them.' : 'Entries appear once employees clock in.'}
              />
            )}

            {pagination && pagination.total > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3 text-sm">
                <p className="text-muted">
                  Showing{' '}
                  <span className="font-medium text-fg">
                    {(pagination.page - 1) * pagination.pageSize + 1}–{Math.min(pagination.page * pagination.pageSize, pagination.total)}
                  </span>{' '}
                  of <span className="font-medium text-fg">{pagination.total}</span>
                </p>
                <div className="flex items-center gap-2">
                  <Select
                    aria-label="Rows per page"
                    className="h-8 w-auto text-xs"
                    value={filters.pageSize}
                    onChange={(e) => update({ pageSize: Number(e.target.value) })}
                  >
                    {PAGE_SIZES.map((size) => (
                      <option key={size} value={size}>
                        {size} / page
                      </option>
                    ))}
                  </Select>
                  <Button
                    size="icon"
                    variant="secondary"
                    aria-label="Previous page"
                    disabled={pagination.page <= 1}
                    onClick={() => update({ page: pagination.page - 1 })}
                  >
                    <ChevronLeft className="size-4" />
                  </Button>
                  <span className="min-w-16 text-center text-xs text-muted tabular-nums">
                    {pagination.page} / {pagination.totalPages}
                  </span>
                  <Button
                    size="icon"
                    variant="secondary"
                    aria-label="Next page"
                    disabled={pagination.page >= pagination.totalPages}
                    onClick={() => update({ page: pagination.page + 1 })}
                  >
                    <ChevronRight className="size-4" />
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </Card>

      <EntryDrawer entryId={openId} onClose={() => setOpenId(null)} onCorrect={(entry) => setCorrecting(entry)} />
      <CorrectEntryModal entry={correcting} onClose={() => setCorrecting(null)} />
    </>
  )
}
