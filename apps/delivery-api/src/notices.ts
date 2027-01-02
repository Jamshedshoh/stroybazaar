// SMS to drivers and pushes to buyers, through apps/message-api with delivery-api's own key. Each costs money, so only what a driver
// must know at once is sent; a notice that fails is logged and never fails what caused it.
import { prisma, type Language } from "@stroybazaar/db";

export type SmsInput = { phone: string; text: string; userId?: string };
export interface SmsSender {
  send(input: SmsInput): Promise<void>;
}

export type NoticeKind = "order_given" | "order_taken_away" | "load_cancelled";

const TEXTS: Record<NoticeKind, Record<Language, string>> = {
  order_given: {
    en: "StroyBazaar: a supplier gave you an order to deliver. See it on the drivers' site.",
    ru: "StroyBazaar: поставщик дал вам заказ. Он на сайте для водителей.",
    tj: "StroyBazaar: таъминкунанда ба шумо фармоиш дод. Дар сомонаи ронандагон бинед.",
  },
  order_taken_away: {
    en: "StroyBazaar: an order was taken back from you. Check your orders.",
    ru: "StroyBazaar: один заказ у вас забрали. Проверьте свои заказы.",
    tj: "StroyBazaar: як фармоиш аз шумо гирифта шуд. Фармоишҳоятонро бинед.",
  },
  load_cancelled: {
    en: "StroyBazaar: your load was cancelled. Don't go to the pickup.",
    ru: "StroyBazaar: ваш груз отменён. Не приезжайте за ним.",
    tj: "StroyBazaar: бори шумо бекор шуд. Барои гирифтан наравед.",
  },
};

/** Texts a driver's phone, in the language of its account if it has one. */
export type Notify = (kind: NoticeKind, phone: string) => Promise<void>;

export const createNotify =
  (sms: SmsSender | null): Notify =>
  async (kind, phone) => {
    try {
      if (!sms) return console.log(`[notice] ${kind} (no message-api: not sent)`);
      const user = await prisma.user.findUnique({ where: { phone }, select: { id: true, language: true } });
      await sms.send({ phone, text: TEXTS[kind][user?.language ?? "tj"], userId: user?.id });
    } catch (error) {
      console.error(`[notice] ${kind} failed: ${error instanceof Error ? error.message : "error"}`);
    }
  };

// Buyers hear in the app only: an SMS costs money, and the order's page says the same.

export type PushInput = { userId: string; text: string; data: { type: "order"; orderId: string } };
export interface PushSender {
  send(input: PushInput): Promise<void>;
}

export type BuyerNoticeKind = "price_sent" | "price_changed" | "driver_named" | "ready_for_pickup" | "taken_over" | "order_cancelled";

const BUYER_TEXTS: Record<BuyerNoticeKind, Record<Language, string>> = {
  price_sent: {
    en: "The supplier has given the final price of your order. Accept it so it can be sent.",
    ru: "Поставщик назвал итоговую цену заказа. Примите её, чтобы заказ отправили.",
    tj: "Таъминкунанда нархи ниҳоии фармоишро гуфт. Қабул кунед, то фиристода шавад.",
  },
  price_changed: {
    en: "The supplier has changed the final price of your order. Look at it again.",
    ru: "Поставщик изменил итоговую цену заказа. Посмотрите её ещё раз.",
    tj: "Таъминкунанда нархи ниҳоии фармоишро иваз кард. Бори дигар бинед.",
  },
  driver_named: {
    en: "A driver will bring your order. Their name and phone are on the order.",
    ru: "Ваш заказ привезёт водитель. Его имя и телефон есть в заказе.",
    tj: "Фармоиши шуморо ронанда меорад. Ном ва телефони ӯ дар фармоиш аст.",
  },
  order_cancelled: {
    en: "The supplier has cancelled your order. The reason is on the order.",
    ru: "Поставщик отменил ваш заказ. Причина указана в заказе.",
    tj: "Таъминкунанда фармоиши шуморо бекор кард. Сабаб дар фармоиш аст.",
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
