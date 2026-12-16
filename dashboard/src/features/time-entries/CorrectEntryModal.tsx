import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { Field, Input, Textarea } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Overlay'
import { Avatar } from '@/components/ui/States'
import { formatFullDate, formatTime } from '@/lib/format'
import type { TimeEntryDto } from '@/lib/types'
import { companyZone, toWallTime, wallTimeToIso } from '@/lib/tz'
import { useCorrectEntry } from './mutations'

export function CorrectEntryModal({ entry, onClose }: { entry: TimeEntryDto | null; onClose: () => void }) {
  return entry ? <CorrectEntryForm key={entry.id} entry={entry} onClose={onClose} /> : null
}

function CorrectEntryForm({ entry, onClose }: { entry: TimeEntryDto; onClose: () => void }) {
  const initialIn = toWallTime(entry.clockIn)
  const initialOut = entry.clockOut ? toWallTime(entry.clockOut) : ''
  const [clockIn, setClockIn] = useState(initialIn)
  const [clockOut, setClockOut] = useState(initialOut)
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const correct = useCorrectEntry()

  const [maxWall] = useState(() => toWallTime(new Date()))

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (note.trim().length < 3) return setError('Please explain the correction (at least 3 characters).')
    if (!clockIn) return setError('Clock-in is required.')
    if (entry.clockOut && !clockOut) return setError('Clock-out cannot be removed from a closed entry.')
    if (clockOut && clockOut <= clockIn) return setError('Clock-out must be after clock-in.')
    if (clockIn > maxWall || (clockOut && clockOut > maxWall)) return setError('Times cannot be in the future.')
    if (clockIn === initialIn && clockOut === initialOut) return setError('Change at least one time.')

    correct.mutate(
      {
        id: entry.id,
        ...(clockIn !== initialIn ? { clockIn: wallTimeToIso(clockIn) } : {}),
        ...(clockOut && clockOut !== initialOut ? { clockOut: wallTimeToIso(clockOut) } : {}),
        note: note.trim(),
      },
      { onSuccess: onClose },
    )
  }

  const name = entry.employee?.fullName ?? 'Employee'

  return (
    <Modal
      open
      onClose={onClose}
      title="Correct time entry"
      description={`Times are in the company time zone (${companyZone}). The note is stored with the entry.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="correct-entry" loading={correct.isPending}>
            Save correction
          </Button>
        </>
      }
    >
      <form id="correct-entry" onSubmit={onSubmit} className="space-y-4" noValidate>
        <div className="flex items-center gap-3 rounded-lg bg-surface-2 p-3">
          <Avatar name={name} url={entry.employee?.avatarUrl} size="sm" />
          <div className="text-sm">
            <p className="font-medium">{name}</p>
            <p className="text-xs text-muted">
              {formatFullDate(entry.clockIn)} · recorded {formatTime(entry.clockIn)} – {entry.clockOut ? formatTime(entry.clockOut) : 'still running'}
            </p>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Clock in" htmlFor="clock-in">
            <Input id="clock-in" type="datetime-local" value={clockIn} max={maxWall} onChange={(e) => setClockIn(e.target.value)} required />
          </Field>
          <Field label="Clock out" htmlFor="clock-out" hint={!entry.clockOut ? 'Set to close a forgotten entry' : undefined}>
            <Input id="clock-out" type="datetime-local" value={clockOut} max={maxWall} onChange={(e) => setClockOut(e.target.value)} />
          </Field>
        </div>
        <Field label="Correction note (required)" htmlFor="note" error={error}>
          <Textarea
            id="note"
            placeholder="e.g. Forgot to clock out — confirmed with team lead"
            value={note}
            maxLength={500}
            onChange={(e) => setNote(e.target.value)}
            aria-invalid={!!error && note.trim().length < 3}
          />
        </Field>
      </form>
    </Modal>
  )
}
