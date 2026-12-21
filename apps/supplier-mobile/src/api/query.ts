/**
 * `?a=1&b=x%20y` from the values that are set. Built by hand: React Native's
 * URLSearchParams is incomplete (it ignores arrays of pairs and most methods throw).
 */
export function query(params: Record<string, string | number | boolean | undefined | null>): string {
  const parts = Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
  return parts.length ? `?${parts.join('&')}` : '';
}
