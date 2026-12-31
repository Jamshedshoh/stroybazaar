import { prisma } from "@stroybazaar/db";
import { stroyporter } from "@stroybazaar/delivery-db";
import { conflict, notFound, type ApiRouter, type AuthUser } from "@stroybazaar/server";
import { rateDriver } from "../loads";
import { phonesOf } from "../people";
import * as S from "../schemas";
import { buyerLoadInclude, serializeBuyerDelivery } from "../serializers";

/** The delivery of an order the person bought; null when no StroyBazaar driver is (or was) involved. */
async function deliveryOf(user: AuthUser, orderId: string) {
  const order = await prisma.order.findFirst({ where: { id: orderId, buyerId: user.id }, select: { id: true } });
  if (!order) throw notFound("Order");
  return stroyporter.load.findFirst({
    where: { orderId, status: { notIn: ["cancelled", "expired"] } },
    include: buyerLoadInclude,
    orderBy: { createdAt: "desc" },
  });
}

export function registerBuyerRoutes(api: ApiRouter) {
  const common = { tags: ["Buyer"], access: "authenticated" as const, params: S.OrderParams };
  const view = async (user: AuthUser, orderId: string) => {
    const load = await deliveryOf(user, orderId);
    return { delivery: load && serializeBuyerDelivery(load, await phonesOf([load.driver])) };
  };

  api.route({
    ...common,
    method: "get",
    path: "/buyer/orders/{orderId}/delivery",
    summary: "Who brings your order, and where it is",
    response: { status: 200, description: "OK.", schema: S.BuyerDelivery },
    errors: [404],
    handler: ({ user, params }) => view(user, params.orderId),
  });

  api.route({
    ...common,
    method: "post",
    path: "/buyer/orders/{orderId}/rating",
    summary: "Rate the driver after delivery",
    body: S.RatingInput,
    response: { status: 201, description: "Rated.", schema: S.BuyerDelivery },
    errors: [404, 409],
    handler: async ({ user, params, body }) => {
      const load = await deliveryOf(user, params.orderId);
      if (!load) throw conflict("NOT_RATEABLE", "No StroyBazaar driver brought this order.");
      await rateDriver(load, "buyer", body);
      return view(user, params.orderId);
    },
  });
}
