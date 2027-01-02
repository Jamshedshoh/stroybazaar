import { prisma, type Order, type Prisma } from "@stroybazaar/db";
import { driverPickupOf, forbidden, moveOrderByHand, notFound, orderTerms, unitNameInclude, unitNameOf, type ApiRouter, type AuthUser } from "@stroybazaar/server";
import * as S from "../schemas";
import { text } from "../serializers";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Orders a driver still has to do something for. */
const TO_DO = ["confirmed", "out_for_delivery"] as const;

const me = (user: AuthUser) => prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { phone: true, phoneVerifiedAt: true } });

/**
 * The number that makes this person a supplier's driver. Anyone can sign up with any number while the sign-up code is off,
 * so a code must have proved it before buyers' addresses are shown.
 */
async function provedPhone(user: AuthUser): Promise<string> {
  const { phone, phoneVerifiedAt } = await me(user);
  if (!phoneVerifiedAt) throw forbidden("Prove your phone number with a code first.", "PHONE_NOT_PROVED");
  return phone;
}

const include = {
  supplier: { select: { name: true, phones: true } },
  buyer: { select: { name: true, phone: true } },
  lines: { include: { product: { include: unitNameInclude } } },
} satisfies Prisma.OrderInclude;
type Row = Prisma.OrderGetPayload<{ include: typeof include }>;

/** The addresses and phones were for this delivery only. */
const isHidden = ({ goodsDeliveredAt }: Order) => goodsDeliveredAt !== null && Date.now() - goodsDeliveredAt.getTime() > DAY_MS;
const nextOf = ({ status }: Order) => (status === "confirmed" ? ("picked-up" as const) : status === "out_for_delivery" ? ("delivered" as const) : null);

const item = (order: Row) => ({
  id: order.id,
  status: order.status,
  next: nextOf(order),
  supplier: { name: order.supplier.name, phones: isHidden(order) ? [] : order.supplier.phones },
  city: order.city,
  deliveryAddress: isHidden(order) ? null : order.deliveryAddress,
});

const detail = (order: Row) => ({
  ...item(order),
  goods: order.lines.map((line) => ({ name: text(line.product.name), quantity: Number(line.quantity), unit: text(unitNameOf(line.product)) })),
  pickup: isHidden(order) ? null : driverPickupOf(order),
  buyer: { name: order.buyer.name, phone: isHidden(order) ? null : order.buyer.phone },
  collect: order.paymentMethod === "cod" ? orderTerms(order).finalTotal : null,
});

/** What a supplier's own driver sees: the orders they were given, and nothing else. */
export function registerDriverOrderRoutes(api: ApiRouter) {
  const common = { tags: ["Driver"], access: "authenticated" as const };
  const givenOrder = async (user: AuthUser, id: string) => {
    const order = await prisma.order.findFirst({ where: { id, driver: { phone: await provedPhone(user) } }, include });
    if (!order) throw notFound("Order");
    return order;
  };

  api.route({
    ...common,
    method: "get",
    path: "/driver/me",
    summary: "Whose driver you are",
    response: { status: 200, description: "OK.", schema: S.DriverMe },
    handler: async ({ user }) => {
      const { phone, phoneVerifiedAt } = await me(user);
      const [suppliers, oldLoads] = await Promise.all([
        phoneVerifiedAt ? prisma.supplier.findMany({ where: { ownDrivers: { some: { phone } } }, select: { id: true, name: true }, orderBy: { name: "asc" } }) : [],
        prisma.load.count({ where: { driver: { userId: user.id }, activeOrderId: { not: null } } }),
      ]);
      return { phone, proved: phoneVerifiedAt !== null, suppliers, oldLoads: oldLoads > 0 };
    },
  });

  api.route({
    ...common,
    method: "get",
    path: "/driver/orders",
    summary: "Orders your suppliers gave you",
    description: "The ones to do first, then the last 100 done. 403 `PHONE_NOT_PROVED` until a code has proved your number.",
    response: { status: 200, description: "OK.", schema: S.DriverOrderItem.array() },
    errors: [403],
    handler: async ({ user }) => {
      const mine = { driver: { phone: await provedPhone(user) } };
      const [toDo, done] = await Promise.all([
        prisma.order.findMany({ where: { ...mine, status: { in: [...TO_DO] } }, include, orderBy: { createdAt: "asc" } }),
        prisma.order.findMany({ where: { ...mine, status: { notIn: [...TO_DO] } }, include, orderBy: { createdAt: "desc" }, take: 100 }),
      ]);
      return [...toDo, ...done].map(item);
    },
  });

  api.route({
    ...common,
    method: "get",
    path: "/driver/orders/{orderId}",
    summary: "One order you were given: addresses, phones, goods and what to collect",
    params: S.OrderParams,
    response: { status: 200, description: "OK.", schema: S.DriverOrder },
    errors: [403, 404],
    handler: async ({ user, params }) => detail(await givenOrder(user, params.orderId)),
  });

  const steps = [
    { name: "picked-up", from: "confirmed", to: "out_for_delivery", summary: "You have the goods" },
    { name: "delivered", from: "out_for_delivery", to: "delivered", summary: "The buyer has the goods" },
  ] as const;
  for (const { name, from, to, summary } of steps) {
    api.route({
      ...common,
      method: "post",
      path: `/driver/orders/{orderId}/${name}`,
      summary,
      description: `Moves the order to \`${to}\`. 409 \`ORDER_CHANGED\` when it isn't at that step, for example because the supplier moved it.`,
      params: S.OrderParams,
      response: { status: 200, description: "The order now.", schema: S.DriverOrder },
      errors: [403, 404, 409],
      handler: async ({ user, params }) => {
        const phone = await provedPhone(user);
        await givenOrder(user, params.orderId);
        await moveOrderByHand(params.orderId, from, to, user.id, async (tx, order) => {
          // Given to someone else at this moment.
          if (!order.ownDriverId || !(await tx.ownDriver.count({ where: { id: order.ownDriverId, phone } }))) throw notFound("Order");
        });
        return detail(await givenOrder(user, params.orderId));
      },
    });
  }
}
