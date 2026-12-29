import { prisma, type Prisma } from "@stroybazaar/db";
import { rfqItemDisplay, unitNameInclude, z, type ApiRouter } from "@stroybazaar/server";
import * as S from "../schemas";

const rfqInclude = {
  buyer: { select: { phone: true, name: true } },
  items: { include: { product: { include: unitNameInclude } } },
  quotes: { orderBy: { total: "asc" }, include: { supplier: { select: { name: true } } } },
} satisfies Prisma.RfqInclude;

const text = (value: Prisma.JsonValue) => value as z.input<typeof S.LocalizedText>;

function serializeRfq(rfq: Prisma.RfqGetPayload<{ include: typeof rfqInclude }>): z.input<typeof S.AdminRfq> {
  return {
    id: rfq.id,
    buyerId: rfq.buyerId,
    buyerPhone: rfq.buyer.phone,
    buyerName: rfq.buyer.name || null,
    city: rfq.city,
    deliveryLocation: rfq.deliveryLocation,
    neededBy: rfq.neededBy.toISOString().slice(0, 10),
    status: rfq.status,
    createdAt: rfq.createdAt.toISOString(),
    items: rfq.items.map((item) => {
      const { name, unit, ...rest } = rfqItemDisplay(item);
      return { ...rest, name: text(name), unit: text(unit), quantity: Number(item.quantity) };
    }),
    quotes: rfq.quotes.map((quote) => ({
      id: quote.id,
      supplierId: quote.supplierId,
      supplierName: quote.supplier.name,
      total: Number(quote.total),
      deliveryDays: quote.deliveryDays,
      awarded: quote.id === rfq.awardedQuoteId,
    })),
  };
}

export function registerRfqRoutes(api: ApiRouter) {
  api.route({
    method: "get",
    path: "/rfqs",
    tags: ["Quote requests"],
    summary: "List buyers' quote requests with their quotes",
    access: ["admin"],
    query: S.Page.extend({
      status: S.RfqStatus.optional(),
      custom: z.enum(["true"]).optional().openapi({ description: "Only requests with an item that isn't in the catalog." }),
    }),
    response: { status: 200, description: "OK, newest first.", schema: S.RfqPage },
    handler: async ({ query }) => {
      const where: Prisma.RfqWhereInput = {
        status: query.status,
        ...(query.custom && { items: { some: { productId: null } } }),
      };
      const [items, total] = await Promise.all([
        prisma.rfq.findMany({
          where,
          include: rfqInclude,
          orderBy: { createdAt: "desc" },
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
        }),
        prisma.rfq.count({ where }),
      ]);
      return { items: items.map(serializeRfq), total, page: query.page, pageSize: query.pageSize };
    },
  });
}
