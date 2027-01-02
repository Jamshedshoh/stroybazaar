import { prisma, type Prisma, type StaffMembership } from "@stroybazaar/db";

type Tx = Prisma.TransactionClient;

/** One change of a supplier's staff at a time: two masters stepping down together must not both succeed. */
export async function lockStaff(tx: Tx, supplierId: string): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM "Supplier" WHERE "id" = ${supplierId} FOR UPDATE`;
}

/**
 * Makes a phone number staff of a supplier whose staff are locked, with a new account if it has none. An existing
 * account keeps its own name; `name` is what it is called here. The supplier's first staff member is its master.
 */
export async function linkStaff(tx: Tx, supplierId: string, { phone, name }: { phone: string; name: string | null }): Promise<{ member: StaffMembership; added: boolean }> {
  const { id: userId } = await tx.user.upsert({ where: { phone }, update: {}, create: { phone, name }, select: { id: true } });
  const member = await tx.staffMembership.findUnique({ where: { userId_supplierId: { userId, supplierId } } });
  if (member) return { member, added: false };
  const isMaster = (await tx.staffMembership.count({ where: { supplierId } })) === 0;
  return { member: await tx.staffMembership.create({ data: { userId, supplierId, name, isMaster } }), added: true };
}

/** Whether the person manages this supplier's staff. */
export async function isMasterOf(userId: string, supplierId: string, db: Tx = prisma): Promise<boolean> {
  return (await db.staffMembership.findUnique({ where: { userId_supplierId: { userId, supplierId } }, select: { isMaster: true } }))?.isMaster ?? false;
}
