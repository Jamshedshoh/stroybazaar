import { prisma, Prisma, type OrderStatus } from "@stroybazaar/db";
import {
  activeDeals,
  conflict,
  forbidden,
  notFound,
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

/** Supplier/admin-driven transitions. `confirmed_receipt` is only reachable via confirm-receipt. */
const NEXT_STATUS: Partial<Record<OrderStatus, OrderStatus>> = {
  placed: "confirmed",
  confirmed: "out_for_delivery",
  out_for_delivery: "delivered",
};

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

export function registerOrderRoutes(api: ApiRouter, options: { commissionRate: number }) {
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
      return orders.map((order) => serializeOrder(order, user));
    },
  });

  api.route({
    method: "post",
    path: "/orders",
    tags: ["Orders"],
    summary: "Place a retail order",
    description:
      "Cash on delivery or bank transfer at launch (business model section 5). Unit prices and the total are recomputed from the current catalog, wholesale tiers and today's deals, exactly as `POST /cart/price` shows them; send that total as `expectedTotal` so a changed price is refused (409 `PRICES_CHANGED`) instead of charged. All lines must come from one supplier. A new order starts at `placed`; commission accrues only on receipt confirmation.",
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
          deliveryAddress: body.deliveryAddress,
          total,
          lines: { create: lines },
        },
        include: orderInclude,
      });
      return serializeOrder(order, user);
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
    handler: async ({ user, params }) => serializeOrder(await visibleOrder(user, params.orderId), user),
  });

  api.route({
    method: "patch",
    path: "/orders/{orderId}",
    tags: ["Orders"],
    summary: "Update order status (supplier staff and moderators)",
    description:
      "Moves the order one step: placed -> confirmed -> out_for_delivery -> delivered. Buyers use `/orders/{orderId}/confirm-receipt` instead.",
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
      if (NEXT_STATUS[order.status] !== body.status) {
        throw conflict("INVALID_STATUS_TRANSITION", `Cannot move an order from ${order.status} to ${body.status}.`, {
          from: order.status,
          to: body.status,
          allowed: NEXT_STATUS[order.status] ?? null,
        });
      }

      const updated = await prisma.order.updateMany({
        where: { id: order.id, status: order.status },
        data: { status: body.status },
      });
      if (updated.count === 0) throw conflict("ORDER_CHANGED", "The order was changed by someone else. Reload it.");

      return serializeOrder(await soldOrder(user, order.id), user);
    },
  });

  api.route({
    method: "post",
    path: "/orders/{orderId}/confirm-receipt",
    tags: ["Orders"],
    summary: "Buyer confirms receipt",
    description:
      "The core commission-leakage control (business model section 4). Sets status to `confirmed_receipt`, records the commission, and makes the order reviewable. Allowed once the supplier has accepted the order. Idempotent: confirming again returns the order unchanged.",
    access: "authenticated",
    params: S.OrderParams,
    response: { status: 200, description: "Confirmed order.", schema: S.Order },
    errors: [404, 409],
    handler: async ({ user, params }) => {
      const order = await boughtOrder(user, params.orderId);
      if (order.status === "confirmed_receipt") return serializeOrder(order, user);
      if (!CONFIRMABLE.includes(order.status)) {
        throw conflict("ORDER_NOT_ACCEPTED", "The supplier has not accepted this order yet.");
      }

      const rate = new Prisma.Decimal(options.commissionRate);
      await prisma.$transaction(async (tx) => {
        const updated = await tx.order.updateMany({
          where: { id: order.id, status: { in: CONFIRMABLE } },
          data: { status: "confirmed_receipt", receiptConfirmedAt: new Date() },
        });
        // A concurrent request already confirmed it; nothing more to record.
        if (updated.count === 0) return;
        await tx.commission.create({
          data: { orderId: order.id, rate, amount: roundMoney(order.total.times(rate)) },
        });
      });

      return serializeOrder(await visibleOrder(user, order.id), user);
    },
  });
}
