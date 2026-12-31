import { prisma } from "@stroybazaar/db";
import { stroyporter } from "@stroybazaar/delivery-db";
import { forbidden, notFound, type ApiRouter, type AuthUser } from "@stroybazaar/server";
import { deliver, pickUp, reopenLoad } from "../loads";
import * as S from "../schemas";
import { loadBasics } from "../serializers";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Any driver, whatever their status: one suspended or changing vehicles still finishes the load they have. */
async function anyDriver(user: AuthUser) {
  const driver = await stroyporter.driver.findUnique({ where: { userId: user.id } });
  if (!driver) throw forbidden("Apply as a driver first.", "NOT_A_DRIVER");
  return driver;
}

async function myLoad(user: AuthUser, loadId: string) {
  const driver = await anyDriver(user);
  const load = await stroyporter.load.findFirst({
    where: { id: loadId, driverId: driver.id },
    include: { size: true },
  });
  if (!load) throw notFound("Load");
  const { supplier, buyer } = await prisma.order.findUniqueOrThrow({
    where: { id: load.orderId },
    select: { supplier: { select: { name: true, phones: true } }, buyer: { select: { name: true, phone: true } } },
  });
  // The addresses and phones were for this delivery only.
  const hidden = load.closedAt !== null && Date.now() - load.closedAt.getTime() > DAY_MS;
  return {
    ...loadBasics(load),
    pickupAddress: hidden ? null : load.pickupAddress,
    deliveryAddress: hidden ? null : load.deliveryAddress,
    note: hidden ? null : load.note,
    arriveAt: load.arriveAt?.toISOString() ?? null,
    pickedUpAt: load.pickedUpAt?.toISOString() ?? null,
    deliveredAt: load.deliveredAt?.toISOString() ?? null,
    supplier: { name: supplier.name, phones: hidden ? [] : supplier.phones },
    buyer: { name: buyer.name, phone: hidden ? null : buyer.phone },
    dontCollect: load.cashOnDelivery,
  };
}

export function registerMyLoadRoutes(api: ApiRouter) {
  const common = { tags: ["My loads"], access: "authenticated" as const };

  api.route({
    ...common,
    method: "get",
    path: "/my-loads",
    summary: "Loads you asked for or carried",
    description: "Newest first, at most 100; ones you withdrew are left out.",
    response: { status: 200, description: "OK.", schema: S.MyLoadItem.array() },
    errors: [403],
    handler: async ({ user }) => {
      const driver = await anyDriver(user);
      const requests = await stroyporter.loadRequest.findMany({
        where: { driverId: driver.id, status: { not: "withdrawn" } },
        include: { load: { include: { size: true } } },
        orderBy: { updatedAt: "desc" },
        take: 100,
      });
      return requests.map(({ load, status, arriveAt }) => ({
        ...loadBasics(load),
        arriveAt: arriveAt.toISOString(),
        mine: status === "chosen" ? (load.activeOrderId ? ("chosen" as const) : ("done" as const)) : status === "waiting" ? ("waiting" as const) : ("not_chosen" as const),
      }));
    },
  });

  api.route({
    ...common,
    method: "get",
    path: "/my-loads/{loadId}",
    summary: "A load you were chosen for: addresses, phones and what to do",
    params: S.LoadParams,
    response: { status: 200, description: "OK.", schema: S.MyLoad },
    errors: [403, 404],
    handler: ({ user, params }) => myLoad(user, params.loadId),
  });

  const steps = [
    { name: "cancel", summary: "Give the load back before picking it up", description: "It returns to the board, and the supplier sees it in your history.", run: (id: string, actor: string) => reopenLoad(id, "driver_cancelled", actor).then(() => undefined) },
    { name: "picked-up", summary: "You have the goods", description: "Moves the order to `out_for_delivery`.", run: pickUp },
    { name: "delivered", summary: "The buyer has the goods", description: "Moves the order to `delivered`.", run: deliver },
  ];
  for (const { name, summary, description, run } of steps) {
    api.route({
      ...common,
      method: "post",
      path: `/my-loads/{loadId}/${name}`,
      summary,
      description: `${description} 409 \`LOAD_CHANGED\` when the load isn't at that step any more.`,
      params: S.LoadParams,
      response: { status: 200, description: "The load's status now.", schema: S.MyLoadResult },
      errors: [403, 404, 409],
      handler: async ({ user, params }) => {
        await myLoad(user, params.loadId);
        await run(params.loadId, user.id);
        return name === "cancel" ? { status: "open" as const } : { status: (await myLoad(user, params.loadId)).status };
      },
    });
  }

  api.route({
    ...common,
    method: "get",
    path: "/my-ratings",
    summary: "What suppliers and buyers said about you",
    response: { status: 200, description: "OK, newest first.", schema: S.MyRatings },
    errors: [403],
    handler: async ({ user }) => {
      const driver = await anyDriver(user);
      const [ratings, sum] = await Promise.all([
        stroyporter.driverRating.findMany({ where: { driverId: driver.id }, orderBy: { createdAt: "desc" }, take: 100 }),
        stroyporter.driverRating.aggregate({ where: { driverId: driver.id }, _avg: { stars: true }, _count: true }),
      ]);
      return {
        average: sum._avg.stars === null ? null : Math.round(sum._avg.stars * 10) / 10,
        count: sum._count,
        ratings: ratings.map((r) => ({ stars: r.stars, comment: r.comment, by: r.by, createdAt: r.createdAt.toISOString() })),
      };
    },
  });
}
