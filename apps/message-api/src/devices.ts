// Phones with the buyer or supplier app: recorded at sign-in, and where pushes go.
import { prisma, type Device } from "@stroybazaar/db";

/**
 * The user's phones that pushes reach, oldest first: those recorded since the account's sessions were last ended
 * (logout everywhere, a password change or reset bumps tokenVersion), so a phone that was signed out gets nothing
 * until it signs in again.
 */
export async function currentDevices(userId: string, app?: "buyer" | "supplier"): Promise<Device[]> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { tokenVersion: true } });
  if (!user) return [];
  return prisma.device.findMany({
    where: { userId, tokenVersion: { gte: user.tokenVersion }, ...(app && { app }) },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
}

/**
 * Records the phone for the signed-in account. A phone moves to whoever signs in on it last, and an older row with
 * the same push address (the app was reinstalled and made a new device id) is dropped, so a previous account's
 * pushes never reach the phone.
 */
export async function recordDevice(
  user: { id: string; tokenVersion: number },
  device: { deviceId: string; app: "buyer" | "supplier"; platform: "ios" | "android"; pushToken: string; appVersion?: string },
): Promise<void> {
  const data = {
    userId: user.id,
    app: device.app,
    platform: device.platform,
    pushToken: device.pushToken,
    appVersion: device.appVersion ?? null,
    tokenVersion: user.tokenVersion,
    lastSeenAt: new Date(),
  };
  await prisma.$transaction([
    prisma.device.deleteMany({ where: { pushToken: device.pushToken, deviceId: { not: device.deviceId } } }),
    prisma.device.upsert({ where: { deviceId: device.deviceId }, update: data, create: { deviceId: device.deviceId, ...data } }),
  ]);
}

/** Forgets the phone when its account signs out on it; false when it isn't that account's. */
export async function forgetDevice(userId: string, deviceId: string): Promise<boolean> {
  const { count } = await prisma.device.deleteMany({ where: { deviceId, userId } });
  return count > 0;
}
