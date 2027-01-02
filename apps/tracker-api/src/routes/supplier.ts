import { prisma } from "@stroybazaar/db";
import { canTrack, conflict, forgetPosition, SupplierHeader, supplierIdOf, type ApiRouter, type AuthUser, type SupplierHeaders } from "@stroybazaar/server";
import { changeTracking, orderInclude, setArrival, viewOf, viewsOf } from "../orders";
import * as S from "../schemas";

export function registerSupplierRoutes(api: ApiRouter) {
  const common = { tags: ["Supplier"], access: "authenticated" as const, headers: SupplierHeader };
  const own = (user: AuthUser, headers: SupplierHeaders, id: string) => ({ id, supplierId: supplierIdOf(user, headers) });

  api.route({
    ...common,
    method: "get",
    path: "/supplier/tracking",
    summary: "How these deliveries are going",
    description: "Orders that aren't yours are left out.",
    query: S.OrdersQuery,
    response: { status: 200, description: "OK.", schema: S.OrderTracking.array() },
    errors: [403, 409],
    handler: async ({ user, headers, query }) => {
      const rows = await prisma.order.findMany({ where: { id: { in: query.orderIds }, supplierId: supplierIdOf(user, headers) }, include: orderInclude });
      const views = await viewsOf(rows);
      return rows.map(({ id }, i) => ({ orderId: id, tracking: views[i]! }));
    },
  });

  api.route({
    ...common,
    method: "put",
    path: "/supplier/orders/{orderId}/tracking",
    summary: "Let the buyer follow this delivery, or not",
    description: "Wins over \"every delivery\" in the settings. 409 `CANT_TRACK` when the buyer picks the order up, `ORDER_OVER` once it is delivered or cancelled.",
    params: S.OrderParams,
    body: S.TrackingInput,
    response: { status: 200, description: "Saved.", schema: S.Tracking },
    errors: [403, 404, 409],
    handler: async ({ user, headers, params, body }) => {
      const order = own(user, headers, params.orderId);
      await changeTracking(
        order,
        (row) => {
          if (!canTrack(row)) throw conflict("CANT_TRACK", "Only deliveries the supplier brings can be followed.");
          return { chosen: body.on };
        },
        async (tx, { id }) => void (body.on || (await forgetPosition(tx, { id }))),
      );
      return viewOf(order);
    },
  });

  api.route({
    ...common,
    method: "put",
    path: "/supplier/orders/{orderId}/arrival",
    summary: "Say when the goods should arrive",
    description: "Replaces the driver's time, and they can change it again. 422 `BAD_TIME`; 409 `NOT_TRACKED`, `ORDER_OVER`.",
    params: S.OrderParams,
    body: S.ArrivalInput,
    response: { status: 200, description: "Saved.", schema: S.Tracking },
    errors: [403, 404, 409, 422],
    handler: async ({ user, headers, params, body }) => {
      const order = own(user, headers, params.orderId);
      await setArrival(order, body.at, "supplier");
      return viewOf(order);
    },
  });

  const settingsOf = async (id: string) => ({ every: (await prisma.supplier.findUniqueOrThrow({ where: { id }, select: { trackDeliveries: true } })).trackDeliveries });
  api.route({
    ...common,
    method: "get",
    path: "/supplier/tracking-settings",
    summary: "Whether buyers can follow every delivery",
    response: { status: 200, description: "OK.", schema: S.TrackingSettings },
    errors: [403, 409],
    handler: ({ user, headers }) => settingsOf(supplierIdOf(user, headers)),
  });
  api.route({
    ...common,
    method: "put",
    path: "/supplier/tracking-settings",
    summary: "Let buyers follow every delivery, or only the ones you choose",
    body: S.TrackingSettings,
    response: { status: 200, description: "Saved.", schema: S.TrackingSettings },
    errors: [403, 409],
    handler: async ({ user, headers, body }) => {
      const id = supplierIdOf(user, headers);
      await prisma.supplier.update({ where: { id }, data: { trackDeliveries: body.every } });
      return settingsOf(id);
    },
  });
}
