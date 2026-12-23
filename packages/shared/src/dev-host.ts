/**
 * Lets the Expo apps reach the dev servers from a phone. There `localhost` is the phone itself,
 * so localhost URLs are moved to the computer Expo Go loaded the app from.
 */

const LOCAL = /^(https?:\/\/)(?:localhost|127\.0\.0\.1)(?=[:/]|$)/i;

/** The host in Expo's `hostUri` ("192.168.1.65:8081"); null when it is localhost or absent (built apps). */
export function hostFromUri(hostUri: string | null | undefined): string | null {
  const host = hostUri?.replace(/^\w+:\/\//, "").split(/[:/]/)[0];
  return !host || host === "localhost" || host === "127.0.0.1" ? null : host;
}

/** `url` with localhost replaced by `host`; other URLs, or no host, are left alone. */
export function onHost(url: string, host: string | null): string {
  return host ? url.replace(LOCAL, (_, scheme: string) => scheme + host) : url;
}

/** Parses an API response, moving the localhost links in it (images) to `host`. */
export function parseOnHost(json: string, host: string | null): any {
  return JSON.parse(json, (_, value) => (typeof value === "string" ? onHost(value, host) : value));
}
