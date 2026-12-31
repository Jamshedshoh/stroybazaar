// Pushes to the supplier's phone app, through apps/message-api with payment-api's own key. Each is marked as sent before it
// goes out, so none goes twice; one that fails is logged and changes nothing about the money. The texts sell nothing:
// the app stores want their own payment for what an app sells.
import { prisma, type Language } from "@stroybazaar/db";
import { addPaymentEvent, premiumAccess, type PremiumFeature } from "@stroybazaar/server";
import { createTranslator } from "@stroybazaar/shared";
import { withPayment } from "./refunds";

const DAY_MS = 24 * 60 * 60_000;

export type PushInput = { userId: string; text: string; data: { type: "pass" } | { type: "payment"; paymentId: string } };
export interface PushSender {
  send(input: PushInput): Promise<void>;
}

const TEXTS = {
  soon: {
    en: "The assistant is on until {date}.",
    ru: "Помощник работает до {date}.",
    tj: "Ёрдамчӣ то {date} кор мекунад.",
  },
  lastDay: {
    en: "It is the assistant's last day.",
    ru: "Сегодня последний день помощника.",
    tj: "Имрӯз рӯзи охирини ёрдамчӣ аст.",
  },
  placeGone: {
    en: "Your payment came too late, and the ad could no longer be booked. {amount} is coming back to you.",
    ru: "Оплата пришла слишком поздно, и рекламу уже нельзя было забронировать. Вам возвращается {amount}.",
    tj: "Пардохт хеле дер омад ва рекламаро дигар банд кардан мумкин набуд. {amount} ба шумо баргардонида мешавад.",
  },
} satisfies Record<string, Record<Language, string>>;

const say = (kind: keyof typeof TEXTS, language: Language, vars: { date?: Date; amount?: number } = {}) => {
  const { t, money } = createTranslator({ text: TEXTS[kind][language] }, language);
  // The day in Tajikistan, wherever the server is.
  const date = vars.date && new Intl.DateTimeFormat({ en: "en-US", ru: "ru-RU", tj: "tg-TJ" }[language], { dateStyle: "medium", timeZone: "Asia/Dushanbe" }).format(vars.date);
  return t("text", { ...(date && { date }), ...(vars.amount !== undefined && { amount: money(vars.amount) }) });
};

async function send(push: PushSender | null, what: string, input: PushInput) {
  if (!push) return console.log(`[notice] ${what} user=${input.userId} (no message-api: not sent)`);
  try {
    await push.send(input);
  } catch (error) {
    // Most often NO_DEVICES: they don't use the app.
    console.log(`[notice] ${what} user=${input.userId} not sent: ${error instanceof Error ? error.message : "error"}`);
  }
}

/** Tells a supplier's staff, 3 days before and on the last day, that the assistant's days end; not when more days follow. */
export async function remindPasses(push: PushSender | null, now = new Date()): Promise<void> {
  const ending = await prisma.premiumPass.findMany({
    where: {
      OR: [
        { endsAt: { gt: now, lte: new Date(now.getTime() + 3 * DAY_MS) }, reminded: 0 },
        { endsAt: { gt: now, lte: new Date(now.getTime() + DAY_MS) }, reminded: 1 },
      ],
    },
    include: { supplier: { select: { staff: { select: { user: { select: { id: true, language: true } } } } } } },
  });
  for (const pass of ending) {
    const access = await premiumAccess(pass.supplierId, pass.feature as PremiumFeature, undefined, now);
    if (access.state === "open" || !access.endsAt || access.endsAt > pass.endsAt) continue;
    const lastDay = pass.endsAt.getTime() - now.getTime() <= DAY_MS;
    const { count } = await prisma.premiumPass.updateMany({ where: { id: pass.id, reminded: pass.reminded, endsAt: pass.endsAt }, data: { reminded: lastDay ? 2 : 1 } });
    if (!count) continue;
    for (const { user } of pass.supplier.staff) {
      await send(push, lastDay ? "last_day" : "ends_soon", { userId: user.id, text: say(lastDay ? "lastDay" : "soon", user.language, { date: pass.endsAt }), data: { type: "pass" } });
    }
  }
}

/** Tells the person who paid for an ad too late that its places were taken and the money comes back. */
export async function tellPlaceGone(push: PushSender | null, now = new Date()): Promise<void> {
  const untold = { refundReason: "place_gone", paidAt: { gt: new Date(now.getTime() - DAY_MS) }, events: { none: { kind: "told" } } };
  const late = await prisma.payment.findMany({ where: untold, select: { id: true } });
  for (const { id } of late) {
    const payment = await withPayment(id, async (tx, p) => {
      if (await tx.paymentEvent.count({ where: { paymentId: id, kind: "told" } })) return null;
      await addPaymentEvent(tx, id, "told");
      return p;
    });
    const payer = payment && (await prisma.user.findUnique({ where: { id: payment.userId }, select: { id: true, language: true } }));
    if (!payer) continue;
    await send(push, "place_gone", { userId: payer.id, text: say("placeGone", payer.language, { amount: (payment.refundAmount ?? payment.amount).toNumber() }), data: { type: "payment", paymentId: id } });
  }
}

type Settings = { url: string; key: string; timeoutMs?: number };

export function createPushSender({ url, key, timeoutMs = 10_000 }: Settings, fetchImpl: typeof fetch = fetch): PushSender {
  return {
    async send({ userId, text, data }) {
      const res = await fetchImpl(`${url.replace(/\/+$/, "")}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json", "X-Service-Key": key },
        body: JSON.stringify({ channel: "push", purpose: "payment_notice", to: { userId, app: "supplier" }, title: "StroyBazaar", text, data }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.ok) return;
      const answer = (await res.json().catch(() => undefined)) as { code?: string } | undefined;
      // The code only: never the key.
      throw new Error(answer?.code ?? `HTTP_${res.status}`);
    },
  };
}

/** message-api from MESSAGE_API_URL and MESSAGE_API_KEY; null when either is missing: notices are then only logged. */
export function readPush(env: Record<string, string | undefined>): PushSender | null {
  const url = env.MESSAGE_API_URL?.trim();
  const key = env.MESSAGE_API_KEY?.trim();
  return url && key ? createPushSender({ url, key }) : null;
}
