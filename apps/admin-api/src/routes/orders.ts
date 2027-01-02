import { prisma, Prisma } from "@stroybazaar/db";
import { driverPickupOf, notFound, orderTerms, ownDriverOf, unitNameInclude, unitNameOf, z, type ApiRouter } from "@stroybazaar/server";
import * as S from "../schemas";

const orderInclude = {
  buyer: { select: { phone: true, name: true } },
  supplier: { select: { name: true } },
  _count: { select: { lines: true } },
} satisfies Prisma.OrderInclude;

const detailInclude = {
  ...orderInclude,
  lines: { include: { product: { include: unitNameInclude } } },
  events: { orderBy: { createdAt: "asc" } },
  loads: { select: { id: true }, orderBy: { createdAt: "desc" }, take: 1 },
} satisfies Prisma.OrderInclude;
const text = (value: Prisma.JsonValue) => value as { en: string; ru: string; tj: string };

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

  api.route({
    method: "get",
    path: "/orders/{orderId}",
    tags: ["Orders"],
    summary: "One order with its delivery price, driver and what happened",
    access: ["admin"],
    params: z.object({ orderId: z.string() }),
    response: { status: 200, description: "OK.", schema: S.AdminOrderDetail },
    errors: [404],
    handler: async ({ params }) => {
      const order = await prisma.order.findUnique({ where: { id: params.orderId }, include: detailInclude });
      if (!order) throw notFound("Order");
      const actors = await prisma.user.findMany({ where: { id: { in: order.events.flatMap((event) => event.actorId ?? []) } }, select: { id: true, name: true, phone: true } });
      const nameOf = new Map(actors.map((actor) => [actor.id, actor.name ?? actor.phone]));
      return {
        ...serializeOrder(order),
        buyerName: order.buyer.name,
        lines: order.lines.map((line) => ({ productName: text(line.product.name), unit: text(unitNameOf(line.product)), quantity: Number(line.quantity), unitPrice: Number(line.unitPrice) })),
        ownDriver: ownDriverOf(order),
        driverPickup: driverPickupOf(order),
        loadId: order.loads[0]?.id ?? null,
        events: order.events.map((event) => ({
          kind: event.kind,
          at: event.createdAt.toISOString(),
          actorName: (event.actorId && nameOf.get(event.actorId)) ?? null,
          amount: event.amount && Number(event.amount),
          note: event.note,
        })),
      };
    },
  });
}
