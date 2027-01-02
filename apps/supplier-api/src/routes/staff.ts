import { prisma, type Prisma } from "@stroybazaar/db";
import { assertPhoneAllowed, conflict, forbidden, isMasterOf, linkStaff, lockStaff, notFound, type ApiRouter, type AuthUser, type SupplierHeaders } from "@stroybazaar/server";
import * as S from "../schemas";
import { SupplierHeader, supplierIdOf } from "../supplier";

const notMaster = () => forbidden("Only a master can manage the supplier's staff.", "NOT_MASTER");

// The account's own name stays out: a supplier sees only the name given here.
const withAccount = { user: { select: { phone: true, phoneVerifiedAt: true, passwordHash: true } } } satisfies Prisma.StaffMembershipInclude;
type Member = Prisma.StaffMembershipGetPayload<{ include: typeof withAccount }>;

const serialize = (member: Member, viewer: AuthUser) => ({
  userId: member.userId,
  phone: member.user.phone,
  name: member.name,
  isMaster: member.isMaster,
  isYou: member.userId === viewer.id,
  // Without a password the first sign-in needs a code, which proves the number.
  unconfirmed: member.user.passwordHash !== null && member.user.phoneVerifiedAt === null,
  addedAt: member.createdAt.toISOString(),
});

/** Runs `work` as a master, with the supplier's staff locked; checked under the lock, so a master removed meanwhile can't go on. */
async function asMaster<T>(user: AuthUser, headers: SupplierHeaders, work: (tx: Prisma.TransactionClient, supplierId: string) => Promise<T>): Promise<T> {
  const supplierId = supplierIdOf(user, headers);
  return prisma.$transaction(async (tx) => {
    await lockStaff(tx, supplierId);
    if (!(await isMasterOf(user.id, supplierId, tx))) throw notMaster();
    return work(tx, supplierId);
  });
}

async function memberOf(tx: Prisma.TransactionClient, supplierId: string, userId: string) {
  const member = await tx.staffMembership.findUnique({ where: { userId_supplierId: { userId, supplierId } } });
  if (!member) throw notFound("Staff member");
  return member;
}

async function assertAnotherMaster(tx: Prisma.TransactionClient, supplierId: string, userId: string) {
  const others = await tx.staffMembership.count({ where: { supplierId, isMaster: true, userId: { not: userId } } });
  if (others === 0) throw conflict("LAST_MASTER", "Make someone else a master first: a supplier always needs one.");
}

/** A master adds and removes the supplier's staff. Admins can do the same on admin-api. */
export function registerStaffRoutes(api: ApiRouter) {
  const common = { tags: ["Staff"], access: "authenticated" as const, headers: SupplierHeader };

  api.route({
    ...common,
    method: "get",
    path: "/staff",
    summary: "Your supplier's staff (masters only)",
    response: { status: 200, description: "OK, oldest first.", schema: S.StaffMember.array() },
    errors: [403, 409],
    handler: async ({ user, headers }) => {
      const supplierId = supplierIdOf(user, headers);
      if (!(await isMasterOf(user.id, supplierId))) throw notMaster();
      const members = await prisma.staffMembership.findMany({ where: { supplierId }, include: withAccount, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
      return members.map((member) => serialize(member, user));
    },
  });

  api.route({
    ...common,
    method: "post",
    path: "/staff",
    summary: "Add a staff member by phone number (masters only)",
    description:
      "They can do everything here except manage staff. Creates an account if the number has none: the person chooses a password at the first sign-in, after a code. An account that exists keeps its own name. 409 `ALREADY_STAFF`, 403 `NOT_MASTER` or `COUNTRY_NOT_ALLOWED`.",
    body: S.NewStaffMember,
    response: { status: 201, description: "Added.", schema: S.StaffMember },
    errors: [403, 409, 422],
    handler: async ({ user, headers, body }) => {
      await assertPhoneAllowed(body.phone);
      const member = await asMaster(user, headers, async (tx, supplierId) => {
        const { member: linked, added } = await linkStaff(tx, supplierId, body);
        if (!added) throw conflict("ALREADY_STAFF", "This person is already on your staff.");
        return tx.staffMembership.findUniqueOrThrow({ where: { id: linked.id }, include: withAccount });
      });
      console.info(`[staff] linked user=${member.userId} supplier=${member.supplierId} by=${user.id}`);
      return serialize(member, user);
    },
  });

  api.route({
    ...common,
    method: "patch",
    path: "/staff/{userId}",
    summary: "Make a staff member a master, or no longer one (masters only)",
    description: "A supplier can have several masters, and always has one: 409 `LAST_MASTER`.",
    params: S.StaffParams,
    body: S.StaffMemberUpdate,
    response: { status: 200, description: "Changed.", schema: S.StaffMember },
    errors: [403, 404, 409],
    handler: async ({ user, headers, params, body }) => {
      const member = await asMaster(user, headers, async (tx, supplierId) => {
        const { id } = await memberOf(tx, supplierId, params.userId);
        if (!body.isMaster) await assertAnotherMaster(tx, supplierId, params.userId);
        return tx.staffMembership.update({ where: { id }, data: { isMaster: body.isMaster }, include: withAccount });
      });
      console.info(`[staff] master=${body.isMaster} user=${member.userId} supplier=${member.supplierId} by=${user.id}`);
      return serialize(member, user);
    },
  });

  api.route({
    ...common,
    method: "delete",
    path: "/staff/{userId}",
    summary: "Remove a staff member (masters only)",
    description: "They lose access to this supplier at once, and keep their account. 409 `LAST_MASTER`.",
    params: S.StaffParams,
    response: { status: 204, description: "Removed." },
    errors: [403, 404, 409],
    handler: async ({ user, headers, params }) => {
      await asMaster(user, headers, async (tx, supplierId) => {
        const member = await memberOf(tx, supplierId, params.userId);
        if (member.isMaster) await assertAnotherMaster(tx, supplierId, params.userId);
        await tx.staffMembership.delete({ where: { id: member.id } });
        console.info(`[staff] unlinked user=${params.userId} supplier=${supplierId} by=${user.id}`);
      });
    },
  });
}
