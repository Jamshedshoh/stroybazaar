import { PrismaClient } from "@stroybazaar/delivery-db/client";
import { deliveryDatabaseUrl } from "./url";

const globalForStroyporter = globalThis as unknown as { stroyporter?: PrismaClient };

/** The delivery service's own database. `prisma` of @stroybazaar/db is StroyBazaar's. */
export const stroyporter = globalForStroyporter.stroyporter ?? new PrismaClient({ datasourceUrl: deliveryDatabaseUrl() });

if (process.env.NODE_ENV !== "production") globalForStroyporter.stroyporter = stroyporter;

export * from "@stroybazaar/delivery-db/client";
export { deliveryDatabaseUrl } from "./url";
