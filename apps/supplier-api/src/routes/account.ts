import { prisma } from "@stroybazaar/db";
import { z, type ApiRouter } from "@stroybazaar/server";
import * as S from "../schemas";
import { serializeCategory, serializeSupplier } from "../serializers";
import { activeSupplierId, SupplierHeader, supplierIdOf, supplierOf } from "../supplier";
import { filterFor } from "./rfqs";

const DAY_MS = 24 * 60 * 60 * 1000;

export function registerAccountRoutes(api: ApiRouter) {
  api.route({
    method: "get",
    path: "/me",
    tags: ["Account"],
    summary: "The signed-in staff member, the supplier they work as, and all their suppliers",
    description:
      "Works without `X-Supplier-Id` for staff of several suppliers: `supplier` is then null, and `suppliers` lists the choices.",
    access: "authenticated",
    headers: SupplierHeader,
    response: { status: 200, description: "OK.", schema: S.Me },
    errors: [403],
    handler: async ({ user, headers }) => {
      const activeId = activeSupplierId(user, headers);
      const suppliers = await prisma.supplier.findMany({ where: { id: { in: user.supplierIds } } });
      const byId = new Map(suppliers.map((s) => [s.id, s]));
      const active = activeId ? byId.get(activeId) : undefined;
      return {
        user: { id: user.id, phone: user.phone, email: user.email, name: user.name, language: user.language },
        supplier: active ? serializeSupplier(active) : null,
        suppliers: user.supplierIds.flatMap((id) => {
          const s = byId.get(id);
          return s ? [{ id: s.id, name: s.name, status: s.status }] : [];
        }),
      };
    },
  });

  api.route({
    method: "put",
    path: "/me/cities",
    tags: ["Account"],
    summary: "Choose the cities you serve",
    description:
      "Your listings appear to buyers in these cities, and you see quote requests from them. Requests you already quoted on stay visible after you leave a city.",
    access: "authenticated",
    headers: SupplierHeader,
    body: S.UpdateCitiesRequest,
    response: { status: 200, description: "Updated.", schema: S.SupplierProfile },
    errors: [403, 409],
    handler: async ({ user, headers, body }) => {
      const supplier = await prisma.supplier.update({
        where: { id: supplierIdOf(user, headers) },
        data: { cities: body.cities },
      });
      return serializeSupplier(supplier);
    },
  });

  api.route({
    method: "get",
    path: "/dashboard",
    tags: ["Account"],
    summary: "Counts and revenue for the dashboard overview",
    access: "authenticated",
    headers: SupplierHeader,
    response: { status: 200, description: "OK.", schema: S.Dashboard },
    errors: [403, 409],
    handler: async ({ user, headers }) => {
      const { id: supplierId, cities } = await supplierOf(user, headers);
      const undecided = { status: { in: ["open" as const, "quoted" as const] } };

      const [products, outOfStock, awaitingQuote, quoted, decided, orders, revenue30, revenueAll] =
        await Promise.all([
          prisma.product.groupBy({ by: ["active"], where: { supplierId }, _count: true }),
          prisma.product.count({ where: { supplierId, active: true, stock: 0 } }),
          prisma.rfq.count({ where: filterFor(supplierId, cities, "open") }),
          prisma.rfq.count({ where: { ...undecided, quotes: { some: { supplierId } } } }),
          prisma.quote.findMany({
            where: { supplierId, rfq: { status: "awarded" } },
            select: { id: true, rfq: { select: { awardedQuoteId: true } } },
          }),
          prisma.order.groupBy({ by: ["status"], where: { supplierId }, _count: true }),
          prisma.order.aggregate({
            where: { supplierId, status: "confirmed_receipt", receiptConfirmedAt: { gte: new Date(Date.now() - 30 * DAY_MS) } },
            _sum: { total: true },
          }),
          prisma.order.aggregate({ where: { supplierId, status: "confirmed_receipt" }, _sum: { total: true } }),
        ]);

      const productCount = (active: boolean) => products.find((p) => p.active === active)?._count ?? 0;
      const orderCount = (...statuses: string[]) =>
        orders.filter((o) => statuses.includes(o.status)).reduce((sum, o) => sum + o._count, 0);

      return {
        products: { active: productCount(true), hidden: productCount(false), outOfStock },
        rfqs: {
          awaitingQuote,
          quoted,
          won: decided.filter((quote) => quote.rfq.awardedQuoteId === quote.id).length,
        },
        orders: {
          toHandle: orderCount("placed", "confirmed", "out_for_delivery"),
          awaitingReceipt: orderCount("delivered"),
          completed: orderCount("confirmed_receipt"),
        },
        revenue: {
          last30Days: Number(revenue30._sum.total ?? 0),
          allTime: Number(revenueAll._sum.total ?? 0),
        },
      };
    },
  });

  api.route({
    method: "get",
    path: "/categories",
    tags: ["Account"],
    summary: "Platform categories to list products under",
    access: "authenticated",
    headers: SupplierHeader,
    response: { status: 200, description: "OK.", schema: z.array(S.Category) },
    errors: [403, 409],
    handler: async ({ user, headers }) => {
      supplierIdOf(user, headers);
      const categories = await prisma.category.findMany({ orderBy: [{ sortOrder: "asc" }, { id: "asc" }] });
      return categories.map(serializeCategory);
    },
  });
}
