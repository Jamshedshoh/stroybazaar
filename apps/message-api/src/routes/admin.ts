import { prisma, type MessageChannel, type Prisma } from "@stroybazaar/db";
import { tajikDayStart, unprocessable, type ApiRouter } from "@stroybazaar/server";
import { addDays, tajikToday } from "@stroybazaar/shared";
import { SMS_PROVIDER_NAMES, type Providers, type SmsProvider, type SmsProviderName } from "../providers/types";
import * as S from "../schemas";
import { sendMessage, type SendInput } from "../send";
import { loadMessageSettings, saveMessageSettings } from "../settings";
import {
  activeSms,
  loadOtherCountriesChoice,
  loadSmsChoice,
  OTHER_COUNTRIES_PROVIDERS,
  otherCountriesSms,
  saveOtherCountriesChoice,
  saveSmsChoice,
  smsReach,
  type OtherCountriesChoice,
  type SmsChoice,
} from "../sms-choice";

const CHANNELS: MessageChannel[] = ["sms", "email", "push", "telegram"];

/** Sums of TJS amounts, kept to the 4 decimals the log stores. */
const tjs = (value: number) => Math.round(value * 10_000) / 10_000;

const LABELS: Record<SmsProviderName, string> = { osonsms: "OsonSMS", twilio: "Twilio", telnyx: "Telnyx" };

const adminRef = (id: string | null | undefined) =>
  id ? prisma.user.findUnique({ where: { id }, select: { id: true, name: true, phone: true } }) : Promise.resolve(null);

/** A provider's balance, or null when it has none or doesn't answer (logged): one provider down hides nothing else. */
async function balanceOf(sms: SmsProvider) {
  if (!sms.balance) return null;
  try {
    return await sms.balance();
  } catch (error) {
    console.warn(`[admin] ${sms.name} balance unavailable: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

async function choicePayload(providers: Providers, choice: SmsChoice | null) {
  return {
    active: activeSms(providers, choice?.provider).name,
    chosen: SMS_PROVIDER_NAMES.find((name) => name === choice?.provider) ?? null,
    changedAt: choice?.changedAt.toISOString() ?? null,
    changedBy: await adminRef(choice?.changedById),
  };
}

async function otherCountriesPayload(providers: Providers, choice: OtherCountriesChoice | null) {
  return {
    chosen: OTHER_COUNTRIES_PROVIDERS.find((name) => name === choice?.provider) ?? null,
    active: otherCountriesSms(providers, choice?.provider)?.name ?? null,
    changedAt: choice?.changedAt.toISOString() ?? null,
    changedBy: await adminRef(choice?.changedById),
  };
}

async function settingsPayload() {
  const settings = await loadMessageSettings();
  const updatedBy = await adminRef(settings.updatedById);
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
      const [choice, other] = await Promise.all([loadSmsChoice(), loadOtherCountriesChoice()]);
      const sms = activeSms(providers, choice?.provider);
      const groups = await prisma.message.groupBy({
        by: ["channel", "status"],
        where: { createdAt: { gte: since } },
        _count: { _all: true },
        _sum: { cost: true },
      });
      const channels = CHANNELS.map((channel) => {
        const rows = groups.filter((g) => g.channel === channel);
        const provider = channel === "sms" ? sms.name : providers[channel].name;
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

      const options = providers.smsOptions ?? [];
      // Every balance at once: a provider that is down (often why an admin is here) delays the page once, not per provider.
      const balances = await Promise.all(options.map((o) => (o.provider ? balanceOf(o.provider) : Promise.resolve(null))));
      const listed = options.findIndex((o) => o.provider === sms);
      const active = listed >= 0 ? balances[listed]! : await balanceOf(sms);
      return {
        channels,
        balance: active && { provider: sms.name, ...active },
        smsProviders: {
          ...(await choicePayload(providers, choice)),
          options: options.map((o, i) => ({ name: o.name, ready: o.provider !== null, missing: o.missing, balance: balances[i] ?? null })),
          otherCountries: await otherCountriesPayload(providers, other),
          reach: smsReach(providers, { main: choice?.provider, other: other?.provider }),
        },
      };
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
    method: "put",
    path: "/admin/sms-provider",
    tags: ["Admin"],
    summary: "Switch the SMS provider",
    description:
      "The next SMS goes through it. Only a provider whose settings are complete in message-api's environment can be chosen; the console never can.",
    access: ["admin"],
    body: S.SmsProviderRequest,
    response: { status: 200, description: "Switched.", schema: S.SmsProviderChoice },
    errors: [422],
    handler: async ({ body, user }) => {
      const option = providers.smsOptions?.find((o) => o.name === body.provider);
      if (!option?.provider) {
        const needs = option?.missing.length ? `: it needs ${option.missing.join(", ")}` : "";
        throw unprocessable("PROVIDER_NOT_READY", `${LABELS[body.provider]} isn't set up${needs}.`);
      }
      const choice = await saveSmsChoice(body.provider, user!.id);
      console.info(`[admin] SMS provider switched to ${body.provider} by ${user!.id}`);
      return choicePayload(providers, choice);
    },
  });

  api.route({
    method: "put",
    path: "/admin/sms-other-countries",
    tags: ["Admin"],
    summary: "Choose the SMS provider for other countries",
    description:
      "Numbers the main provider doesn't reach (OsonSMS reaches only Tajik ones) go through this one from the next SMS on; `null`: none, and they get no SMS. Only a provider whose settings are complete in message-api's environment can be chosen.",
    access: ["admin"],
    body: S.OtherCountriesRequest,
    response: { status: 200, description: "Chosen.", schema: S.OtherCountriesChoice },
    errors: [422],
    handler: async ({ body, user }) => {
      if (body.provider) {
        const option = providers.smsOptions?.find((o) => o.name === body.provider);
        if (!option?.provider) {
          const needs = option?.missing.length ? `: it needs ${option.missing.join(", ")}` : "";
          throw unprocessable("PROVIDER_NOT_READY", `${LABELS[body.provider]} isn't set up${needs}.`);
        }
      }
      const choice = await saveOtherCountriesChoice(body.provider, user!.id);
      console.info(`[admin] SMS for other countries set to ${body.provider ?? "none"} by ${user!.id}`);
      return otherCountriesPayload(providers, choice);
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
