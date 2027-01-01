import "server-only";

/** Server-side only: the browser never calls the APIs directly. */
export const API_URL = process.env.API_URL ?? "http://localhost:4000/v1";
export const AUTH_API_URL = process.env.AUTH_API_URL ?? "http://localhost:4004/v1";
export const ADMIN_API_URL = process.env.ADMIN_API_URL ?? "http://localhost:4001/v1";
export const MEDIA_API_URL = process.env.MEDIA_API_URL ?? "http://localhost:4003/v1";
export const MESSAGE_API_URL = process.env.MESSAGE_API_URL ?? "http://localhost:4005/v1";
export const HELP_API_URL = process.env.HELP_API_URL ?? "http://localhost:4006/v1";
export const AGENT_API_URL = process.env.AGENT_API_URL ?? "http://localhost:4007/v1";
export const DELIVERY_API_URL = process.env.DELIVERY_API_URL ?? "http://localhost:4009/v1";
export const PAYMENT_API_URL = process.env.PAYMENT_API_URL ?? "http://localhost:4010/v1";
/** Where supplier staff who land on the console are sent. */
export const SUPPLIER_APP_URL = process.env.SUPPLIER_APP_URL ?? "http://localhost:3002";
