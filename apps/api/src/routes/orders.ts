import { prisma, Prisma, type OrderStatus } from "@stroybazaar/db";
import {
  activeDeals,
  conflict,
  forbidden,
  moveOrderByHand,
  nextStepOf,
  notFound,
  offeredWays,
  receiveOrder,
  tajikToday,
  unprocessable,
  z,
  type ApiRouter,
  type AuthUser,
} from "@stroybazaar/server";
import { priceLines, roundMoney } from "../pricing";
import * as S from "../schemas";
import { isStaffOf, requireStaff } from "../supplier";
import { orderInclude, serializeOrder, serializePricedLine } from "../serializers";

/** States from which the buyer may confirm receipt (the supplier has accepted the order). */
const CONFIRMABLE: OrderStatus[] = ["confirmed", "out_for_delivery", "delivered"];

/** An order the user bought, sold as supplier staff, or (moderators) any order. Anything else is not found. */
async function visibleOrder(user: AuthUser, orderId: string) {
  const order = await prisma.order.findUnique({ where: { id: orderId }, include: orderInclude });
  const visible =
    order &&
    (user.role === "admin" ||
      order.buyerId === user.id ||
      isStaffOf(user, order.supplierId));
  if (!visible) throw notFound("Order");
  return order;
}

/** An order the user placed as a buyer. */
async function boughtOrder(user: AuthUser, orderId: string) {
  const order = await prisma.order.findUnique({ where: { id: orderId }, include: orderInclude });
  if (!order || order.buyerId !== user.id) throw notFound("Order");
  return order;
}

/** An order placed with the user's supplier (moderators: any order). */
async function soldOrder(user: AuthUser, orderId: string) {
  if (user.role !== "admin") requireStaff(user);
  const order = await prisma.order.findUnique({ where: { id: orderId }, include: orderInclude });
  if (!order || (user.role !== "admin" && !isStaffOf(user, order.supplierId))) throw notFound("Order");
  return order;
}

