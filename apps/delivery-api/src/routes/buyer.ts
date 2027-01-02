import { prisma } from "@stroybazaar/db";
import { addOrderEvent, canCancel, conflict, NO_PRICE, notFound, offeredWays, orderChanged, unprocessable, type ApiRouter } from "@stroybazaar/server";
import { releaseLoad, type Tx } from "../loads";
import type { Notify } from "../notices";
import { boughtOrder, changeOrder, otherWay, priceIsAccepted } from "../orders";
import * as S from "../schemas";
import { buyerLoadInclude, serializeBuyerDelivery } from "../serializers";
import { cantCancel } from "./supplier-orders";

/** The buyer's side of one order's delivery: the price, changing how it arrives, and cancelling. */
export function registerBuyerRoutes(api: ApiRouter, notify: Notify) {
  const common = { tags: ["Buyer"], access: "authenticated" as const, params: S.OrderParams, errors: [404, 409] as (404 | 409)[] };

  /** Answers the price the buyer saw. 409 `PRICE_CHANGED` (with the price now) when it isn't the supplier's any more. */
  const answer = (orderId: string, userId: string, price: number, accepting: boolean, work: (tx: Tx) => Promise<unknown>) =>
    changeOrder(orderId, userId, async (tx, order) => {
      if (order.way !== "supplier_priced") throw otherWay();
      if (order.status === "cancelled" || order.status === "placed") throw orderChanged();
      if (!order.deliveryPrice) throw conflict("NO_PRICE", "The supplier hasn't given a price yet.");
      if (!order.deliveryPrice.equals(price)) throw conflict("PRICE_CHANGED", "The supplier has changed the price. Look at it again.", { price: order.deliveryPrice.toNumber() });
      if (order.deliveryAcceptedAt) {
        // Tapped twice.
        if (accepting) return;
        throw priceIsAccepted();
      }
      await work(tx);
    });

  api.route({
    ...common,
    method: "post",
    path: "/buyer/orders/{orderId}/delivery-price/accept",
    summary: "Accept what delivery costs",
    description: "Send the price the buyer was shown. From then on it is fixed and the order can be sent. 409 `PRICE_CHANGED` with `details.price`, `NO_PRICE`, `ORDER_CHANGED`.",
    body: S.AcceptPrice,
    response: { status: 204, description: "Accepted." },
    handler: async ({ user, params, body: { price } }) => {
      const { id } = await boughtOrder(user, params.orderId);
      await answer(id, user.id, price, true, async (tx) => {
        await tx.order.update({ where: { id }, data: { deliveryAcceptedAt: new Date(), deliveryDeclinedAt: null, deliveryDeclineNote: null } });
        await addOrderEvent(tx, id, "price_accepted", { actorId: user.id, amount: price });
      });
    },
  });

  api.route({
    ...common,
    method: "post",
    path: "/buyer/orders/{orderId}/delivery-price/decline",
    summary: "Say no to what delivery costs",
    description: "The supplier sees it, with the note, and can give another price. Refusals as for accepting, and 409 `PRICE_ACCEPTED`.",
    body: S.DeclinePrice,
    response: { status: 204, description: "Declined." },
    handler: async ({ user, params, body: { price, note } }) => {
      const { id } = await boughtOrder(user, params.orderId);
      await answer(id, user.id, price, false, async (tx) => {
        await tx.order.update({ where: { id }, data: { deliveryDeclinedAt: new Date(), deliveryDeclineNote: note || null } });
        await addOrderEvent(tx, id, "price_declined", { actorId: user.id, amount: price, note: note || null });
      });
    },
  });

  api.route({
    ...common,
    method: "post",
    path: "/buyer/orders/{orderId}/cancel",
    summary: "Cancel an order whose delivery price you haven't accepted",
    description: "409 `CANT_CANCEL` once it is accepted, and for orders without a delivery price.",
    body: S.CancelAsBuyer,
    response: { status: 204, description: "Cancelled." },
    handler: async ({ user, params, body }) => {
      const { id } = await boughtOrder(user, params.orderId);
      await changeOrder(id, user.id, async (tx, order) => {
        if (!canCancel(order)) throw cantCancel();
        const reason = body.reason || null;
        await tx.order.update({ where: { id }, data: { status: "cancelled", cancelledAt: new Date(), cancelledBy: "buyer", cancelReason: reason } });
        await addOrderEvent(tx, id, "cancelled", { actorId: user.id, note: reason });
      });
    },
  });

  api.route({
    ...common,
    method: "post",
    path: "/buyer/orders/{orderId}/way",
    summary: "Change how your order gets to you",
    description:
      "Until the supplier accepts: either way they offer. After that: between picking it up and delivery you pay for, until you accept its price (409 `WAY_LOCKED`). 422 `WAY_NOT_OFFERED`, `ADDRESS_REQUIRED`.",
    body: S.ChangeWayInput,
    response: { status: 204, description: "Changed. A delivery price given before is gone, also when only the address changed." },
    handler: async ({ user, params, body }) => {
      const own = await boughtOrder(user, params.orderId);
      const offered = (await offeredWays([own.supplierId], own.city)).get(own.supplierId);
      await changeOrder(own.id, user.id, async (tx, order) => {
        const free = order.status === "placed" || (order.status === "confirmed" && order.way !== "supplier" && body.way !== "supplier" && !order.deliveryAcceptedAt);
        if (!free) throw conflict("WAY_LOCKED", "This can't be changed any more. Call the supplier.");
        if (!offered?.ways.includes(body.way)) throw unprocessable("WAY_NOT_OFFERED", "This supplier doesn't offer this way of delivery in your city.");
        const place = body.way === "pickup" ? offered.pickup : null;
        // The address stays while it isn't needed, for a change back.
        const deliveryAddress = body.deliveryAddress || order.deliveryAddress;
        if (!place && !deliveryAddress) throw unprocessable("ADDRESS_REQUIRED", "Enter the delivery address.");
        // The price was for bringing it to the old address.
        const changed = order.way !== body.way || deliveryAddress !== order.deliveryAddress;
        await tx.order.update({
          where: { id: order.id },
          data: { way: body.way, deliveryAddress, pickupAddress: place?.address ?? null, pickupNote: place?.note ?? null, ...(changed && { ...NO_PRICE, pickupReadyAt: null }) },
        });
        if (changed) await addOrderEvent(tx, order.id, "way_changed", { actorId: user.id, note: body.way });
      });
    },
  });

  // Loads from the old load board ----------------------------------------------------------------

  api.route({
    ...common,
    method: "get",
    path: "/buyer/orders/{orderId}/delivery",
    summary: "A driver from the old load board who brings your order",
    response: { status: 200, description: "OK.", schema: S.BuyerDelivery },
    errors: [404],
    handler: async ({ user, params }) => {
      const { id: orderId } = await boughtOrder(user, params.orderId);
      const load = await prisma.load.findFirst({ where: { orderId, driverId: { not: null }, status: { notIn: ["cancelled", "expired"] } }, include: buyerLoadInclude, orderBy: { createdAt: "desc" } });
      return { delivery: load && serializeBuyerDelivery(load) };
    },
  });

  api.route({
    ...common,
    method: "post",
    path: "/buyer/loads/{loadId}/drop",
    summary: "Do without a driver you chose on the old load board, before pickup",
    description: "The supplier then gives a delivery price. 409 `LOAD_CHANGED` after pickup.",
    params: S.LoadParams,
    response: { status: 204, description: "The driver is told." },
    handler: async ({ user, params }) => {
      const load = await prisma.load.findFirst({ where: { id: params.loadId, arrangedBy: "buyer", order: { buyerId: user.id } }, select: { id: true } });
      if (!load) throw notFound("Load");
      const driver = await releaseLoad(load.id, "buyer_dropped", user.id);
      if (driver) await notify("load_cancelled", driver.phone);
    },
  });
}
