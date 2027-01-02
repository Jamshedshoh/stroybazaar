import "server-only";

/** apps/api base URL, used only on the server. */
export const API_URL = process.env.API_URL ?? "http://localhost:4000/v1";
export const AUTH_API_URL = process.env.AUTH_API_URL ?? "http://localhost:4004/v1";
export const HELP_API_URL = process.env.HELP_API_URL ?? "http://localhost:4006/v1";
export const DELIVERY_API_URL = process.env.DELIVERY_API_URL ?? "http://localhost:4009/v1";
export const TRACKER_API_URL = process.env.TRACKER_API_URL ?? "http://localhost:4011/v1";

/** The style of the order map. OpenFreeMap needs no key and no account, and promises nothing: another server with the same kind of tiles can go here. */
export const MAP_STYLE_URL = process.env.MAP_STYLE_URL || "https://tiles.openfreemap.org/styles/liberty";

/** Show the demo "simulate quotes" button (the API only enables that endpoint outside production). */
export const DEMO_ENABLED = process.env.NODE_ENV !== "production";
