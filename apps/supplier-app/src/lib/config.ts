import "server-only";

/** Server-side only: the browser never calls the APIs directly. */
export const AUTH_API_URL = process.env.AUTH_API_URL ?? "http://localhost:4004/v1";
export const SUPPLIER_API_URL = process.env.SUPPLIER_API_URL ?? "http://localhost:4002/v1";
export const MEDIA_API_URL = process.env.MEDIA_API_URL ?? "http://localhost:4003/v1";
export const HELP_API_URL = process.env.HELP_API_URL ?? "http://localhost:4006/v1";
export const AGENT_API_URL = process.env.AGENT_API_URL ?? "http://localhost:4007/v1";
export const DELIVERY_API_URL = process.env.DELIVERY_API_URL ?? "http://localhost:4009/v1";
export const TRACKER_API_URL = process.env.TRACKER_API_URL ?? "http://localhost:4011/v1";
export const PAYMENT_API_URL = process.env.PAYMENT_API_URL ?? "http://localhost:4010/v1";
