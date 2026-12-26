import { prisma, Prisma, type Supplier } from "@stroybazaar/db";
import {
  assertFeature,
  campaignInclude,
  campaignPayload,
  conflict,
  dateOf,
  daysInclusive,
  dealKey,
  hasFeature,
  loadFeatureFlags,
  loadPromotionSettings,
  notFound,
  tajikToday,
  unprocessable,
  type ApiRouter,
  type AuthUser,
  type CampaignWithProducts,
  type SupplierHeaders,
  z,
} from "@stroybazaar/server";
import * as S from "../schemas";
import { SupplierHeader, supplierOf } from "../supplier";

const MAX_DAYS = 90;
const CampaignParams = z.object({ campaignId: z.string().min(1).openapi({ example: "cmp-1" }) });

async function describe(supplier: Supplier, campaigns: CampaignWithProducts[]) {
  const flags = await loadFeatureFlags();
  const today = tajikToday();
  return campaigns.map((c) => campaignPayload(c, today, hasFeature(flags, supplier, dealKey(c.kind))));
}

async function describeOne(supplier: Supplier, campaign: CampaignWithProducts) {
  const flags = await loadFeatureFlags();
  return campaignPayload(campaign, tajikToday(), hasFeature(flags, supplier, dealKey(campaign.kind)));
}

/** Moves the campaign on unless its status changed since it was read (409 WRONG_STATE). */
async function moveCampaign(campaign: CampaignWithProducts, data: Prisma.CampaignUpdateManyMutationInput) {
  const { count } = await prisma.campaign.updateMany({ where: { id: campaign.id, status: campaign.status }, data });
  if (!count) throw conflict("WRONG_STATE", "The campaign changed meanwhile; reload it.");
  return prisma.campaign.findUniqueOrThrow({ where: { id: campaign.id }, include: campaignInclude });
}

async function ownCampaign(user: AuthUser, headers: SupplierHeaders, campaignId: string) {
  const supplier = await supplierOf(user, headers);
  const campaign = await prisma.campaign.findFirst({ where: { id: campaignId, supplierId: supplier.id }, include: campaignInclude });
  if (!campaign) throw notFound("Campaign");
  return { supplier, campaign };
}

