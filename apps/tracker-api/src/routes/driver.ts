import { prisma } from "@stroybazaar/db";
import { conflict, forgetPosition, isTracked, notFound, provedPhone, type ApiRouter } from "@stroybazaar/server";
import { arrivalOf } from "../arrival";
import { changeTracking, nextOrders, orderInclude, setArrival } from "../orders";
import { savePosition } from "../positions";
import { roadMinutes } from "../road";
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
        const { placeLat, placeLng } = row.tracking ?? {};
        const place = on && placeLat != null && placeLng != null ? { lat: placeLat, lng: placeLng } : null;
        return { orderId: row.id, on, isNext: next.get(phone) === row.id, place, arriveAt: (on && row.tracking && arrivalOf(row.tracking.arriveAt, row.tracking.arriveBy, new Date())?.at) || null };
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
      const driver = { phone: await provedPhone(user) };
      await changeTracking({ id: body.orderId, driver }, (row) => {
        if (row.status !== "out_for_delivery") throw conflict("NOT_ON_THE_WAY", "Pick the order up first.");
        return { nextAt: new Date() };
      });
      // Whoever was next no longer sees the truck; nobody is shown it in between (`viewsOf`).
      await forgetPosition(prisma, { driver, id: { not: body.orderId } });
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

  api.route({
    ...common,
    method: "post",
    path: "/driver/position",
    summary: "Say where you are",
    description:
      "Shown only to the buyer and the supplier of the order you deliver next, when it is followed. Send one every 15 seconds while moving, every minute while standing. Older than 5 minutes, less exact than 500 m or older than the last one: ignored.",
    body: S.PositionInput,
    response: { status: 200, description: "Whether to go on.", schema: S.Sharing },
    errors: [403],
    handler: async ({ user, body }) => ({ share: await savePosition(await provedPhone(user), body) }),
  });

  api.route({
    ...common,
    method: "delete",
    path: "/driver/position",
    summary: "Stop sharing: your position is deleted at once",
    response: { status: 204, description: "Deleted." },
    errors: [403],
    handler: async ({ user }) => void (await forgetPosition(prisma, { driver: { phone: await provedPhone(user) } })),
  });

  api.route({
    ...common,
    method: "post",
    path: "/driver/orders/{orderId}/road-time",
    summary: "How long the drive takes from where you are",
    description: "A suggestion before you leave. Your position isn't kept.",
    params: S.OrderParams,
    body: S.Point,
    response: { status: 200, description: "OK.", schema: S.RoadTime },
    errors: [403, 404],
    handler: async ({ user, params, body }) => {
      const row = await prisma.order.findFirst({ where: { id: params.orderId, driver: { phone: await provedPhone(user) }, status: { in: ["confirmed", "out_for_delivery"] } }, include: orderInclude });
      if (!row) throw notFound("Order");
      const { placeLat, placeLng } = row.tracking ?? {};
      const minutes = isTracked(row) && placeLat != null && placeLng != null ? await roadMinutes(body, { lat: placeLat, lng: placeLng }) : null;
      return { minutes: minutes === null ? null : Math.max(5, Math.ceil(minutes / 5) * 5) };
    },
  });
}