export function registerOrderRoutes(api: ApiRouter) {
  api.route({
    method: "get",
    path: "/orders",
    tags: ["Orders"],
    summary: "List orders",
    description:
      "The caller's own orders as a buyer, for every user including supplier staff and moderators. Suppliers see orders placed with them in supplier-api.",
    access: "authenticated",
    query: z.object({ status: S.OrderStatus.optional() }),
    response: { status: 200, description: "OK, newest first.", schema: z.array(S.Order) },
    handler: async ({ user, query }) => {
      const orders = await prisma.order.findMany({
        where: { buyerId: user.id, status: query.status },
        include: orderInclude,
        orderBy: { createdAt: "desc" },
      });
      return orders.map(serializeOrder);
    },
  });

  api.route({
    method: "post",
    path: "/orders",
    tags: ["Orders"],
    summary: "Place a retail order",
    description:
      "Cash on delivery or bank transfer at launch (business model section 5). Unit prices and the total are recomputed from the current catalog, wholesale tiers and today's deals, exactly as `POST /cart/price` shows them; send that total as `expectedTotal` so a changed price is refused (409 `PRICES_CHANGED`) instead of charged. All lines must come from one supplier. A new order starts at `placed`. `way` says who brings it, one of what `GET /delivery-ways` offers (422 `WAY_NOT_OFFERED`); all but `pickup` need an address (422 `ADDRESS_REQUIRED`). With `supplier_priced` the supplier adds what delivery costs, and the buyer accepts it in delivery-api before anything is sent.",
    access: "authenticated",
    body: S.CreateOrderRequest,
    response: { status: 201, description: "Created.", schema: S.Order },
    errors: [409],
    handler: async ({ user, body }) => {
      // Merge repeated products into one line.
      const quantities = new Map<string, number>();
      for (const line of body.lines) {
        quantities.set(line.productId, (quantities.get(line.productId) ?? 0) + line.quantity);
      }

      const products = await prisma.product.findMany({
        where: { id: { in: [...quantities.keys()] }, active: true, supplier: { status: { not: "suspended" } } },
        include: { wholesaleTiers: true },
      });
      const missing = [...quantities.keys()].filter((id) => !products.some((p) => p.id === id));
      if (missing.length) {
        throw unprocessable("UNKNOWN_PRODUCT", "Some products are not available.", { productIds: missing });
      }

      const supplierIds = new Set(products.map((p) => p.supplierId));
      if (supplierIds.size > 1) {
        throw unprocessable("MULTIPLE_SUPPLIERS", "Place one order per supplier.", {
          supplierIds: [...supplierIds],
        });
      }

      const supplier = await prisma.supplier.findUniqueOrThrow({ where: { id: products[0]!.supplierId } });
      if (!supplier.cities.includes(body.city)) {
        throw unprocessable("SUPPLIER_NOT_IN_CITY", "This supplier doesn't deliver to the chosen city.", {
          supplierId: supplier.id,
          city: body.city,
        });
      }

      const offered = (await offeredWays([supplier.id], body.city)).get(supplier.id)!;
      if (!offered.ways.some((way) => way === body.way)) {
        throw unprocessable("WAY_NOT_OFFERED", "This supplier doesn't offer this way of delivery in your city.", { ways: offered.ways });
      }
      const pickup = body.way === "pickup" ? offered.pickup : null;
      if (!pickup && !body.deliveryAddress) throw unprocessable("ADDRESS_REQUIRED", "Enter the delivery address.");

      const short = products.filter((p) => quantities.get(p.id)! > p.stock);
      if (short.length) {
        throw conflict("INSUFFICIENT_STOCK", "Not enough stock for some products.", {
          products: short.map((p) => ({ productId: p.id, available: p.stock })),
        });
      }

      // The same pricing as POST /cart/price: the quantity's tier, then today's deal.
      const { lines, total } = priceLines(
        products.map((product) => ({ product, quantity: quantities.get(product.id)! })),
        await activeDeals(products.map((p) => p.id), tajikToday()),
      );
      if (body.expectedTotal !== undefined && !total.eq(roundMoney(new Prisma.Decimal(body.expectedTotal)))) {
        throw conflict("PRICES_CHANGED", "Prices changed since you looked: check the new total and place the order again.", {
          total: total.toNumber(),
          lines: lines.map(serializePricedLine),
        });
      }

      const order = await prisma.order.create({
        data: {
          buyerId: user.id,
          supplierId: products[0]!.supplierId,
          paymentMethod: body.paymentMethod,
          city: body.city,
          way: body.way,
          deliveryAddress: pickup ? "" : body.deliveryAddress,
          pickupAddress: pickup?.address,
          pickupNote: pickup?.note,
          total,
          lines: { create: lines },
        },
        include: orderInclude,
      });
      return serializeOrder(order);
    },
  });

  api.route({
    method: "get",
    path: "/orders/{orderId}",
    tags: ["Orders"],
    summary: "Get one order",
    access: "authenticated",
    params: S.OrderParams,
    response: { status: 200, description: "OK.", schema: S.Order },
    errors: [404],
    handler: async ({ user, params }) => serializeOrder(await visibleOrder(user, params.orderId)),
  });

  api.route({
    method: "patch",
    path: "/orders/{orderId}",
    tags: ["Orders"],
    summary: "Update order status (supplier staff and moderators)",
    description:
      "Moves the order one step: placed -> confirmed -> out_for_delivery -> delivered; an order the buyer picks up goes from confirmed to delivered. Buyers use `/orders/{orderId}/confirm-receipt` instead. 409 `DRIVER_HAS_LOAD` while a driver has the order.",
    access: "authenticated",
    params: S.OrderParams,
    body: S.UpdateOrderStatusRequest,
    response: { status: 200, description: "Updated order.", schema: S.Order },
    errors: [403, 404, 409],
    handler: async ({ user, params, body }) => {
      const order = await soldOrder(user, params.orderId);
      if (body.status === "confirmed_receipt") {
        throw forbidden("Only the buyer can confirm receipt.", "BUYER_CONFIRMATION_REQUIRED");
      }
      if (nextStepOf(order) !== body.status) {
        throw conflict("INVALID_STATUS_TRANSITION", `Cannot move an order from ${order.status} to ${body.status}.`, {
          from: order.status,
          to: body.status,
          allowed: nextStepOf(order),
        });
      }

      await moveOrderByHand(order.id, order.status, body.status, user.id);

      return serializeOrder(await soldOrder(user, order.id));
    },
  });

  api.route({
    method: "post",
    path: "/orders/{orderId}/confirm-receipt",
    tags: ["Orders"],
    summary: "Buyer confirms receipt",
    description:
      "Sets status to `confirmed_receipt` and makes the order reviewable. Allowed once the supplier has accepted the order, and the buyer any delivery price (409 `PRICE_NOT_ACCEPTED`). Idempotent: confirming again returns the order unchanged.",
    access: "authenticated",
    params: S.OrderParams,
    response: { status: 200, description: "Confirmed order.", schema: S.Order },
    errors: [404, 409],
    handler: async ({ user, params }) => {
      const order = await boughtOrder(user, params.orderId);
      if (order.status === "confirmed_receipt") return serializeOrder(order);
      if (!CONFIRMABLE.includes(order.status)) {
        throw conflict("ORDER_NOT_ACCEPTED", "The supplier has not accepted this order yet.");
      }

      await receiveOrder(order.id, CONFIRMABLE, user.id);

      return serializeOrder(await visibleOrder(user, order.id));
    },
  });
}
