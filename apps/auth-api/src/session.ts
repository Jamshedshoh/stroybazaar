import { prisma } from "@stroybazaar/db";
import { signAccessToken } from "@stroybazaar/server";
import { serializeUser, type LoginApp } from "./account";

type Account = Parameters<typeof serializeUser>[0];

/** Records the login with its app and returns the token every API accepts. */
export async function startSession(user: Account, app: LoginApp, how: string) {
  const now = new Date();
  await prisma.$transaction([
    prisma.login.create({ data: { userId: user.id, app, createdAt: now } }),
    prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: now } }),
  ]);
  const { token, expiresAt } = await signAccessToken(user.id, user.tokenVersion);
  console.info(`[auth] login app=${app} ${how} user=${user.id}`);
  return { token, tokenType: "Bearer" as const, expiresAt: expiresAt.toISOString(), user: serializeUser(user) };
}
