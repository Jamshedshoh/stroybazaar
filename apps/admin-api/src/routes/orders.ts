import { prisma, Prisma } from "@stroybazaar/db";
import { orderTerms, z, type ApiRouter } from "@stroybazaar/server";
import * as S from "../schemas";

const orderInclude = {
  buyer: { select: { phone: true } },
  supplier: { select: { name: true } },
  _count: { select: { lines: true } },
} satisfies Prisma.OrderInclude;

function serializeOrder(order: Prisma.OrderGetPayload<{ include: typeof orderInclude }>): z.input<typeof S.AdminOrder> {
  return {
    id: order.id,
    buyerId: order.buyerId,
    buyerPhone: order.buyer.phone,
    supplierId: order.supplierId,
    supplierName: order.supplier.name,
    total: Number(order.total),
    ...orderTerms(order),
    paymentMethod: order.paymentMethod,
    status: order.status,
    city: order.city,
    way: order.way,
    deliveryAddress: order.way === "pickup" ? (order.pickupAddress ?? "") : order.deliveryAddress,
    lineCount: order._count.lines,
    createdAt: order.createdAt.toISOString(),
    receiptConfirmedAt: order.receiptConfirmedAt?.toISOString() ?? null,
  };
}

const DateRange = z.object({
  supplierId: z.string().optional(),
  from: z.iso.date().optional().openapi({ description: "Inclusive, YYYY-MM-DD." }),
  to: z.iso.date().optional().openapi({ description: "Inclusive, YYYY-MM-DD." }),
});

function createdBetween(from?: string, to?: string): Prisma.DateTimeFilter | undefined {
  if (!from && !to) return undefined;
  return {
    ...(from && { gte: new Date(`${from}T00:00:00.000Z`) }),
    ...(to && { lte: new Date(`${to}T23:59:59.999Z`) }),
  };
}

export function registerOrderRoutes(api: ApiRouter) {
  api.route({
    method: "get",
    path: "/orders",
    tags: ["Orders"],
    summary: "List orders across all suppliers",
    access: ["admin"],
    query: S.Page.extend(DateRange.shape).extend({ status: S.OrderStatus.optional() }),
    response: { status: 200, description: "OK, newest first.", schema: S.OrderPage },
    handler: async ({ query }) => {
      const where: Prisma.OrderWhereInput = {
        status: query.status,
        supplierId: query.supplierId,
        createdAt: createdBetween(query.from, query.to),
      };
      const [items, total] = await Promise.all([
        prisma.order.findMany({
          where,
          include: orderInclude,
          orderBy: { createdAt: "desc" },
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
        }),
        prisma.order.count({ where }),
      ]);
      return { items: items.map(serializeOrder), total, page: query.page, pageSize: query.pageSize };
    },
  });
}
