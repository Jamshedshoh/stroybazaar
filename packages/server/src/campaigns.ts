// Supplier campaigns: what state one is in, which products a campaign locks, and the payload the
// supplier and admin APIs both return.
import { prisma, Prisma, type CampaignKind, type CampaignStatus } from "@stroybazaar/db";
import { tajikToday } from "@stroybazaar/shared";
import { conflict } from "./errors";
import { hasFeature, loadFeatureFlags, type FeatureKey } from "./features";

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

/**
 * Whether the supplier has campaigns waiting for review or not yet over. They lock their products'
 * prices whatever the feature switches say, so the supplier must be able to reach them to end them.
 */
export async function hasOpenCampaigns(supplierId: string, today: string, db: Prisma.TransactionClient = prisma): Promise<boolean> {
  const open = await db.campaign.count({ where: { supplierId, status: { in: ["pending", "approved"] }, endsOn: { gte: dateOf(today) } } });
  return open > 0;
}

/**
 * Serializes campaign writes for one supplier (creating a campaign, changing a product's price):
 * held until the transaction ends, so an overlap or lock check can't race another write.
 */
export async function lockSupplierCampaigns(tx: Prisma.TransactionClient, supplierId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${supplierId}))`;
}

type Tier = { minQty: number; pricePerUnit: Prisma.Decimal | number };
const tierKey = (tiers: Tier[]) =>
  tiers
    .map((t) => `${t.minQty}:${new Prisma.Decimal(t.pricePerUnit).toFixed(2)}`)
    .sort()
    .join(",");

/** Whether an edit changes the retail price or the set of wholesale tiers (order doesn't matter). */
export function changesPrices(
  product: { price: Prisma.Decimal; wholesaleTiers: Tier[] },
  change: { price?: number; wholesaleTiers?: Tier[] },
): boolean {
  if (change.price !== undefined && !new Prisma.Decimal(change.price).eq(product.price)) return true;
  return change.wholesaleTiers !== undefined && tierKey(change.wholesaleTiers) !== tierKey(product.wholesaleTiers);
}

/** 409 IN_CAMPAIGN when the edit changes prices a pending or approved campaign still counts on. */
export async function assertPricesUnlocked(
  product: { id: string; price: Prisma.Decimal; wholesaleTiers: Tier[] },
  change: { price?: number; wholesaleTiers?: Tier[] },
  db: Prisma.TransactionClient = prisma,
): Promise<void> {
  if (!changesPrices(product, change)) return;
  const campaignIds = await lockingCampaignIds(product.id, tajikToday(), db);
  if (campaignIds.length) {
    throw conflict("IN_CAMPAIGN", "This product is in a campaign: its price and wholesale tiers stay as they are until the campaign ends or is cancelled.", { campaignIds });
  }
}

/** A campaign price that applies to a product today. */
export type ActiveDeal = {
  campaignId: string;
  kind: CampaignKind;
  percent: number | null;
  salePrice: Prisma.Decimal | null;
  /** The last day, included. */
  endsOn: string;
  title: Prisma.JsonValue;
};

/**
 * The deals that apply on `today`, by product: approved campaigns from their first to their last
 * day, of suppliers that aren't suspended and have the kind's feature (and `campaigns`) now.
 */
export async function activeDeals(productIds: string[], today: string, db: Prisma.TransactionClient = prisma): Promise<Map<string, ActiveDeal>> {
  const deals = new Map<string, ActiveDeal>();
  if (!productIds.length) return deals;
  const day = dateOf(today);
  const rows = await db.campaignProduct.findMany({
    where: {
      productId: { in: [...new Set(productIds)] },
      campaign: { status: "approved", startsOn: { lte: day }, endsOn: { gte: day }, supplier: { status: { not: "suspended" } } },
    },
    include: { campaign: { include: { supplier: { select: { id: true, status: true } } } } },
    orderBy: { campaign: { createdAt: "asc" } },
  });
  if (!rows.length) return deals;
  const flags = await loadFeatureFlags(db);
  for (const row of rows) {
    const c = row.campaign;
    if (deals.has(row.productId) || !hasFeature(flags, c.supplier, dealKey(c.kind))) continue;
    deals.set(row.productId, {
      campaignId: c.id,
      kind: c.kind,
      percent: c.percent,
      salePrice: row.salePrice,
      endsOn: dayOf(c.endsOn),
      title: c.title,
    });
  }
  return deals;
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
