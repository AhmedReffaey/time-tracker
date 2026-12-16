import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';
import { clockApi, queryKeys } from '@/api/endpoints';
import type { ClockStatusDto } from '@/api/types';

export type ClockStatus = ClockStatusDto & {
  /** server clock − device clock, used for the live timers */
  serverOffsetMs: number;
};

/**
 * Time-clock status. The device clock may be off, so the offset to the
 * server's clock is captured with every fetch and applied to live timers.
 */
export function useClockStatus() {
  return useQuery({
    queryKey: queryKeys.clock,
    queryFn: async (): Promise<ClockStatus> => {
      const requestedAt = Date.now();
      const status = await clockApi.status();
      const receivedAt = Date.now();
      return { ...status, serverOffsetMs: new Date(status.serverTime).getTime() - (requestedAt + receivedAt) / 2 };
    },
    refetchInterval: 60_000,
  });
}

const haptic = (type: Haptics.NotificationFeedbackType) => {
  if (Platform.OS !== 'web') void Haptics.notificationAsync(type).catch(() => undefined);
};

/** Clock-in / out and break mutations; refresh the clock + history afterwards. */
export function useClockActions() {
  const queryClient = useQueryClient();
  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.clock }),
      queryClient.invalidateQueries({ queryKey: queryKeys.entries }),
    ]);
  };
  const options = {
    onSuccess: () => haptic(Haptics.NotificationFeedbackType.Success),
    onError: () => haptic(Haptics.NotificationFeedbackType.Error),
    onSettled: invalidate,
  };

  return {
    clockIn: useMutation({ mutationFn: clockApi.clockIn, ...options }),
    clockOut: useMutation({ mutationFn: clockApi.clockOut, ...options }),
    startBreak: useMutation({ mutationFn: (entryId: string) => clockApi.startBreak(entryId), ...options }),
    endBreak: useMutation({ mutationFn: (breakId: string) => clockApi.endBreak(breakId), ...options }),
  };
}
