import { prisma } from "@stroybazaar/db";
import { conflict, notFound, z, type ApiRouter } from "@stroybazaar/server";
import * as S from "../schemas";
import { serializeUser } from "./users";

async function assertSupplier(supplierId: string) {
  const supplier = await prisma.supplier.findUnique({ where: { id: supplierId }, select: { id: true } });
  if (!supplier) throw notFound("Supplier");
}

/**
 * Staff logins: the phone numbers that can sign in to the supplier app for a supplier.
 * Login itself is the normal SMS code flow on the public API; these routes only decide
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
      const staff = await prisma.user.findMany({
        where: { supplierId: params.supplierId, role: "supplier" },
        orderBy: { createdAt: "asc" },
      });
      return staff.map(serializeUser);
    },
  });

  api.route({
    method: "post",
    path: "/suppliers/{supplierId}/staff",
    tags: ["Suppliers"],
    summary: "Give a phone number a staff login for this supplier",
    description:
      "Creates the account if the number has never logged in, or turns an existing buyer account into staff. The person then logs in to the supplier app with an SMS code. Adding a number that is already staff here returns it unchanged.",
    access: ["admin"],
    params: S.SupplierParams,
    body: S.AddStaffRequest,
    response: { status: 201, description: "Staff login.", schema: S.AdminUser },
    errors: [404, 409],
    handler: async ({ params, body }) => {
      await assertSupplier(params.supplierId);
      const existing = await prisma.user.findUnique({ where: { phone: body.phone } });

      if (existing?.role === "admin") {
        throw conflict("USER_IS_ADMIN", "This number belongs to a moderator account.");
      }
      if (existing?.role === "supplier" && existing.supplierId && existing.supplierId !== params.supplierId) {
        throw conflict("STAFF_OF_OTHER_SUPPLIER", "This number is already staff of another supplier.", {
          supplierId: existing.supplierId,
        });
      }

      const user = await prisma.user.upsert({
        where: { phone: body.phone },
        update: { role: "supplier", supplierId: params.supplierId, ...(body.name && { name: body.name }) },
        create: { phone: body.phone, role: "supplier", supplierId: params.supplierId, name: body.name ?? null },
      });
      console.info(`[staff] linked user=${user.id} supplier=${params.supplierId}`);
      return serializeUser(user);
    },
  });

  api.route({
    method: "delete",
    path: "/suppliers/{supplierId}/staff/{userId}",
    tags: ["Suppliers"],
    summary: "Remove a staff login",
    description:
      "The account becomes an ordinary buyer account again and loses supplier app access immediately, since roles are checked on every request.",
    access: ["admin"],
    params: S.StaffParams,
    response: { status: 204, description: "Removed." },
    errors: [404],
    handler: async ({ params }) => {
      const removed = await prisma.user.updateMany({
        where: { id: params.userId, supplierId: params.supplierId, role: "supplier" },
        data: { role: "buyer", supplierId: null },
      });
      if (removed.count === 0) throw notFound("Staff login");
      console.info(`[staff] unlinked user=${params.userId} supplier=${params.supplierId}`);
    },
  });
}
