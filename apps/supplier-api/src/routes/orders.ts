import { prisma } from "@stroybazaar/db";
import { conflict, notFound, z, type ApiRouter, type AuthUser } from "@stroybazaar/server";
import * as S from "../schemas";
import { NEXT_STATUS, orderInclude, serializeOrder } from "../serializers";
import { SupplierHeader, type SupplierHeaders, supplierIdOf } from "../supplier";

async function ownOrder(user: AuthUser, orderId: string, headers: SupplierHeaders) {
  const order = await prisma.order.findFirst({
    where: { id: orderId, supplierId: supplierIdOf(user, headers) },
    include: orderInclude,
  });
  if (!order) throw notFound("Order");
  return order;
}

export function registerOrderRoutes(api: ApiRouter) {
  api.route({
    method: "get",
    path: "/orders",
    tags: ["Orders"],
    summary: "List orders placed with you",
    access: "authenticated",
    headers: SupplierHeader,
    query: z.object({ status: S.OrderStatus.optional() }),
    response: { status: 200, description: "OK, newest first.", schema: z.array(S.Order) },
    errors: [403, 409],
    handler: async ({ user, headers, query }) => {
      const orders = await prisma.order.findMany({
        where: { supplierId: supplierIdOf(user, headers), status: query.status },
        include: orderInclude,
        orderBy: { createdAt: "desc" },
      });
      return orders.map(serializeOrder);
    },
  });

  api.route({
    method: "get",
    path: "/orders/{orderId}",
    tags: ["Orders"],
    summary: "Get one order",
    access: "authenticated",
    headers: SupplierHeader,
    params: S.OrderParams,
    response: { status: 200, description: "OK.", schema: S.Order },
    errors: [403, 404, 409],
    handler: async ({ user, headers, params }) => serializeOrder(await ownOrder(user, params.orderId, headers)),
  });

  api.route({
    method: "patch",
    path: "/orders/{orderId}",
    tags: ["Orders"],
    summary: "Move an order to its next status",
    description:
      "One step at a time: placed -> confirmed -> out_for_delivery -> delivered. The buyer then confirms receipt in their app.",
    access: "authenticated",
    headers: SupplierHeader,
    params: S.OrderParams,
    body: S.UpdateOrderStatusRequest,
    response: { status: 200, description: "Updated order.", schema: S.Order },
    errors: [403, 404, 409],
    handler: async ({ user, headers, params, body }) => {
      const order = await ownOrder(user, params.orderId, headers);
      const allowed = NEXT_STATUS[order.status] ?? null;
      if (allowed !== body.status) {
        throw conflict("INVALID_STATUS_TRANSITION", `Cannot move an order from ${order.status} to ${body.status}.`, {
          from: order.status,
          to: body.status,
          allowed,
        });
      }

      const updated = await prisma.order.updateMany({
        where: { id: order.id, status: order.status },
        data: { status: body.status },
      });
      if (updated.count === 0) throw conflict("ORDER_CHANGED", "The order was changed by someone else. Reload it.");

      return serializeOrder(await ownOrder(user, order.id, headers));
    },
  });
}
