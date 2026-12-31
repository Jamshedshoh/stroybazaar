import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

export * from "@prisma/client";

export { importCatalog, type CatalogImportResult } from "./catalog-import";
export { readCatalog, CatalogFileError, type CatalogRows } from "./catalog-files";
export { mapLegacyProducts, LEGACY_SUBGROUP } from "./catalog-legacy";
export { renderCatalogDocs } from "./catalog-docs";
export { addDemoData, DEMO_SUPPLIERS } from "./demo-data";
export { addVehicleSizes, VEHICLE_SIZES } from "./vehicle-sizes";
