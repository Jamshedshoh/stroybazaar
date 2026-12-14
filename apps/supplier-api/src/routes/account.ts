import { prisma } from "@stroybazaar/db";
import { z, type ApiRouter } from "@stroybazaar/server";
import * as S from "../schemas";
import { serializeCategory, serializeSupplier } from "../serializers";
import { supplierIdOf, supplierOf } from "../supplier";

const DAY_MS = 24 * 60 * 60 * 1000;

export function registerAccountRoutes(api: ApiRouter) {
  api.route({
    method: "get",
    path: "/me",
    tags: ["Account"],
    summary: "The signed-in staff member and their supplier",
    access: "authenticated",
    response: { status: 200, description: "OK.", schema: S.Me },
    errors: [403],
    handler: async ({ user }) => ({
      user: { id: user.id, phone: user.phone, name: user.name, language: user.language },
      supplier: serializeSupplier(await supplierOf(user)),
    }),
  });

  api.route({
    method: "get",
    path: "/dashboard",
    tags: ["Account"],
    summary: "Counts and revenue for the dashboard overview",
    access: "authenticated",
    response: { status: 200, description: "OK.", schema: S.Dashboard },
    errors: [403],
    handler: async ({ user }) => {
      const supplierId = supplierIdOf(user);
      const undecided = { status: { in: ["open" as const, "quoted" as const] } };

      const [products, outOfStock, awaitingQuote, quoted, decided, orders, revenue30, revenueAll] =
        await Promise.all([
          prisma.product.groupBy({ by: ["active"], where: { supplierId }, _count: true }),
          prisma.product.count({ where: { supplierId, active: true, stock: 0 } }),
          prisma.rfq.count({ where: { ...undecided, quotes: { none: { supplierId } } } }),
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
    response: { status: 200, description: "OK.", schema: z.array(S.Category) },
    errors: [403],
    handler: async ({ user }) => {
      supplierIdOf(user);
      const categories = await prisma.category.findMany({ orderBy: [{ sortOrder: "asc" }, { id: "asc" }] });
      return categories.map(serializeCategory);
    },
  });
}
