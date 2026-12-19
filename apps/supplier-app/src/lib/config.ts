import "server-only";

/** Server-side only: the browser never calls the APIs directly. */
export const API_URL = process.env.API_URL ?? "http://localhost:4000/v1";
export const SUPPLIER_API_URL = process.env.SUPPLIER_API_URL ?? "http://localhost:4002/v1";
export const MEDIA_API_URL = process.env.MEDIA_API_URL ?? "http://localhost:4003/v1";
