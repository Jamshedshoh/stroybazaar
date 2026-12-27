// Push to the buyer and supplier apps through Expo's push service (docs.expo.dev/push-notifications/sending-notifications),
// which passes them to Apple and Google. A send returns a ticket; whether the phone got it comes later as a receipt.
import { ProviderError, type PushProvider } from "./types";

export type ExpoSettings = {
  /** Needed only when "Enhanced Security for Push Notifications" is on in the Expo account. */
  accessToken?: string;
  baseUrl?: string;
};

const TIMEOUT_MS = 12_000;
const RECEIPTS_PER_REQUEST = 1000;

type Ticket = { status: "ok"; id: string } | { status: "error"; message?: string; details?: { error?: string } };
type Receipt = { status: "ok" } | { status: "error"; message?: string; details?: { error?: string } };

export function createExpoPush(settings: ExpoSettings, fetchImpl: typeof fetch = fetch): PushProvider {
  const baseUrl = (settings.baseUrl ?? "https://exp.host").replace(/\/+$/, "");

  /** POSTs `body` as JSON; the parsed answer's `data`, else a ProviderError (retriable when Expo itself failed). */
  async function post<T>(path: string, body: unknown): Promise<T> {
    const res = await fetchImpl(`${baseUrl}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...(settings.accessToken && { Authorization: `Bearer ${settings.accessToken}` }),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const text = await res.text();
    let json: { data?: T; errors?: { code?: string; message?: string }[] } | undefined;
    try {
      json = JSON.parse(text);
    } catch {
      json = undefined;
    }
    if (res.status >= 500 || !json || typeof json !== "object") {
      throw new ProviderError(json?.errors?.[0]?.code ?? `HTTP_${res.status}`, `Expo answered HTTP ${res.status}.`, true);
    }
    if (!res.ok || json.data === undefined) {
      const first = json.errors?.[0];
      throw new ProviderError(first?.code ?? `HTTP_${res.status}`, first?.message ?? `Expo answered HTTP ${res.status}.`, false);
    }
    return json.data;
  }

  return {
    name: "expo",

    async send(m) {
      const tickets = await post<Ticket[]>("/--/api/v2/push/send", [
        { to: m.pushToken, title: m.title, body: m.text, data: m.data, sound: "default" },
      ]);
      const ticket = tickets[0];
      if (ticket?.status === "ok") return { providerMessageId: ticket.id, parts: 1 };
      // DeviceNotRegistered: the app is gone from that phone, so its address is dead.
      throw new ProviderError(ticket?.details?.error ?? "EXPO_ERROR", ticket?.message ?? "Expo refused the push.", false);
    },

    async receipts(ids) {
      const result: Record<string, { ok: true } | { ok: false; error: string }> = {};
      for (let i = 0; i < ids.length; i += RECEIPTS_PER_REQUEST) {
        const receipts = await post<Record<string, Receipt>>("/--/api/v2/push/getReceipts", { ids: ids.slice(i, i + RECEIPTS_PER_REQUEST) });
        for (const [id, receipt] of Object.entries(receipts)) {
          result[id] = receipt.status === "ok" ? { ok: true } : { ok: false, error: receipt.details?.error ?? "EXPO_ERROR" };
        }
      }
      return result;
    },
  };
}
