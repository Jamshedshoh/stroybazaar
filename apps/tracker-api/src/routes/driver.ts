import { prisma } from "@stroybazaar/db";
import { conflict, isTracked, provedPhone, type ApiRouter } from "@stroybazaar/server";
import { arrivalOf } from "../arrival";
import { changeTracking, nextOrders, orderInclude, setArrival } from "../orders";
import * as S from "../schemas";

/** What a supplier's own driver says about the orders they were given. */
export function registerDriverRoutes(api: ApiRouter) {
  const common = { tags: ["Driver"], access: "authenticated" as const };

  api.route({
    ...common,
    method: "get",
    path: "/driver/tracking",
    summary: "Your orders still to deliver: which are followed, and which is next",
    response: { status: 200, description: "OK, the ones picked up first on top.", schema: S.DriverTracking.array() },
    errors: [403],
    handler: async ({ user }) => {
      const phone = await provedPhone(user);
      const [rows, next] = await Promise.all([
        prisma.order.findMany({
          where: { driver: { phone }, status: { in: ["confirmed", "out_for_delivery"] } },
          include: orderInclude,
          orderBy: [{ goodsPickedUpAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
        }),
        nextOrders([phone]),
      ]);
      return rows.map((row) => {
        const on = isTracked(row);
        return { orderId: row.id, on, isNext: next.get(phone) === row.id, arriveAt: (on && row.tracking && arrivalOf(row.tracking.arriveAt, row.tracking.arriveBy, new Date())?.at) || null };
      });
    },
  });

  api.route({
    ...common,
    method: "put",
    path: "/driver/next",
    summary: "Say which order you deliver next",
    description: "Until you choose, it is the one you picked up first. 409 `NOT_ON_THE_WAY` before you have picked it up.",
    body: S.NextInput,
    response: { status: 204, description: "Saved." },
    errors: [403, 404, 409],
    handler: async ({ user, body }) => {
      await changeTracking({ id: body.orderId, driver: { phone: await provedPhone(user) } }, (row) => {
        if (row.status !== "out_for_delivery") throw conflict("NOT_ON_THE_WAY", "Pick the order up first.");
        return { nextAt: new Date() };
      });
    },
  });

  api.route({
    ...common,
    method: "put",
    path: "/driver/orders/{orderId}/arrival",
    summary: "Say when you expect to arrive",
    description: "Before you leave or on the way. 422 `BAD_TIME`; 409 `NOT_TRACKED`, `ORDER_OVER`.",
    params: S.OrderParams,
    body: S.ArrivalInput,
    response: { status: 204, description: "Saved." },
    errors: [403, 404, 409, 422],
    handler: async ({ user, params, body }) => setArrival({ id: params.orderId, driver: { phone: await provedPhone(user) } }, body.at, "driver"),
  });
}
