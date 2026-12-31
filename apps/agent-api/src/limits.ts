import { prisma } from "@stroybazaar/db";
import { loadPaymentSettings, passLimitReached, premiumAccess } from "@stroybazaar/server";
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

export async function spent(since: Date, where: { supplierId?: string; onPass?: boolean } = {}) {
  const { _sum } = await prisma.assistantUsage.aggregate({ where: { createdAt: { gte: since }, ...where }, _sum: { costUsd: true } });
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

/** Whether the supplier has a pass, and whether what they use now counts on it. */
export async function usesPass(supplierId: string) {
  const access = await premiumAccess(supplierId, "assistant");
  const onPass = access.hasPass && !(await passLimitReached(supplierId, access, (await loadPaymentSettings()).passUsd));
  return { open: access.state === "open", hasPass: access.hasPass, onPass };
}

/** Which limit is used up, if any. Checked before every request to Claude, so only the last one can pass it. */
export async function reachedLimit(supplierId: string): Promise<LimitReason | null> {
  const [settings, today, { open, hasPass, onPass }] = await Promise.all([loadSettings(), spent(dayStart(), { supplierId }), usesPass(supplierId)]);
  // Who paid has a limit of their own: what others used never stops them. Once it is used up, they share the free use if there is any.
  if (!onPass && ((hasPass && !open) || (await spent(monthStart(), { onPass: false })) >= settings.monthlyUsd)) return "monthly_limit";
  return today >= settings.dailyUsd ? "daily_limit" : null;
}

/** What the supplier has of the assistant; undefined while it is free for everyone. */
export async function premiumOf(supplierId: string) {
  const access = await premiumAccess(supplierId, "assistant");
  if (access.state === "open") return undefined;
  const { prices, passUsd } = await loadPaymentSettings();
  return {
    state: access.state,
    hasPass: access.hasPass,
    endsAt: access.endsAt?.toISOString() ?? null,
    price: prices.find((p) => p.feature === "assistant")!.price,
    limitReached: await passLimitReached(supplierId, access, passUsd),
  };
}
