import "server-only";

/** Server-side only: the browser never calls the APIs directly. */
export const AUTH_API_URL = process.env.AUTH_API_URL ?? "http://localhost:4004/v1";
export const DELIVERY_API_URL = process.env.DELIVERY_API_URL ?? "http://localhost:4009/v1";
export const TRACKER_API_URL = process.env.TRACKER_API_URL ?? "http://localhost:4011/v1";
