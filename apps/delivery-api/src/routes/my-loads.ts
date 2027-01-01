import { prisma } from "@stroybazaar/db";
import { forbidden, notFound, type ApiRouter, type AuthUser } from "@stroybazaar/server";
import { deliver, goodsInclude, pickUp, releaseLoad } from "../loads";
import * as S from "../schemas";
import { loadBasics } from "../serializers";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Any driver, whatever their status: one suspended or changing vehicles still finishes the load they have. */
async function anyDriver(user: AuthUser) {
  const driver = await prisma.driver.findUnique({ where: { userId: user.id } });
  if (!driver) throw forbidden("You had no loads on the load board.", "NOT_A_DRIVER");
  return driver;
}

async function myLoad(user: AuthUser, loadId: string) {
  const driver = await anyDriver(user);
  const load = await prisma.load.findFirst({
    where: { id: loadId, driverId: driver.id },
    include: {
      ...goodsInclude,
      supplier: { select: { name: true, phones: true } },
      order: { include: { ...goodsInclude.order.include, buyer: { select: { name: true, phone: true } } } },
    },
  });
  if (!load) throw notFound("Load");
  // The addresses and phones were for this delivery only.
  const hidden = load.closedAt !== null && Date.now() - load.closedAt.getTime() > DAY_MS;
  return {
    ...loadBasics(load),
    pickupAddress: hidden ? null : load.pickupAddress,
    deliveryAddress: hidden ? null : load.order.deliveryAddress,
    note: hidden ? null : load.note,
    arriveAt: load.arriveAt?.toISOString() ?? null,
    pickedUpAt: load.pickedUpAt?.toISOString() ?? null,
    deliveredAt: load.deliveredAt?.toISOString() ?? null,
    supplier: { name: load.supplier.name, phones: hidden ? [] : load.supplier.phones },
    buyer: { name: load.order.buyer.name, phone: hidden ? null : load.order.buyer.phone },
    dontCollect: load.order.paymentMethod === "cod",
  };
}

export function registerMyLoadRoutes(api: ApiRouter) {
  const common = { tags: ["My loads"], access: "authenticated" as const };

  api.route({
    ...common,
    method: "get",
    path: "/my-loads",
    summary: "Loads you were chosen for on the old load board",
    description: "Newest first, at most 100.",
    response: { status: 200, description: "OK.", schema: S.MyLoadItem.array() },
    errors: [403],
    handler: async ({ user }) => {
      const driver = await anyDriver(user);
      const loads = await prisma.load.findMany({ where: { driverId: driver.id }, include: goodsInclude, orderBy: { createdAt: "desc" }, take: 100 });
      return loads.map((load) => ({ ...loadBasics(load), done: load.activeOrderId === null }));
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
    { name: "cancel", summary: "Give the load back before picking it up", description: "It ends, and the supplier finds another driver.", run: (id: string, actor: string) => releaseLoad(id, "driver_cancelled", actor).then(() => undefined) },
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
        return name === "cancel" ? { status: "cancelled" as const } : { status: (await myLoad(user, params.loadId)).status };
      },
    });
  }
}
