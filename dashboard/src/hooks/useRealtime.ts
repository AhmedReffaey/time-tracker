import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { keys } from '@/lib/queries'
import { supabase } from '@/lib/supabase'

let channelSeq = 0

export type LiveStatus = 'connecting' | 'live' | 'offline'

/**
 * Subscribes to INSERT/UPDATE/DELETE on time_entries and breaks via Supabase
 * Realtime (RLS-filtered: only staff receive other people's rows) and
 * invalidates the affected queries. Events are debounced so a clock-out that
 * also closes a break triggers one refetch.
 */
export function useClockRealtime(): LiveStatus {
  const queryClient = useQueryClient()
  const [status, setStatus] = useState<LiveStatus>('connecting')

  useEffect(() => {
    let timer: number | undefined
    const refresh = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: keys.clockedIn })
        void queryClient.invalidateQueries({ queryKey: keys.kpis })
        void queryClient.invalidateQueries({ queryKey: keys.entries() })
      }, 400)
    }

    // unique topic per mount: supabase.channel() returns an existing channel with the
    // same topic, so remounting while the previous one is still leaving would reuse a
    // closing channel (no events, status stuck on "connecting")
    const channel = supabase
      .channel(`admin-clock-board-${++channelSeq}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'time_entries' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'breaks' }, refresh)
      .subscribe((state) => {
        if (state === 'SUBSCRIBED') setStatus('live')
        else if (state === 'CHANNEL_ERROR' || state === 'TIMED_OUT' || state === 'CLOSED') setStatus('offline')
      })

    return () => {
      window.clearTimeout(timer)
      void supabase.removeChannel(channel)
    }
  }, [queryClient])

  return status
}
