// Supplier campaigns: what state one is in, which products a campaign locks, and the payload the
// supplier and admin APIs both return.
import { prisma, type CampaignKind, type CampaignStatus, type Prisma } from "@stroybazaar/db";
import type { FeatureKey } from "./features";

export { addDays, daysInclusive, tajikToday } from "@stroybazaar/shared";

export const CAMPAIGN_STATES = ["pending", "scheduled", "running", "paused", "ended", "rejected", "cancelled"] as const;
export type CampaignState = (typeof CAMPAIGN_STATES)[number];

/** The stored statuses a state can come from (for narrowing a query before computing states). */
export const STATUSES_FOR_STATE: Record<CampaignState, CampaignStatus[]> = {
  pending: ["pending"],
  scheduled: ["approved"],
  running: ["approved"],
  paused: ["approved"],
  ended: ["approved", "ended"],
  rejected: ["rejected"],
  cancelled: ["cancelled"],
};

/** A @db.Date column as YYYY-MM-DD. */
export const dayOf = (date: Date) => date.toISOString().slice(0, 10);
/** A YYYY-MM-DD day as the Date a @db.Date column takes. */
export const dateOf = (day: string) => new Date(`${day}T00:00:00Z`);

/** The feature a campaign kind needs (besides `campaigns`). */
export function dealKey(kind: CampaignKind): FeatureKey {
  return kind === "percent" ? "deal.percent" : "deal.fixedPrice";
}

/**
 * What a campaign shows as today. `live`: the supplier has `campaigns` and the kind's feature now.
 * A pending campaign stays pending until an admin decides, even past its last day.
 */
export function campaignState(
  c: { status: CampaignStatus; startsOn: Date; endsOn: Date; kind: CampaignKind },
  today: string,
  live: boolean,
): CampaignState {
  if (c.status !== "approved") return c.status;
  if (dayOf(c.endsOn) < today) return "ended";
  if (!live) return "paused";
  return dayOf(c.startsOn) > today ? "scheduled" : "running";
}

/** Campaigns that fix a product's price: pending or approved, not over yet. */
export async function lockingCampaignIds(productId: string, today: string, db: Prisma.TransactionClient = prisma): Promise<string[]> {
  const rows = await db.campaignProduct.findMany({
    where: { productId, campaign: { status: { in: ["pending", "approved"] }, endsOn: { gte: dateOf(today) } } },
    select: { campaignId: true },
  });
  return rows.map((row) => row.campaignId);
}

export const campaignInclude = {
  products: { include: { product: { select: { id: true, name: true, price: true } } } },
} satisfies Prisma.CampaignInclude;

export type CampaignWithProducts = Prisma.CampaignGetPayload<{ include: typeof campaignInclude }>;

const enName = (name: Prisma.JsonValue) => (name && typeof name === "object" && !Array.isArray(name) ? String(name.en ?? "") : "");

/** The campaign as both APIs return it. */
export function campaignPayload(c: CampaignWithProducts, today: string, live: boolean) {
  return {
    id: c.id,
    title: c.title as { en: string; ru: string; tj: string },
    kind: c.kind,
    percent: c.percent,
    startsOn: dayOf(c.startsOn),
    endsOn: dayOf(c.endsOn),
    state: campaignState(c, today, live),
    reviewNote: c.reviewNote,
    createdAt: c.createdAt.toISOString(),
    products: c.products
      .map((p) => ({
        productId: p.productId,
        name: p.product.name as { en: string; ru: string; tj: string },
        price: p.product.price.toNumber(),
        salePrice: p.salePrice?.toNumber() ?? null,
      }))
      .sort((a, b) => enName(a.name).localeCompare(enName(b.name))),
  };
}
