import { prisma } from "@stroybazaar/db";
import { tajikToday } from "@stroybazaar/shared";
import { ASSISTANT_MODELS, DEFAULT_MODEL } from "./claude";

export type LimitReason = "daily_limit" | "monthly_limit";

const DEFAULTS = { enabled: true, model: DEFAULT_MODEL, dailyUsd: 1, monthlyUsd: 50, userDailyTokens: 100_000, userFreeze: true };

export async function loadSettings() {
  const row = await prisma.assistantSettings.findUnique({ where: { id: 1 } });
  // A model taken off the list since it was chosen.
  const model = ASSISTANT_MODELS.find((m) => m === row?.model) ?? DEFAULT_MODEL;
  return row ? { enabled: row.enabled, model, dailyUsd: Number(row.dailyUsd), monthlyUsd: Number(row.monthlyUsd), userDailyTokens: row.userDailyTokens, userFreeze: row.userFreeze } : DEFAULTS;
}

const startOf = (day: string) => new Date(`${day}T00:00:00+05:00`);
/** When Tajikistan's current day and calendar month began. */
export const dayStart = (now = new Date()) => startOf(tajikToday(now));
export const monthStart = (now = new Date()) => startOf(`${tajikToday(now).slice(0, 7)}-01`);

export async function spent(since: Date, supplierId?: string) {
  const { _sum } = await prisma.assistantUsage.aggregate({ where: { createdAt: { gte: since }, supplierId }, _sum: { costUsd: true } });
  return Number(_sum.costUsd ?? 0);
}

/**
 * Whether the person has used up their own tokens for today, at all their suppliers together. Asked only when a message
 * is sent, so an answer that has begun is finished. What Claude reads again from its cache isn't counted: it costs next
 * to nothing, and a long chat would use up the day by itself.
 */
export async function isFrozen(userId: string): Promise<boolean> {
  const { userFreeze, userDailyTokens } = await loadSettings();
  if (!userFreeze) return false;
  const { _sum } = await prisma.assistantUsage.aggregate({
    where: { userId, createdAt: { gte: dayStart() } },
    _sum: { inputTokens: true, outputTokens: true, cacheWriteTokens: true },
  });
  return (_sum.inputTokens ?? 0) + (_sum.outputTokens ?? 0) + (_sum.cacheWriteTokens ?? 0) >= userDailyTokens;
}

/** Which limit is used up, if any. Checked before every request to Claude, so only the last one can pass it. */
export async function reachedLimit(supplierId: string): Promise<LimitReason | null> {
  const [settings, today, month] = await Promise.all([loadSettings(), spent(dayStart(), supplierId), spent(monthStart())]);
  if (month >= settings.monthlyUsd) return "monthly_limit";
  return today >= settings.dailyUsd ? "daily_limit" : null;
}
