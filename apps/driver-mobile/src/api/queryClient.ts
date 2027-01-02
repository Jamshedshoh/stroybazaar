import { QueryClient } from '@tanstack/react-query';

export const KEPT_MS = 24 * 60 * 60_000;
export const queryClient = new QueryClient({
  // 'always': the phone's idea of being online is often wrong; the request itself knows.
  defaultOptions: { queries: { retry: 1, staleTime: 10_000, gcTime: KEPT_MS, networkMode: 'always' } },
});
