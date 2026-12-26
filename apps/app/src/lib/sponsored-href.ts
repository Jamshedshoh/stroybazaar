/** A sponsored link: through /sponsored/{bookingId}, which counts the click, then on to `to`. */
export const sponsoredHref = (bookingId: string, to: string) => `/sponsored/${encodeURIComponent(bookingId)}?to=${encodeURIComponent(to)}`;
