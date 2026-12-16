interface TooltipItem {
  name?: string | number
  value?: number | string | (number | string)[]
  color?: string
}

/** Theme-aware tooltip; recharts injects active/payload/label. */
export function ChartTooltip({
  active,
  payload,
  label,
  unit = '',
}: {
  active?: boolean
  payload?: readonly TooltipItem[]
  label?: string | number
  unit?: string
}) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-lg border border-border bg-surface px-3 py-2 text-xs shadow-pop">
      <p className="mb-1 font-semibold text-fg">{label}</p>
      {payload.map((item) => (
        <p key={String(item.name)} className="flex items-center gap-2 text-muted">
          <span className="size-2 rounded-full" style={{ background: item.color }} />
          {item.name}
          <span className="ml-auto pl-3 font-medium text-fg tabular-nums">
            {String(item.value)}
            {unit}
          </span>
        </p>
      ))}
    </div>
  )
}
