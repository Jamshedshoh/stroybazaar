import { prisma } from "@stroybazaar/db";
import {
  activeDeals,
  dateOf,
  dayOf,
  dealKey,
  hasFeature,
  listedProductWhere,
  loadFeatureFlags,
  notFound,
  tajikToday,
  z,
  type ApiRouter,
} from "@stroybazaar/server";
import { priceLines } from "../pricing";
import * as S from "../schemas";
import { forDisplay, productInclude, serializePricedLine, serializeProduct } from "../serializers";

const CampaignParams = z.object({ campaignId: z.string().min(1).openapi({ example: "cmp-1" }) });

export function registerCampaignRoutes(api: ApiRouter) {
  api.route({
    method: "get",
    path: "/campaigns/{campaignId}",
    tags: ["Catalog"],
    summary: "A running campaign and its products",
    description: "Only while the campaign runs: before, after, or while it is paused it is not found.",
    access: "public",
    params: CampaignParams,
    query: S.CityQuery,
    response: { status: 200, description: "OK.", schema: S.CampaignPage },
    errors: [404],
    handler: async ({ params, query }) => {
      const today = dateOf(tajikToday());
      const campaign = await prisma.campaign.findFirst({
        where: {
          id: params.campaignId,
          status: "approved",
          startsOn: { lte: today },
          endsOn: { gte: today },
          supplier: { status: { not: "suspended" } },
        },
        include: { supplier: { select: { id: true, name: true, status: true } }, products: { select: { productId: true } } },
      });
      if (!campaign || !hasFeature(await loadFeatureFlags(), campaign.supplier, dealKey(campaign.kind))) throw notFound("Campaign");

      const products = await prisma.product.findMany({
        where: { ...listedProductWhere(query.city), id: { in: campaign.products.map((p) => p.productId) } },
        include: productInclude,
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      });
      return {
        id: campaign.id,
        title: campaign.title as { en: string; ru: string; tj: string },
        kind: campaign.kind,
        percent: campaign.percent,
        startsOn: dayOf(campaign.startsOn),
        endsOn: dayOf(campaign.endsOn),
        supplier: { id: campaign.supplier.id, name: campaign.supplier.name },
        products: (await forDisplay(products)).map(serializeProduct),
      };
    },
  });

  api.route({
    method: "post",
    path: "/cart/price",
    tags: ["Orders"],
    summary: "Price a cart as checkout will",
    description:
      "The unit prices, totals and savings an order of these lines would get now, one entry per supplier (an order is placed per supplier). Repeated products are added up. Send a supplier's `total` as the order's `expectedTotal`.",
    access: "public",
    body: S.CartPriceRequest,
    response: { status: 200, description: "OK.", schema: S.CartPricing },
    handler: async ({ body }) => {
      const quantities = new Map<string, number>();
      for (const line of body.lines) quantities.set(line.productId, (quantities.get(line.productId) ?? 0) + line.quantity);
      const ids = [...quantities.keys()];

      const products = await prisma.product.findMany({
        where: { ...listedProductWhere(), id: { in: ids } },
        include: { wholesaleTiers: true },
      });
      const byId = new Map(products.map((p) => [p.id, p]));
      const deals = await activeDeals(products.map((p) => p.id), tajikToday());

      // Suppliers and lines in the order the cart lists them.
      const bySupplier = new Map<string, { product: (typeof products)[number]; quantity: number }[]>();
      for (const id of ids) {
        const product = byId.get(id);
        if (!product) continue;
        const group = bySupplier.get(product.supplierId) ?? [];
        group.push({ product, quantity: quantities.get(id)! });
        bySupplier.set(product.supplierId, group);
      }
      return {
        suppliers: [...bySupplier].map(([supplierId, lines]) => {
          const priced = priceLines(lines, deals);
          return { supplierId, lines: priced.lines.map(serializePricedLine), total: priced.total.toNumber(), saved: priced.saved.toNumber() };
        }),
        unavailable: ids.filter((id) => !byId.has(id)),
      };
    },
  });
}
