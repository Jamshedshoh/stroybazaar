import { Prisma, prisma } from "@stroybazaar/db";
import { addOrderEvent, canCancel, conflict, forgetDriver, NO_PRICE, notFound, orderChanged, priceAccepted, priceNotAccepted, SupplierHeader, supplierIdOf, unprocessable, type ApiRouter } from "@stroybazaar/server";
import { releaseLoad } from "../loads";
import type { Notify, TellBuyer } from "../notices";
import { changeOrder, notConfirmed, otherWay, ownOrder, priceIsAccepted } from "../orders";
import * as S from "../schemas";
import { serializeSupplierLoad, supplierLoadInclude } from "../serializers";
import { copyOf, ownDriver } from "./supplier";

export const cantCancel = () => conflict("CANT_CANCEL", "This order can't be cancelled any more. Call the other side.");

/** What a supplier does with one order's delivery: its price, its driver, the pickup, and loads from the old board. */
export function registerSupplierOrderRoutes(api: ApiRouter, notify: Notify, tellBuyer: TellBuyer) {
  const common = { tags: ["Supplier"], access: "authenticated" as const, headers: SupplierHeader, params: S.OrderParams, errors: [403, 404, 409] as (403 | 404 | 409)[] };

  api.route({
    ...common,
    method: "put",
    path: "/supplier/orders/{orderId}/delivery-price",
    summary: "Say what delivery costs the buyer",
    description: "Accepts the order too, if it wasn't yet. The buyer is told, and nothing can be sent until they accept. It can change until then: 409 `PRICE_ACCEPTED`. 409 `OTHER_WAY` when delivery costs this buyer nothing.",
    body: S.PriceBody,
    response: { status: 204, description: "Sent to the buyer." },
    handler: async ({ user, headers, params, body: { price } }) => {
      const { id } = await ownOrder(user, headers, params.orderId);
      const told = await changeOrder(id, user.id, async (tx, order) => {
        if (order.way !== "supplier_priced") throw otherWay();
        if (order.status !== "placed" && order.status !== "confirmed") throw orderChanged();
        if (order.deliveryAcceptedAt) throw priceIsAccepted();
        // Saved again as it was: nothing new to answer.
        if (order.deliveryPrice?.equals(price) && !order.deliveryDeclinedAt) return null;
        await tx.order.update({ where: { id }, data: { ...NO_PRICE, status: "confirmed", deliveryPrice: price, deliveryPricedAt: new Date() } });
        await addOrderEvent(tx, id, "priced", { actorId: user.id, amount: price });
        return order.deliveryPrice ? ("price_changed" as const) : ("price_sent" as const);
      });
      if (told) await tellBuyer(told, id);
    },
  });

  api.route({
    ...common,
    method: "post",
    path: "/supplier/orders/{orderId}/cancel",
    summary: "Cancel an order whose delivery price isn't accepted",
    description: "For when no driver can be found. 409 `CANT_CANCEL` once the buyer accepted a price, and for orders without one.",
    body: S.CancelAsSupplier,
    response: { status: 204, description: "Cancelled; the buyer is told." },
    handler: async ({ user, headers, params, body: { reason } }) => {
      const { id } = await ownOrder(user, headers, params.orderId);
      await changeOrder(id, user.id, async (tx, order) => {
        if (!canCancel(order)) throw cantCancel();
        await tx.order.update({ where: { id }, data: { status: "cancelled", cancelledAt: new Date(), cancelledBy: "supplier", cancelReason: reason } });
        await addOrderEvent(tx, id, "cancelled", { actorId: user.id, note: reason });
      });
      await tellBuyer("order_cancelled", id);
    },
  });

  api.route({
    ...common,
    method: "put",
    path: "/supplier/orders/{orderId}/own-driver",
    summary: "Give an order to one of your drivers",
    description:
      "The driver sees it on the drivers' website and gets an SMS; the buyer sees who comes. Until it is collected (409 `PICKED_UP`), and not before the buyer accepted a delivery price (409 `PRICE_NOT_ACCEPTED`). 422 `PICKUP_ADDRESS_REQUIRED` when neither this nor your settings say where to collect it.",
    body: S.SendOwnDriver,
    response: { status: 204, description: "Saved." },
    handler: async ({ user, headers, params, body }) => {
      const { id } = await ownOrder(user, headers, params.orderId);
      const chosen = body.ownDriverId === null ? null : await ownDriver(user, headers, body.ownDriverId);
      const before = await changeOrder(id, user.id, async (tx, order) => {
        if (order.way !== "supplier" && order.way !== "supplier_priced") throw otherWay();
        if (order.status === "out_for_delivery") throw conflict("PICKED_UP", "The goods have left already.");
        if (order.status !== "confirmed") throw notConfirmed();
        if (!priceAccepted(order)) throw priceNotAccepted();
        const had = order.ownDriverId ? await tx.ownDriver.findUnique({ where: { id: order.ownDriverId } }) : null;
        const saved = chosen && !body.pickup ? await tx.supplierPickup.findUnique({ where: { supplierId_city: { supplierId: order.supplierId, city: order.city } } }) : null;
        const place = body.pickup ?? saved;
        if (chosen && !place) throw unprocessable("PICKUP_ADDRESS_REQUIRED", "Say where the driver collects the order.");
        await tx.order.update({
          where: { id },
          data: {
            ownDriverId: chosen?.id ?? null,
            ownDriver: chosen ? copyOf(chosen) : Prisma.DbNull,
            driverPickup: chosen && place ? { address: place.address, note: place.note || null } : Prisma.DbNull,
          },
        });
        if (had?.id !== chosen?.id) {
          await forgetDriver(tx, { id });
          await addOrderEvent(tx, id, chosen ? "driver_named" : "driver_removed", { actorId: user.id, note: (chosen ?? had)?.name });
        }
        return had;
      });
      if (before?.id === chosen?.id) return;
      await Promise.all([before && notify("order_taken_away", before.phone), chosen && notify("order_given", chosen.phone), chosen && tellBuyer("driver_named", id)]);
    },
  });

  api.route({
    ...common,
    method: "post",
    path: "/supplier/orders/{orderId}/ready",
    summary: "Tell the buyer their order can be picked up",
    description: "Move the order to `delivered` in supplier-api once it is handed over.",
    response: { status: 204, description: "Marked; the buyer is told the first time." },
    handler: async ({ user, headers, params }) => {
      const { id } = await ownOrder(user, headers, params.orderId);
      const first = await changeOrder(id, user.id, async (tx, order) => {
        if (order.way !== "pickup") throw otherWay();
        if (order.status !== "confirmed") throw notConfirmed();
        if (order.pickupReadyAt) return false;
        await tx.order.update({ where: { id }, data: { pickupReadyAt: new Date() } });
        return true;
      });
      if (first) await tellBuyer("ready_for_pickup", id);
    },
  });

  api.route({
    ...common,
    method: "post",
    path: "/supplier/orders/{orderId}/take-over",
    summary: "Deliver an accepted order at your own cost instead",
    description: "After agreeing with the buyer. 409 `PRICE_ACCEPTED` once they accepted a delivery price; 422 `ADDRESS_REQUIRED` when the order has no address yet.",
    body: S.TakeOverInput,
    response: { status: 204, description: "You deliver it; the buyer is told." },
    handler: async ({ user, headers, params, body }) => {
      const { id } = await ownOrder(user, headers, params.orderId);
      await changeOrder(id, user.id, async (tx, order) => {
        if (order.way !== "pickup" && order.way !== "supplier_priced") throw otherWay();
        if (order.status !== "confirmed") throw notConfirmed();
        if (order.deliveryAcceptedAt) throw priceIsAccepted();
        const deliveryAddress = body.deliveryAddress || order.deliveryAddress;
        if (!deliveryAddress) throw unprocessable("ADDRESS_REQUIRED", "Enter the delivery address.");
        await tx.order.update({ where: { id }, data: { ...NO_PRICE, way: "supplier", deliveryAddress, pickupAddress: null, pickupNote: null, pickupReadyAt: null } });
        await addOrderEvent(tx, id, "taken_over", { actorId: user.id });
      });
      await tellBuyer("taken_over", id);
    },
  });

  // Loads from the old load board ----------------------------------------------------------------

  const base = { tags: ["Supplier"], access: "authenticated" as const, headers: SupplierHeader };
  api.route({
    ...base,
    method: "get",
    path: "/supplier/deliveries",
    summary: "Drivers from the old load board who have, or had, these orders",
    description: "The newest load of each order that has one.",
    query: S.DeliveriesQuery,
    response: { status: 200, description: "OK.", schema: S.SupplierLoad.array() },
    errors: [403, 409],
    handler: async ({ user, headers, query }) =>
      (
        await prisma.load.findMany({
          where: { orderId: { in: query.orderIds }, supplierId: supplierIdOf(user, headers), driverId: { not: null }, status: { notIn: ["cancelled", "expired"] } },
          distinct: ["orderId"],
          orderBy: { createdAt: "desc" },
          include: supplierLoadInclude,
        })
      ).map(serializeSupplierLoad),
  });

  api.route({
    ...base,
    method: "post",
    path: "/supplier/loads/{loadId}/drop",
    summary: "Do without a driver from the old load board, before pickup",
    description: "Then bring the order another way. 409 `LOAD_CHANGED` after pickup, `OTHER_WAY` when the buyer chose the driver.",
    params: S.LoadParams,
    response: { status: 204, description: "The driver is told." },
    errors: [403, 404, 409],
    handler: async ({ user, headers, params }) => {
      const load = await prisma.load.findFirst({ where: { id: params.loadId, supplierId: supplierIdOf(user, headers) } });
      if (!load) throw notFound("Load");
      if (load.arrangedBy !== "supplier") throw otherWay();
      const driver = await releaseLoad(load.id, "supplier_dropped", user.id);
      if (driver) await notify("load_cancelled", driver.phone);
    },
  });
}
