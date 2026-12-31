// SMS to drivers, through apps/message-api with delivery-api's own key. Each costs money, so only what a driver
// must know at once is sent; a notice that fails is logged and never fails what caused it.
import type { Language } from "@stroybazaar/db";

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

export function createSmsSender(settings: { url: string; key: string; timeoutMs?: number }, fetchImpl: typeof fetch = fetch): SmsSender {
  const url = `${settings.url.replace(/\/+$/, "")}/messages`;
  return {
    async send({ phone, text, userId }) {
      const res = await fetchImpl(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json", "X-Service-Key": settings.key },
        body: JSON.stringify({ channel: "sms", to: { phone }, purpose: "delivery_notice", text, userId }),
        signal: AbortSignal.timeout(settings.timeoutMs ?? 10_000),
      });
      if (res.ok) return;
      const answer = (await res.json().catch(() => undefined)) as { code?: string } | undefined;
      // The code only: never the key or the phone.
      throw new Error(answer?.code ?? `HTTP_${res.status}`);
    },
  };
}

/** The sender from MESSAGE_API_URL and MESSAGE_API_KEY, or null when either is missing. */
export function readSmsSender(env: Record<string, string | undefined> = process.env): SmsSender | null {
  const url = env.MESSAGE_API_URL?.trim();
  const key = env.MESSAGE_API_KEY?.trim();
  return url && key ? createSmsSender({ url, key }) : null;
}
