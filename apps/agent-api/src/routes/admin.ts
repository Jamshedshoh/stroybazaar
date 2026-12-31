import { prisma } from "@stroybazaar/db";
import type { ApiRouter } from "@stroybazaar/server";
import type { Ask } from "../claude";
import { loadSettings, monthStart, spent } from "../limits";
import * as S from "../schemas";

const TOP = 10;

async function describeSettings(ask: Ask | null) {
  const since = monthStart();
  const [settings, row, monthUsd, top] = await Promise.all([
    loadSettings(),
    prisma.assistantSettings.findUnique({ where: { id: 1 } }),
    spent(since),
    prisma.assistantUsage.groupBy({ by: ["supplierId"], where: { createdAt: { gte: since } }, _sum: { costUsd: true }, orderBy: { _sum: { costUsd: "desc" } }, take: TOP }),
  ]);
  const [suppliers, updatedBy] = await Promise.all([
    prisma.supplier.findMany({ where: { id: { in: top.map((t) => t.supplierId) } }, select: { id: true, name: true } }),
    row?.updatedById ? prisma.user.findUnique({ where: { id: row.updatedById }, select: { id: true, name: true, phone: true } }) : null,
  ]);
  const passes = await prisma.premiumPass.groupBy({ by: ["supplierId"], where: { feature: "assistant", source: { not: "trial" }, endsAt: { gt: new Date() } } });
  return {
    ...settings,
    suppliersWithPass: passes.length,
    setUp: !!ask,
    monthUsd,
    topSuppliers: top.map((t) => ({ id: t.supplierId, name: suppliers.find((s) => s.id === t.supplierId)?.name ?? null, monthUsd: Number(t._sum.costUsd) })),
    updatedAt: row?.updatedAt.toISOString() ?? null,
    updatedBy,
  };
}

export function registerAdminRoutes(api: ApiRouter, { ask }: { ask: Ask | null }) {
  const common = { path: "/admin/settings", tags: ["Admin"], access: ["admin" as const] };

  api.route({
    ...common,
    method: "get",
    summary: "The assistant's model and limits, and what it has cost this month",
    response: { status: 200, description: "OK.", schema: S.Settings },
    handler: () => describeSettings(ask),
  });

  api.route({
    ...common,
    method: "put",
    summary: "Change the model or the limits, or switch the assistant off",
    description: "Applies from the next message. Records the admin who changed them.",
    body: S.UpdateSettings,
    response: { status: 200, description: "Saved.", schema: S.Settings },
    handler: async ({ user, body }) => {
      const data = { ...body, updatedById: user.id };
      await prisma.assistantSettings.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
      console.info(`[admin] assistant settings enabled=${body.enabled} model=${body.model} dailyUsd=${body.dailyUsd} monthlyUsd=${body.monthlyUsd} userDailyTokens=${body.userDailyTokens} userFreeze=${body.userFreeze} by=${user.id}`);
      return describeSettings(ask);
    },
  });
}
