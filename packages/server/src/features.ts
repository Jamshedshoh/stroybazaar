// Supplier capabilities admins switch in admin-app: each is off, on for suppliers an admin picks,
// or on for every verified supplier. A missing FeatureFlag row reads as off.
import { prisma, type Prisma, type SupplierStatus } from "@stroybazaar/db";
import { forbidden } from "./errors";

export const FEATURE_KEYS = ["campaigns", "deal.percent", "deal.fixedPrice", "spots", "delivery"] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];
export const FEATURE_MODES = ["off", "chosen", "all"] as const;
export type FeatureMode = (typeof FEATURE_MODES)[number];

export type FeatureFlagValue = {
  key: FeatureKey;
  mode: FeatureMode;
  supplierIds: string[];
  updatedAt: Date | null;
  updatedById: string | null;
};

type Db = Prisma.TransactionClient;
type SupplierRef = { id: string; status: SupplierStatus };

/** Every key in FEATURE_KEYS order, missing ones as off. */
export async function loadFeatureFlags(db: Db = prisma): Promise<FeatureFlagValue[]> {
  const rows = await db.featureFlag.findMany({ include: { suppliers: { select: { supplierId: true } } } });
  const byKey = new Map(rows.map((row) => [row.key, row]));
  return FEATURE_KEYS.map((key) => {
    const row = byKey.get(key);
    return row
      ? { key, mode: row.mode, supplierIds: row.suppliers.map((s) => s.supplierId).sort(), updatedAt: row.updatedAt, updatedById: row.updatedById }
      : { key, mode: "off", supplierIds: [], updatedAt: null, updatedById: null };
  });
}

/** Saves the given keys only (mode and chosen suppliers) and returns every key. */
export async function saveFeatureFlags(
  flags: { key: FeatureKey; mode: FeatureMode; supplierIds: string[] }[],
  adminId: string,
): Promise<FeatureFlagValue[]> {
  return prisma.$transaction(async (tx) => {
    for (const flag of flags) {
      const data = { mode: flag.mode, updatedById: adminId };
      await tx.featureFlag.upsert({ where: { key: flag.key }, update: data, create: { key: flag.key, ...data } });
      await tx.featureFlagSupplier.deleteMany({ where: { key: flag.key } });
      const supplierIds = [...new Set(flag.supplierIds)];
      if (supplierIds.length) await tx.featureFlagSupplier.createMany({ data: supplierIds.map((supplierId) => ({ key: flag.key, supplierId })) });
    }
    return loadFeatureFlags(tx);
  });
}

function flagAllows(flag: FeatureFlagValue | undefined, supplier: SupplierRef): boolean {
  if (!flag || supplier.status === "suspended") return false;
  if (flag.mode === "all") return supplier.status === "verified";
  return flag.mode === "chosen" && flag.supplierIds.includes(supplier.id);
}

/** Whether the supplier has the capability now; a deal kind also needs campaigns. */
export function hasFeature(flags: FeatureFlagValue[], supplier: SupplierRef, key: FeatureKey): boolean {
  const byKey = (k: FeatureKey) => flags.find((flag) => flag.key === k);
  // Deal kinds live inside campaigns; `spots` stands alone (first places need no campaign).
  if (key.startsWith("deal.") && !flagAllows(byKey("campaigns"), supplier)) return false;
  return flagAllows(byKey(key), supplier);
}

/** The capabilities the supplier has now, in FEATURE_KEYS order. */
export async function featuresOf(supplier: SupplierRef, db: Db = prisma): Promise<FeatureKey[]> {
  const flags = await loadFeatureFlags(db);
  return FEATURE_KEYS.filter((key) => hasFeature(flags, supplier, key));
}

/** 403 FEATURE_OFF unless the supplier has the capability. */
export async function assertFeature(supplier: SupplierRef, key: FeatureKey, db: Db = prisma): Promise<void> {
  if (!hasFeature(await loadFeatureFlags(db), supplier, key)) {
    throw forbidden("This isn't switched on for your supplier account. Ask the StroyBazaar team.", "FEATURE_OFF");
  }
}
