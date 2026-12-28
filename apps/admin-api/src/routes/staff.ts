import { prisma } from "@stroybazaar/db";
import { assertPhoneAllowed, notFound, z, type ApiRouter } from "@stroybazaar/server";
import * as S from "../schemas";
import { serializeUser, userInclude } from "./users";

async function assertSupplier(supplierId: string) {
  const supplier = await prisma.supplier.findUnique({ where: { id: supplierId }, select: { id: true } });
  if (!supplier) throw notFound("Supplier");
}

/**
 * Staff logins: the phone numbers that can sign in to the supplier app for a supplier.
 * Login itself is the normal SMS code flow on auth-api; these routes only decide
 * which numbers belong to which supplier.
 */
export function registerStaffRoutes(api: ApiRouter) {
  api.route({
    method: "get",
    path: "/suppliers/{supplierId}/staff",
    tags: ["Suppliers"],
    summary: "List a supplier's staff logins",
    access: ["admin"],
    params: S.SupplierParams,
    response: { status: 200, description: "OK, oldest first.", schema: z.array(S.AdminUser) },
    errors: [404],
    handler: async ({ params }) => {
      await assertSupplier(params.supplierId);
      const memberships = await prisma.staffMembership.findMany({
        where: { supplierId: params.supplierId },
        include: { user: { include: userInclude } },
        orderBy: { createdAt: "asc" },
      });
      return memberships.map((m) => serializeUser(m.user));
    },
  });

  api.route({
    method: "post",
    path: "/suppliers/{supplierId}/staff",
    tags: ["Suppliers"],
    summary: "Give a phone number a staff login for this supplier",
    description:
      "Creates the account if the number has never logged in, or adds this supplier to an existing account. One person can be staff of several suppliers and can still buy as themselves. The person then logs in to the supplier app with an SMS code. Adding a number that is already staff here returns it unchanged.",
    access: ["admin"],
    params: S.SupplierParams,
    body: S.AddStaffRequest,
    response: { status: 201, description: "Staff login.", schema: S.AdminUser },
    errors: [403, 404, 422],
    handler: async ({ params, body }) => {
      await assertPhoneAllowed(body.phone);
      await assertSupplier(params.supplierId);
      const { id } = await prisma.user.upsert({
        where: { phone: body.phone },
        update: body.name ? { name: body.name } : {},
        create: { phone: body.phone, name: body.name ?? null },
      });
      await prisma.staffMembership.upsert({
        where: { userId_supplierId: { userId: id, supplierId: params.supplierId } },
        update: {},
        create: { userId: id, supplierId: params.supplierId },
      });
      const user = await prisma.user.findUniqueOrThrow({ where: { id }, include: userInclude });
      console.info(`[staff] linked user=${id} supplier=${params.supplierId}`);
      return serializeUser(user);
    },
  });

  api.route({
    method: "delete",
    path: "/suppliers/{supplierId}/staff/{userId}",
    tags: ["Suppliers"],
    summary: "Remove a staff login",
    description:
      "The account loses access to this supplier immediately, since memberships are checked on every request. It keeps its other suppliers and its buyer history.",
    access: ["admin"],
    params: S.StaffParams,
    response: { status: 204, description: "Removed." },
    errors: [404],
    handler: async ({ params }) => {
      const removed = await prisma.staffMembership.deleteMany({
        where: { userId: params.userId, supplierId: params.supplierId },
      });
      if (removed.count === 0) throw notFound("Staff login");
      console.info(`[staff] unlinked user=${params.userId} supplier=${params.supplierId}`);
    },
  });
}
