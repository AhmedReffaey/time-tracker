import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Ban, RotateCcw } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select, Textarea } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Overlay'
import { api, errorMessage } from '@/lib/api'
import { formatDuration } from '@/lib/format'
import { keys } from '@/lib/queries'
import type { ProfileDto, ShiftDto } from '@/lib/types'
import { addDays, companyZone, toLocalDate, toWallClock, wallTimeToIso } from '@/lib/tz'

export type ShiftDraft = { mode: 'create'; userId: string; date: string } | { mode: 'edit'; shift: ShiftDto }

function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number) as [number, number]
  return h * 60 + m
}

export function ShiftModal({
  draft,
  employees,
  locations,
  onClose,
}: {
  draft: ShiftDraft | null
  employees: ProfileDto[]
  locations: string[]
  onClose: () => void
}) {
  if (!draft) return null
  const key = draft.mode === 'edit' ? draft.shift.id : `${draft.userId}-${draft.date}`
  return <ShiftForm key={key} draft={draft} employees={employees} locations={locations} onClose={onClose} />
}

function ShiftForm({
  draft,
  employees,
  locations,
  onClose,
}: {
  draft: ShiftDraft
  employees: ProfileDto[]
  locations: string[]
  onClose: () => void
}) {
  const editing = draft.mode === 'edit' ? draft.shift : null
  const [userId, setUserId] = useState(editing?.userId ?? (draft.mode === 'create' ? draft.userId : ''))
  const [date, setDate] = useState(editing ? toLocalDate(editing.plannedStart) : draft.mode === 'create' ? draft.date : '')
  const [start, setStart] = useState(editing ? toWallClock(editing.plannedStart) : '09:00')
  const [end, setEnd] = useState(editing ? toWallClock(editing.plannedEnd) : '17:30')
  const [location, setLocation] = useState(editing?.location ?? locations[0] ?? '')
  const [notes, setNotes] = useState(editing?.notes ?? '')
  const [error, setError] = useState<string | null>(null)
  const queryClient = useQueryClient()

  const overnight = !!start && !!end && minutesOf(end) <= minutesOf(start)
  const length = start && end ? (minutesOf(end) - minutesOf(start) + (overnight ? 1440 : 0)) : 0

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: keys.shifts() })
    void queryClient.invalidateQueries({ queryKey: keys.kpis })
  }

  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      editing ? api.patch<ShiftDto>(`/shifts/${editing.id}`, body) : api.post<ShiftDto>('/shifts', body),
    onSuccess: (shift) => {
      toast.success(editing ? 'Shift updated' : `Shift planned for ${shift.employee?.fullName ?? 'employee'}`)
      invalidate()
      onClose()
    },
    onError: (err) => toast.error(errorMessage(err)),
  })

  const setStatus = useMutation({
    mutationFn: (status: 'scheduled' | 'cancelled') => api.patch<ShiftDto>(`/shifts/${editing!.id}`, { status }),
    onSuccess: (shift) => {
      toast.success(shift.status === 'cancelled' ? 'Shift cancelled' : 'Shift restored')
      invalidate()
      onClose()
    },
    onError: (err) => toast.error(errorMessage(err)),
  })

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (!userId) return setError('Select an employee.')
    if (!date || !start || !end) return setError('Date, start and end are required.')
    if (length > 16 * 60) return setError('A shift can be at most 16 hours long.')
    if (!location.trim()) return setError('Location is required.')

    const plannedStart = wallTimeToIso(`${date}T${start}`)
    const plannedEnd = wallTimeToIso(`${overnight ? addDays(date, 1) : date}T${end}`)
    const body = {
      plannedStart,
      plannedEnd,
      location: location.trim(),
      notes: notes.trim() || null,
    }
    save.mutate(editing ? body : { ...body, userId })
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={editing ? 'Edit shift' : 'Plan a shift'}
      description={`Times in ${companyZone}.`}
      footer={
        <>
          {editing &&
            (editing.status === 'scheduled' ? (
              <Button
                variant="ghost"
                className="mr-auto text-danger hover:text-danger"
                icon={<Ban className="size-4" />}
                loading={setStatus.isPending}
                onClick={() => setStatus.mutate('cancelled')}
              >
                Cancel shift
              </Button>
            ) : (
              <Button
                variant="ghost"
                className="mr-auto"
                icon={<RotateCcw className="size-4" />}
                loading={setStatus.isPending}
                onClick={() => setStatus.mutate('scheduled')}
              >
                Restore shift
              </Button>
            ))}
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button type="submit" form="shift-form" loading={save.isPending}>
            {editing ? 'Save changes' : 'Create shift'}
          </Button>
        </>
      }
    >
      <form id="shift-form" onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field label="Employee" htmlFor="s-employee">
          <Select id="s-employee" value={userId} disabled={!!editing} onChange={(e) => setUserId(e.target.value)}>
            <option value="" disabled>
              Select an employee
            </option>
            {employees.map((p) => (
              <option key={p.id} value={p.id}>
                {p.fullName}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Date" htmlFor="s-date">
            <Input id="s-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Start" htmlFor="s-start">
            <Input id="s-start" type="time" step={300} value={start} onChange={(e) => setStart(e.target.value)} />
          </Field>
          <Field label="End" htmlFor="s-end" hint={overnight ? 'Ends next day' : undefined}>
            <Input id="s-end" type="time" step={300} value={end} onChange={(e) => setEnd(e.target.value)} />
          </Field>
        </div>
        {length > 0 && (
          <p className="-mt-1 text-xs text-muted">
            Shift length <span className="font-medium text-fg">{formatDuration(length)}</span>
          </p>
        )}
        <Field label="Location" htmlFor="s-location">
          <Input id="s-location" list="shift-locations" value={location} maxLength={120} onChange={(e) => setLocation(e.target.value)} placeholder="e.g. Cairo HQ · Floor 3" />
          <datalist id="shift-locations">
            {locations.map((l) => (
              <option key={l} value={l} />
            ))}
          </datalist>
        </Field>
        <Field label="Notes (optional)" htmlFor="s-notes" error={error}>
          <Textarea id="s-notes" className="min-h-16" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </form>
    </Modal>
  )
}
