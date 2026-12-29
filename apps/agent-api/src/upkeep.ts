import { prisma } from "@stroybazaar/db";

const DAY_MS = 24 * 60 * 60 * 1000;
export const KEEP_DAYS = 90;

/** At start: answers a restart cut off won't come. The chats say so and take the next message. */
export async function recoverInterrupted() {
  await prisma.assistantConversation.updateMany({ where: { workingSince: { not: null } }, data: { workingSince: null, failure: "error" } });
}

/** Deletes chats 90 days after their last message, with their cards and photos, and photos never sent after a day. */
export async function cleanUp(now = new Date()) {
  await prisma.assistantConversation.deleteMany({ where: { updatedAt: { lt: new Date(now.getTime() - KEEP_DAYS * DAY_MS) }, workingSince: null } });
  await prisma.assistantFile.deleteMany({ where: { conversationId: null, createdAt: { lt: new Date(now.getTime() - DAY_MS) } } });
}
