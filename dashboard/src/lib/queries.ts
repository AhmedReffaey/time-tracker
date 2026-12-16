import { QueryClient, useQuery } from '@tanstack/react-query'
import { api, ApiError } from './api'
import type { ProfileDto } from './types'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: true,
      retry: (count, error) => {
        // never retry client errors (401/403/404/400…)
        if (error instanceof ApiError && error.statusCode >= 400 && error.statusCode < 500) return false
        return count < 2
      },
    },
  },
})

/** Central query keys → precise invalidation after mutations / realtime events. */
export const keys = {
  me: ['me'] as const,
  employees: (role?: string) => ['employees', role ?? 'all'] as const,
  kpis: ['kpis'] as const,
  clockedIn: ['clocked-in'] as const,
  entries: (filters?: object) => (filters ? (['time-entries', filters] as const) : (['time-entries'] as const)),
  entry: (id: string) => ['time-entry', id] as const,
  shifts: (week?: string) => (week ? (['shifts', week] as const) : (['shifts'] as const)),
  report: (params?: object) => (params ? (['report', params] as const) : (['report'] as const)),
}

export function useEmployees(role?: 'employee' | 'manager' | 'admin') {
  return useQuery({
    queryKey: keys.employees(role),
    queryFn: () => api.get<ProfileDto[]>('/employees', { role }),
    staleTime: 5 * 60_000,
  })
}
