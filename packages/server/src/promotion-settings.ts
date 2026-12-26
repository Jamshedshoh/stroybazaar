// Limits for supplier campaigns (one PromotionSettings row; none means the defaults).
import { prisma, type Prisma } from "@stroybazaar/db";

export type PromotionSettingsValues = {
  maxDiscountPercent: number;
  updatedAt: Date | null;
  updatedById: string | null;
};

const DEFAULTS = { maxDiscountPercent: 50 };

const values = (row: { maxDiscountPercent: number; updatedAt: Date; updatedById: string | null }): PromotionSettingsValues => ({
  maxDiscountPercent: row.maxDiscountPercent,
  updatedAt: row.updatedAt,
  updatedById: row.updatedById,
});

export async function loadPromotionSettings(db: Prisma.TransactionClient = prisma): Promise<PromotionSettingsValues> {
  const row = await db.promotionSettings.findUnique({ where: { id: 1 } });
  return row ? values(row) : { ...DEFAULTS, updatedAt: null, updatedById: null };
}

/** Saves the limits and the admin who changed them. */
export async function savePromotionSettings(
  settings: { maxDiscountPercent: number },
  adminId: string,
): Promise<PromotionSettingsValues> {
  const data = { ...settings, updatedById: adminId };
  return values(await prisma.promotionSettings.upsert({ where: { id: 1 }, update: data, create: { id: 1, ...data } }));
}
