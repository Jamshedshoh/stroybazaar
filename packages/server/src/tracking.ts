// Following a delivery: what tracker-api and the services that move orders both need to know.
import { prisma, type DeliveryWay, type Prisma, type Tracking } from "@stroybazaar/db";
import type { AuthUser } from "./auth";
import { forbidden } from "./errors";

/** Only orders the supplier brings; the buyer's own pickup and the old load board can't be followed. */
export const canTrack = ({ way }: { way: DeliveryWay }) => way === "supplier" || way === "supplier_priced";

/** Whether the buyer can follow this order: the order's own choice, else the supplier's for every delivery. */
export const isTracked = (order: { way: DeliveryWay; tracking: Pick<Tracking, "chosen"> | null; supplier: { trackDeliveries: boolean } }) =>
  canTrack(order) && (order.tracking?.chosen ?? order.supplier.trackDeliveries);

/** The delivery is over, or nobody may see the truck any more. Call it under the order's lock, so no new position slips in. */
export const forgetPosition = (tx: Prisma.TransactionClient, order: Prisma.OrderWhereInput) => tx.position.deleteMany({ where: { order } });

/** Another driver, or none: what the one before said no longer counts, nor where they are. A time the supplier gave stays. */
export async function forgetDriver(tx: Prisma.TransactionClient, order: Prisma.OrderWhereInput): Promise<void> {
  await tx.tracking.updateMany({ where: { order }, data: { nextAt: null } });
  await tx.tracking.updateMany({ where: { order, arriveBy: "driver" }, data: { arriveAt: null, arriveBy: null } });
  await forgetPosition(tx, order);
}

/**
 * The number that makes this person a supplier's driver. Anyone can sign up with any number while the sign-up code is off,
 * so a code must have proved it before they see or change orders.
 */
export async function provedPhone(user: AuthUser): Promise<string> {
  const { phone, phoneVerifiedAt } = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { phone: true, phoneVerifiedAt: true } });
  if (!phoneVerifiedAt) throw forbidden("Prove your phone number with a code first.", "PHONE_NOT_PROVED");
  return phone;
}
