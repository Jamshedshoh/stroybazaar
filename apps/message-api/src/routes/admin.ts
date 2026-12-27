import { prisma, type MessageChannel, type Prisma } from "@stroybazaar/db";
import { tajikDayStart, type ApiRouter } from "@stroybazaar/server";
import { addDays, tajikToday } from "@stroybazaar/shared";
import type { Providers } from "../providers/types";
import * as S from "../schemas";
import { sendMessage, type SendInput } from "../send";
import { loadMessageSettings, saveMessageSettings } from "../settings";

const CHANNELS: MessageChannel[] = ["sms", "email", "push"];

/** Sums of TJS amounts, kept to the 4 decimals the log stores. */
const tjs = (value: number) => Math.round(value * 10_000) / 10_000;

async function settingsPayload() {
  const settings = await loadMessageSettings();
  const updatedBy = settings.updatedById
    ? await prisma.user.findUnique({ where: { id: settings.updatedById }, select: { id: true, name: true, phone: true } })
    : null;
  return {
    smsPartPrice: settings.smsPartPrice,
    twilioSmsPartPrice: settings.twilioSmsPartPrice,
    telnyxSmsPartPrice: settings.telnyxSmsPartPrice,
    emailPrice: settings.emailPrice,
    updatedAt: settings.updatedAt?.toISOString() ?? null,
    updatedBy,
  };
}

export function registerAdminRoutes(api: ApiRouter, deps: { providers: Providers }) {
  const { providers } = deps;

  api.route({
    method: "get",
    path: "/admin/overview",
    tags: ["Admin"],
    summary: "Each channel's provider, this month's totals, and the SMS balance",
    access: ["admin"],
    response: { status: 200, description: "The overview.", schema: S.AdminOverview },
    handler: async () => {
      const since = tajikDayStart(`${tajikToday().slice(0, 7)}-01`);
      const groups = await prisma.message.groupBy({
        by: ["channel", "status"],
        where: { createdAt: { gte: since } },
        _count: { _all: true },
        _sum: { cost: true },
      });
      const channels = CHANNELS.map((channel) => {
        const rows = groups.filter((g) => g.channel === channel);
        const provider = providers[channel].name;
        return {
          channel,
          provider,
          logOnly: provider === "console",
          month: {
            count: rows.reduce((n, g) => n + g._count._all, 0),
            failed: rows.filter((g) => g.status === "failed").reduce((n, g) => n + g._count._all, 0),
            cost: tjs(rows.reduce((sum, g) => sum + Number(g._sum.cost ?? 0), 0)),
          },
        };
      });

      let balance: { provider: string; amount: number; currency: string } | null = null;
      if (providers.sms.balance) {
        try {
          balance = { provider: providers.sms.name, ...(await providers.sms.balance()) };
        } catch (error) {
          console.warn(`[admin] SMS balance unavailable: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      return { channels, balance };
    },
  });

  api.route({
    method: "get",
    path: "/admin/messages",
    tags: ["Admin"],
    summary: "The message log, newest first",
    access: ["admin"],
    query: S.MessagesQuery,
    response: { status: 200, description: "One page of messages.", schema: S.MessagePage },
    handler: async ({ query }) => {
      const where: Prisma.MessageWhereInput = {
        ...(query.channel && { channel: query.channel }),
        ...(query.status && { status: query.status }),
        ...(query.purpose && { purpose: query.purpose }),
        ...((query.from || query.to) && {
          createdAt: {
            ...(query.from && { gte: tajikDayStart(query.from) }),
            ...(query.to && { lt: tajikDayStart(addDays(query.to, 1)) }),
          },
        }),
        ...(query.q && { recipient: { contains: query.q, mode: "insensitive" } }),
      };
      const [total, rows] = await Promise.all([
        prisma.message.count({ where }),
        prisma.message.findMany({
          where,
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
        }),
      ]);
      return {
        items: rows.map((m) => ({
          id: m.id,
          createdAt: m.createdAt.toISOString(),
          channel: m.channel,
          provider: m.provider,
          purpose: m.purpose,
          caller: m.caller,
          userId: m.userId,
          recipient: m.recipient,
          text: m.text,
          subject: m.subject,
          title: m.title,
          status: m.status,
          parts: m.parts,
          cost: Number(m.cost),
          errorCode: m.errorCode,
          errorMessage: m.errorMessage,
        })),
        total,
        page: query.page,
        pageSize: query.pageSize,
      };
    },
  });

  api.route({
    method: "get",
    path: "/admin/settings",
    tags: ["Admin"],
    summary: "The prices the log's costs use",
    access: ["admin"],
    response: { status: 200, description: "The prices.", schema: S.MessageSettings },
    handler: settingsPayload,
  });

  api.route({
    method: "put",
    path: "/admin/settings",
    tags: ["Admin"],
    summary: "Change the prices",
    description: "Messages sent from now on cost the new prices; those already sent keep theirs.",
    access: ["admin"],
    body: S.MessageSettingsRequest,
    response: { status: 200, description: "Saved.", schema: S.MessageSettings },
    handler: async ({ body, user }) => {
      await saveMessageSettings(body, user!.id);
      return settingsPayload();
    },
  });

  api.route({
    method: "post",
    path: "/admin/test",
    tags: ["Admin"],
    summary: "Send a test message",
    description: "Through the channel's real provider, logged with purpose `test`. Answers like `POST /messages`, errors included.",
    access: ["admin"],
    body: S.TestMessageRequest,
    response: { status: 201, description: "Sent.", schema: S.SendMessageResult },
    errors: [502],
    handler: async ({ body, user }) => {
      const input: SendInput =
        body.channel === "sms"
          ? { channel: "sms", to: { phone: body.phone }, purpose: "test", text: body.text }
          : body.channel === "email"
            ? { channel: "email", to: { email: body.email }, purpose: "test", subject: "StroyBazaar test", text: body.text }
            : { channel: "push", to: { userId: body.userId }, purpose: "test", title: "StroyBazaar", text: body.text };
      return { messages: await sendMessage(input, `admin:${user!.id}`, providers) };
    },
  });
}
