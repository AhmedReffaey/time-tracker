import { useState } from 'react';

/**
 * Pull-to-refresh state that only reflects a refresh the user started.
 * Binding RefreshControl to `isRefetching` would also show the spinner for
 * background refetches (interval, focus, invalidation after a mutation).
 */
export function usePullToRefresh(refetch: () => Promise<unknown>): { refreshing: boolean; onRefresh: () => void } {
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = () => {
    setRefreshing(true);
    void refetch()
      .catch(() => undefined)
      .finally(() => setRefreshing(false));
  };
  return { refreshing, onRefresh };
}
