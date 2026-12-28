import { useCallback, useState } from 'react';

/** Pull-to-refresh state for screens that show several queries. */
export function useRefresh(...refetches: (() => Promise<unknown>)[]) {
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all(refetches.map((refetch) => refetch()));
    } finally {
      setRefreshing(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, refetches);
  return { refreshing, onRefresh };
}
