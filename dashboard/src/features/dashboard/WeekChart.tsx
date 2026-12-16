import { ChartColumn } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card, CardHeader } from '@/components/ui/Card'
import { EmptyState, Skeleton } from '@/components/ui/States'
import { ChartTooltip } from '@/components/ui/chart'
import { useChartColors } from '@/hooks/useChartColors'
import { cn } from '@/lib/cn'
import { minutesToHours } from '@/lib/format'
import type { KpiDto } from '@/lib/types'

export function WeekChart({
  data,
  loading,
  className,
}: {
  data: KpiDto['dailyThisWeek'] | undefined
  loading: boolean
  className?: string
}) {
  const colors = useChartColors()
  const rows = (data ?? []).map((d) => ({
    label: d.label,
    Regular: minutesToHours(d.workedMinutes - d.overtimeMinutes),
    Overtime: minutesToHours(d.overtimeMinutes),
  }))
  const empty = rows.every((r) => r.Regular === 0 && r.Overtime === 0)

  return (
    <Card className={cn('flex flex-col', className)}>
      <CardHeader title="Hours this week" description="Net worked hours per day, overtime highlighted" />
      <div className="h-72 flex-1 p-4">
        {loading ? (
          <Skeleton className="h-full w-full" />
        ) : empty ? (
          <EmptyState icon={<ChartColumn />} title="No hours yet this week" />
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} margin={{ top: 8, right: 4, left: -20, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={colors.grid} />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: colors.muted, fontSize: 12 }} />
              <YAxis tickLine={false} axisLine={false} tick={{ fill: colors.muted, fontSize: 12 }} unit="h" />
              <Tooltip cursor={{ fill: colors.cursor }} content={<ChartTooltip unit="h" />} />
              <Bar dataKey="Regular" stackId="h" fill={colors.primary} maxBarSize={36} />
              <Bar dataKey="Overtime" stackId="h" fill={colors.warning} radius={[4, 4, 0, 0]} maxBarSize={36} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </Card>
  )
}
