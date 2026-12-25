// The catalog switches admins set in admin-app (one CatalogSettings row; none means the defaults).
import { prisma } from "@stroybazaar/db";

export type CatalogSettingsValues = { showEmptyBranches: boolean; updatedAt: Date | null; updatedById: string | null };

const DEFAULTS = { showEmptyBranches: true };

export async function loadCatalogSettings(): Promise<CatalogSettingsValues> {
  const row = await prisma.catalogSettings.findUnique({ where: { id: 1 } });
  if (!row) return { ...DEFAULTS, updatedAt: null, updatedById: null };
  return { showEmptyBranches: row.showEmptyBranches, updatedAt: row.updatedAt, updatedById: row.updatedById };
}

/** Saves the switches and the admin who changed them. */
export async function saveCatalogSettings(values: { showEmptyBranches: boolean }, adminId: string): Promise<CatalogSettingsValues> {
  const data = { ...values, updatedById: adminId };
  const row = await prisma.catalogSettings.upsert({ where: { id: 1 }, update: data, create: { id: 1, ...data } });
  return { showEmptyBranches: row.showEmptyBranches, updatedAt: row.updatedAt, updatedById: row.updatedById };
}
