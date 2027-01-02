import { prisma, type Prisma } from "@stroybazaar/db";
import { assertPhoneAllowed, linkStaff, lockStaff, notFound, z, type ApiRouter } from "@stroybazaar/server";
import * as S from "../schemas";
import { serializeUser, userInclude } from "./users";

async function assertSupplier(supplierId: string) {
  const supplier = await prisma.supplier.findUnique({ where: { id: supplierId }, select: { id: true } });
  if (!supplier) throw notFound("Supplier");
}

const withUser = { user: { include: userInclude } } satisfies Prisma.StaffMembershipInclude;
const serializeStaff = (member: Prisma.StaffMembershipGetPayload<{ include: typeof withUser }>) => ({ ...serializeUser(member.user), staffName: member.name, isMaster: member.isMaster });

/**
 * Staff logins: the phone numbers that can sign in to the supplier app for a supplier.
 * Login itself is the normal SMS code flow on auth-api; these routes only decide
 * which numbers belong to which supplier. A supplier's masters do the same on supplier-api.
 */
export function registerStaffRoutes(api: ApiRouter) {
  api.route({
    method: "get",
    path: "/suppliers/{supplierId}/staff",
    tags: ["Suppliers"],
    summary: "List a supplier's staff logins",
    access: ["admin"],
    params: S.SupplierParams,
    response: { status: 200, description: "OK, oldest first.", schema: z.array(S.StaffLogin) },
    errors: [404],
    handler: async ({ params }) => {
      await assertSupplier(params.supplierId);
      const memberships = await prisma.staffMembership.findMany({
        where: { supplierId: params.supplierId },
        include: withUser,
        orderBy: { createdAt: "asc" },
      });
      return memberships.map(serializeStaff);
    },
  });

  api.route({
    method: "post",
    path: "/suppliers/{supplierId}/staff",
    tags: ["Suppliers"],
    summary: "Give a phone number a staff login for this supplier",
    description:
      "Creates the account if the number has never logged in, or adds this supplier to an existing account. One person can be staff of several suppliers and can still buy as themselves. The person then logs in to the supplier app with an SMS code. The first staff member is the supplier's master, who can add and remove the others. `name` is what the supplier calls them: an existing account keeps its own. Adding a number that is already staff here changes only that name, if given.",
    access: ["admin"],
    params: S.SupplierParams,
    body: S.AddStaffRequest,
    response: { status: 201, description: "Staff login.", schema: S.StaffLogin },
    errors: [403, 404, 422],
    handler: async ({ params, body }) => {
      await assertPhoneAllowed(body.phone);
      await assertSupplier(params.supplierId);
      const member = await prisma.$transaction(async (tx) => {
        await lockStaff(tx, params.supplierId);
        const { member: linked, added } = await linkStaff(tx, params.supplierId, { phone: body.phone, name: body.name ?? null });
        return tx.staffMembership.update({ where: { id: linked.id }, data: !added && body.name ? { name: body.name } : {}, include: withUser });
      });
      console.info(`[staff] linked user=${member.userId} supplier=${params.supplierId}`);
      return serializeStaff(member);
    },
  });

  api.route({
    method: "patch",
    path: "/suppliers/{supplierId}/staff/{userId}",
    tags: ["Suppliers"],
    summary: "Make a staff member the supplier's master, or no longer one",
    description: "A supplier can have several masters. Admins may also take it from the last one, which the supplier can't.",
    access: ["admin"],
    params: S.StaffParams,
    body: S.UpdateStaffRequest,
    response: { status: 200, description: "Changed.", schema: S.StaffLogin },
    errors: [404],
    handler: async ({ params, body }) => {
      const member = await prisma.$transaction(async (tx) => {
        await lockStaff(tx, params.supplierId);
        const where = { userId_supplierId: params };
        if (!(await tx.staffMembership.findUnique({ where }))) throw notFound("Staff login");
        return tx.staffMembership.update({ where, data: { isMaster: body.isMaster }, include: withUser });
      });
      console.info(`[staff] master=${body.isMaster} user=${params.userId} supplier=${params.supplierId}`);
      return serializeStaff(member);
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
      const removed = await prisma.$transaction(async (tx) => {
        await lockStaff(tx, params.supplierId);
        return tx.staffMembership.deleteMany({ where: params });
      });
      if (removed.count === 0) throw notFound("Staff login");
      console.info(`[staff] unlinked user=${params.userId} supplier=${params.supplierId}`);
    },
  });
}
