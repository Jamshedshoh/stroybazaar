// SMS to drivers and pushes to buyers, through apps/message-api with delivery-api's own key. Each costs money, so only what a driver
// must know at once is sent; a notice that fails is logged and never fails what caused it.
import { prisma, type Language } from "@stroybazaar/db";

export type SmsInput = { phone: string; text: string; userId: string };
export interface SmsSender {
  send(input: SmsInput): Promise<void>;
}

export type NoticeKind = "chosen" | "load_cancelled" | "approved" | "rejected" | "vehicle_failed" | "vehicle_in_person";

const TEXTS: Record<NoticeKind, Record<Language, string>> = {
  chosen: {
    en: "StroyBazaar: you were chosen for a load. The address is under My loads.",
    ru: "StroyBazaar: вас выбрали для груза. Адрес в разделе «Мои грузы».",
    tj: "StroyBazaar: шуморо барои бор интихоб карданд. Суроға дар «Борҳои ман».",
  },
  load_cancelled: {
    en: "StroyBazaar: your load was cancelled. Don't go to the pickup.",
    ru: "StroyBazaar: ваш груз отменён. Не приезжайте за ним.",
    tj: "StroyBazaar: бори шумо бекор шуд. Барои гирифтан наравед.",
  },
  approved: {
    en: "StroyBazaar: you and your vehicle passed the checks. Loads are on the board.",
    ru: "StroyBazaar: вы и ваша машина прошли проверку. Грузы на доске.",
    tj: "StroyBazaar: шумо ва мошинатон аз санҷиш гузаштед. Борҳо дар тахта.",
  },
  rejected: {
    en: "StroyBazaar: your driver application wasn't approved. See why on the site.",
    ru: "StroyBazaar: заявка водителя не одобрена. Причина на сайте.",
    tj: "StroyBazaar: аризаи ронанда тасдиқ нашуд. Сабаб дар сомона.",
  },
  vehicle_failed: {
    en: "StroyBazaar: your vehicle didn't pass the test. See why on the site.",
    ru: "StroyBazaar: ваша машина не прошла проверку. Причина на сайте.",
    tj: "StroyBazaar: мошини шумо аз санҷиш нагузашт. Сабаб дар сомона.",
  },
  vehicle_in_person: {
    en: "StroyBazaar: bring your vehicle in for a test. Where and when is on the site.",
    ru: "StroyBazaar: привезите машину на проверку. Где и когда: на сайте.",
    tj: "StroyBazaar: мошинро ба санҷиш биёред. Куҷо ва кай: дар сомона.",
  },
};

export type Notify = (kind: NoticeKind, user: { id: string; phone: string; language: Language }) => Promise<void>;

export const createNotify =
  (sms: SmsSender | null): Notify =>
  async (kind, user) => {
    if (!sms) {
      console.log(`[notice] ${kind} user=${user.id} (no message-api: not sent)`);
      return;
    }
    try {
      await sms.send({ phone: user.phone, text: TEXTS[kind][user.language], userId: user.id });
    } catch (error) {
      console.error(`[notice] ${kind} user=${user.id} failed: ${error instanceof Error ? error.message : "error"}`);
    }
  };

// Buyers hear in the app only: an SMS costs money, and the order's page says the same.

export type PushInput = { userId: string; text: string; data: { type: "order"; orderId: string } };
export interface PushSender {
  send(input: PushInput): Promise<void>;
}

export type BuyerNoticeKind = "details_ready" | "driver_asked" | "ready_for_pickup" | "taken_over";

const BUYER_TEXTS: Record<BuyerNoticeKind, Record<Language, string>> = {
  details_ready: {
    en: "Your order is accepted. Choose a vehicle and ask drivers.",
    ru: "Ваш заказ принят. Выберите машину и спросите водителей.",
    tj: "Фармоиши шумо қабул шуд. Мошинро интихоб кунед ва аз ронандагон пурсед.",
  },
  driver_asked: {
    en: "A driver wants to bring your order. Compare and choose.",
    ru: "Водитель готов привезти ваш заказ. Сравните и выберите.",
    tj: "Ронанда мехоҳад фармоиши шуморо биёрад. Муқоиса карда интихоб кунед.",
  },
  ready_for_pickup: {
    en: "Your order is ready. You can pick it up.",
    ru: "Ваш заказ готов. Можно забирать.",
    tj: "Фармоиши шумо тайёр аст. Омада гиред.",
  },
  taken_over: {
    en: "The supplier will deliver your order. You don't pay for the delivery.",
    ru: "Поставщик сам доставит ваш заказ. За доставку вы не платите.",
    tj: "Таъминкунанда фармоиши шуморо худаш мерасонад. Барои расонидан пул намедиҳед.",
  },
};

export type TellBuyer = (kind: BuyerNoticeKind, orderId: string) => Promise<void>;

/** Tells an order's buyer in the app; like SMS, a push that fails never fails what caused it. */
export const createTellBuyer =
  (push: PushSender | null): TellBuyer =>
  async (kind, orderId) => {
    try {
      if (!push) return console.log(`[notice] ${kind} order=${orderId} (no message-api: not sent)`);
      const { buyer } = await prisma.order.findUniqueOrThrow({ where: { id: orderId }, select: { buyer: { select: { id: true, language: true } } } });
      await push.send({ userId: buyer.id, text: BUYER_TEXTS[kind][buyer.language], data: { type: "order", orderId } });
    } catch (error) {
      // Most often NO_DEVICES: the buyer doesn't use the app.
      console.log(`[notice] ${kind} order=${orderId} not sent: ${error instanceof Error ? error.message : "error"}`);
    }
  };

type Settings = { url: string; key: string; timeoutMs?: number };

/** One message through message-api; throws its error code. */
const createSender = (settings: Settings, fetchImpl: typeof fetch) => {
  const url = `${settings.url.replace(/\/+$/, "")}/messages`;
  return async (message: object) => {
    const res = await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", "X-Service-Key": settings.key },
      body: JSON.stringify({ purpose: "delivery_notice", ...message }),
      signal: AbortSignal.timeout(settings.timeoutMs ?? 10_000),
    });
    if (res.ok) return;
    const answer = (await res.json().catch(() => undefined)) as { code?: string } | undefined;
    // The code only: never the key or the phone.
    throw new Error(answer?.code ?? `HTTP_${res.status}`);
  };
};

export function createSmsSender(settings: Settings, fetchImpl: typeof fetch = fetch): SmsSender {
  const send = createSender(settings, fetchImpl);
  return { send: ({ phone, text, userId }) => send({ channel: "sms", to: { phone }, text, userId }) };
}

export function createPushSender(settings: Settings, fetchImpl: typeof fetch = fetch): PushSender {
  const send = createSender(settings, fetchImpl);
  return { send: ({ userId, text, data }) => send({ channel: "push", to: { userId, app: "buyer" }, title: "StroyBazaar", text, data }) };
}

/** message-api from MESSAGE_API_URL and MESSAGE_API_KEY, or null when either is missing. */
const readSettings = (env: Record<string, string | undefined>): Settings | null => {
  const url = env.MESSAGE_API_URL?.trim();
  const key = env.MESSAGE_API_KEY?.trim();
  return url && key ? { url, key } : null;
};
export function readSmsSender(env: Record<string, string | undefined> = process.env): SmsSender | null {
  const settings = readSettings(env);
  return settings && createSmsSender(settings);
}
export function readPushSender(env: Record<string, string | undefined> = process.env): PushSender | null {
  const settings = readSettings(env);
  return settings && createPushSender(settings);
}