export function registerCampaignRoutes(api: ApiRouter) {
  api.route({
    method: "get",
    path: "/campaigns",
    tags: ["Campaigns"],
    summary: "Your campaigns, newest first",
    access: "authenticated",
    headers: SupplierHeader,
    response: { status: 200, description: "OK.", schema: z.array(S.Campaign) },
    errors: [403, 409],
    handler: async ({ user, headers }) => {
      const supplier = await supplierOf(user, headers);
      const campaigns = await prisma.campaign.findMany({
        where: { supplierId: supplier.id },
        include: campaignInclude,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      });
      return describe(supplier, campaigns);
    },
  });

  api.route({
    method: "get",
    path: "/campaigns/{campaignId}",
    tags: ["Campaigns"],
    summary: "One of your campaigns",
    access: "authenticated",
    headers: SupplierHeader,
    params: CampaignParams,
    response: { status: 200, description: "OK.", schema: S.Campaign },
    errors: [403, 404, 409],
    handler: async ({ user, headers, params }) => {
      const { supplier, campaign } = await ownCampaign(user, headers, params.campaignId);
      return await describeOne(supplier, campaign);
    },
  });

  api.route({
    method: "post",
    path: "/campaigns",
    tags: ["Campaigns"],
    summary: "Start a campaign",
    description:
      "Submits it at once: it waits for the StroyBazaar team when they review campaigns (`pending`), else it is approved. While a product is in a pending or approved campaign that isn't over, its retail price and wholesale tiers can't change, and it can't join another campaign on the same days (409 `PRODUCT_IN_CAMPAIGN`).",
    access: "authenticated",
    headers: SupplierHeader,
    body: S.CreateCampaignRequest,
    response: { status: 201, description: "Created.", schema: S.Campaign },
    errors: [403, 409, 422],
    handler: async ({ user, headers, body }) => {
      const supplier = await supplierOf(user, headers);
      await assertFeature(supplier, dealKey(body.kind));
      const { maxDiscountPercent, campaignsNeedApproval } = await loadPromotionSettings();

      if (body.kind === "percent") {
        if (body.percent === undefined || body.percent < 1 || body.percent > maxDiscountPercent) {
          throw unprocessable("BAD_PERCENT", `The discount must be 1–${maxDiscountPercent}%.`, { maxDiscountPercent });
        }
        if (body.products.some((p) => p.salePrice !== undefined)) {
          throw unprocessable("BAD_SALE_PRICE", "Sale prices are for fixed-price campaigns only.");
        }
      } else if (body.percent !== undefined) {
        throw unprocessable("BAD_PERCENT", "A fixed-price campaign takes a sale price per product, not a percent.");
      }

      const today = tajikToday();
      if (body.startsOn < today || body.endsOn < body.startsOn) {
        throw unprocessable("BAD_DATES", "The campaign must start today or later and end on or after its first day.", { today });
      }
      if (daysInclusive(body.startsOn, body.endsOn) > MAX_DAYS) {
        throw unprocessable("TOO_LONG", `A campaign runs at most ${MAX_DAYS} days.`, { maxDays: MAX_DAYS });
      }

      const ids = body.products.map((p) => p.productId);
      const products = await prisma.product.findMany({
        where: { id: { in: ids }, supplierId: supplier.id, active: true },
        select: { id: true, price: true },
      });
      const unknown = ids.filter((id) => !products.some((p) => p.id === id));
      if (unknown.length) throw unprocessable("UNKNOWN_PRODUCT", "Pick your own listed products.", { productIds: unknown });

      if (body.kind === "fixedPrice") {
        const priceOf = new Map(products.map((p) => [p.id, p.price]));
        const bad = body.products.filter((p) => {
          if (p.salePrice === undefined || p.salePrice <= 0) return true;
          const sale = new Prisma.Decimal(p.salePrice);
          const price = priceOf.get(p.productId)!;
          // Below the retail price, and no deeper than the limit.
          return sale.decimalPlaces() > 2 || sale.gte(price) || sale.lt(price.mul(100 - maxDiscountPercent).div(100));
        });
        if (bad.length) {
          throw unprocessable(
            "BAD_SALE_PRICE",
            `Each sale price must be below the product's price and at most ${maxDiscountPercent}% off.`,
            { productIds: bad.map((p) => p.productId), maxDiscountPercent },
          );
        }
      }

      const created = await prisma.$transaction(async (tx) => {
        // One campaign write per supplier at a time, so two requests can't both pass the overlap check.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${supplier.id}))`;
        const taken = await tx.campaignProduct.findMany({
          where: {
            productId: { in: ids },
            campaign: { status: { in: ["pending", "approved"] }, startsOn: { lte: dateOf(body.endsOn) }, endsOn: { gte: dateOf(body.startsOn) } },
          },
          select: { productId: true },
        });
        if (taken.length) {
          const productIds = [...new Set(taken.map((t) => t.productId))];
          throw conflict("PRODUCT_IN_CAMPAIGN", "Some products are already in a campaign on these days.", { productIds });
        }
        return tx.campaign.create({
          data: {
            supplierId: supplier.id,
            title: body.title,
            kind: body.kind,
            percent: body.kind === "percent" ? body.percent : null,
            startsOn: dateOf(body.startsOn),
            endsOn: dateOf(body.endsOn),
            status: campaignsNeedApproval ? "pending" : "approved",
            products: {
              create: body.products.map((p) => ({ productId: p.productId, salePrice: body.kind === "fixedPrice" ? p.salePrice : null })),
            },
          },
          include: campaignInclude,
        });
      });
      console.info(`[supplier] campaign ${created.id} ${created.kind} ${body.startsOn}..${body.endsOn} products=${ids.length} status=${created.status} supplier=${supplier.id} by=${user.id}`);
      return await describeOne(supplier, created);
    },
  });

  api.route({
    method: "post",
    path: "/campaigns/{campaignId}/cancel",
    tags: ["Campaigns"],
    summary: "Cancel a campaign that hasn't started",
    description: "For `pending` and `scheduled` campaigns (409 `WRONG_STATE` otherwise). Frees its products at once.",
    access: "authenticated",
    headers: SupplierHeader,
    params: CampaignParams,
    response: { status: 200, description: "Cancelled.", schema: S.Campaign },
    errors: [403, 404, 409],
    handler: async ({ user, headers, params }) => {
      const { supplier, campaign } = await ownCampaign(user, headers, params.campaignId);
      const before = await describeOne(supplier, campaign);
      if (before.state !== "pending" && before.state !== "scheduled") {
        throw conflict("WRONG_STATE", "Only a campaign that hasn't started can be cancelled; end a running one instead.", { state: before.state });
      }
      const saved = await moveCampaign(campaign, { status: "cancelled" });
      return await describeOne(supplier, saved);
    },
  });

  api.route({
    method: "post",
    path: "/campaigns/{campaignId}/end",
    tags: ["Campaigns"],
    summary: "End a running campaign early",
    description: "For `running` and `paused` campaigns (409 `WRONG_STATE` otherwise). Its prices stop at once and its products are freed.",
    access: "authenticated",
    headers: SupplierHeader,
    params: CampaignParams,
    response: { status: 200, description: "Ended.", schema: S.Campaign },
    errors: [403, 404, 409],
    handler: async ({ user, headers, params }) => {
      const { supplier, campaign } = await ownCampaign(user, headers, params.campaignId);
      const before = await describeOne(supplier, campaign);
      if (before.state !== "running" && before.state !== "paused") {
        throw conflict("WRONG_STATE", "Only a running or paused campaign can be ended.", { state: before.state });
      }
      const saved = await moveCampaign(campaign, { status: "ended", endedAt: new Date() });
      return await describeOne(supplier, saved);
    },
  });
}
