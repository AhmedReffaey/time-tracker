import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api, errorMessage } from '@/lib/api'
import { keys } from '@/lib/queries'
import type { BulkApproveResult, TimeEntryDto } from '@/lib/types'

function useInvalidateEntries() {
  const queryClient = useQueryClient()
  return () => {
    void queryClient.invalidateQueries({ queryKey: keys.entries() })
    void queryClient.invalidateQueries({ queryKey: ['time-entry'] })
    void queryClient.invalidateQueries({ queryKey: keys.kpis })
    void queryClient.invalidateQueries({ queryKey: keys.report() })
  }
}

export function useApproveEntry() {
  const invalidate = useInvalidateEntries()
  return useMutation({
    mutationFn: (id: string) => api.patch<TimeEntryDto>(`/time-entries/${id}/approve`),
    onSuccess: (entry) => {
      toast.success(`Entry of ${entry.employee?.fullName ?? 'employee'} approved`)
      invalidate()
    },
    onError: (error) => toast.error(errorMessage(error)),
  })
}

export function useBulkApprove() {
  const invalidate = useInvalidateEntries()
  return useMutation({
    mutationFn: (ids: string[]) => api.post<BulkApproveResult>('/time-entries/approve', { ids }),
    onSuccess: (result) => {
      if (result.approved.length) toast.success(`${result.approved.length} entr${result.approved.length === 1 ? 'y' : 'ies'} approved`)
      if (result.skipped.length) {
        toast.warning(`${result.skipped.length} skipped`, {
          description: [...new Set(result.skipped.map((s) => s.reason))].join(' · '),
        })
      }
      invalidate()
    },
    onError: (error) => toast.error(errorMessage(error)),
  })
}

export interface CorrectionInput {
  id: string
  clockIn?: string
  clockOut?: string
  note: string
}

export function useCorrectEntry() {
  const invalidate = useInvalidateEntries()
  return useMutation({
    mutationFn: ({ id, ...body }: CorrectionInput) => api.patch<TimeEntryDto>(`/time-entries/${id}`, body),
    onSuccess: (entry) => {
      toast.success(`Times of ${entry.employee?.fullName ?? 'employee'} corrected`)
      invalidate()
    },
    onError: (error) => toast.error(errorMessage(error)),
  })
}
