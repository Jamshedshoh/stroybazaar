// Accounts, suppliers and orders are StroyBazaar's: delivery's own tables only keep their ids.
import { prisma } from "@stroybazaar/db";

/** Phones by account id, for showing a driver's to the supplier and the buyer. */
export async function phonesOf(drivers: ({ userId: string } | null)[]): Promise<(userId: string) => string> {
  const ids = [...new Set(drivers.flatMap((driver) => (driver ? [driver.userId] : [])))];
  const users = ids.length ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, phone: true } }) : [];
  const phones = new Map(users.map((user) => [user.id, user.phone]));
  return (userId) => phones.get(userId) ?? "";
}
