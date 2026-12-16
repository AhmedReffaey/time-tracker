import { useTheme } from '@/hooks/useAuth'

export function useChartColors() {
  const { resolved } = useTheme()
  const dark = resolved === 'dark'
  return {
    primary: '#5b5bd6',
    primarySoft: dark ? '#3e3c9e' : '#c7c9fd',
    warning: '#f59e0b',
    danger: '#e5484d',
    success: '#16a34a',
    muted: dark ? '#8b93a8' : '#64748b',
    grid: dark ? '#262b3b' : '#e3e6ee',
    cursor: dark ? 'rgba(129,131,236,0.08)' : 'rgba(91,91,214,0.06)',
  }
}
