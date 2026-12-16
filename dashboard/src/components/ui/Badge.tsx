import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'
import type { EntryStatus } from '@/lib/types'

type Tone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger'

const tones: Record<Tone, string> = {
  neutral: 'bg-surface-2 text-muted ring-border',
  primary: 'bg-primary-500/10 text-primary-600 ring-primary-500/20 dark:text-primary-300',
  success: 'bg-success/10 text-success ring-success/20 dark:text-green-400',
  warning: 'bg-warning/12 text-amber-700 ring-warning/25 dark:text-amber-300',
  danger: 'bg-danger/10 text-danger ring-danger/20 dark:text-red-400',
}

export function Badge({
  tone = 'neutral',
  icon,
  children,
  className,
  title,
}: {
  tone?: Tone
  icon?: ReactNode
  children: ReactNode
  className?: string
  title?: string
}) {
  return (
    <span
      title={title}
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset',
        '[&>svg]:size-3',
        tones[tone],
        className,
      )}
    >
      {icon}
      {children}
    </span>
  )
}

const statusTone: Record<EntryStatus, Tone> = { pending: 'warning', approved: 'success', corrected: 'primary' }

export function StatusBadge({ status }: { status: EntryStatus }) {
  return (
    <Badge tone={statusTone[status]}>
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      {status[0]!.toUpperCase() + status.slice(1)}
    </Badge>
  )
}
