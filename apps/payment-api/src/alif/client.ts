import type { PayMethod } from "@stroybazaar/db";
import { AlifRefused, AlifUnreachable, readSignedCallback, type AlifStatus, type Gateway } from "./gateway";
import { sameSignature, sign, signingKey } from "./sign";

/**
 * Alif's names for the ways to pay. TO CONFIRM WITH ALIF: its own older texts say `alif_mobi`, `vsa` and `mcr`
 * (docs/superpowers/specs/2026-12-31-payments-design.md, "Questions for Alif").
 */
const GATES: Record<PayMethod, string> = { korti_milli: "korti_milli", wallet: "wallet", visa: "visa", mastercard: "mastercard" };

export type AlifSettings = { url: string; terminalId: string; password: string; callbackUrl: string; timeoutMs?: number };

export function createAlif({ url, terminalId, password, callbackUrl, timeoutMs = 15_000 }: AlifSettings, fetchImpl: typeof fetch = fetch): Gateway {
  const key = signingKey(terminalId, password);
  const base = url.replace(/\/+$/, "");

  /** Null for 404. Errors carry the status only: Alif's words may repeat what we sent. */
  async function post(path: string, body: object, headers: Record<string, string> = {}): Promise<Record<string, unknown> | null> {
    let res: Response;
    let answer: unknown;
    try {
      res = await fetchImpl(`${base}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json", ...headers },
        body: JSON.stringify({ key: terminalId, ...body }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      answer = await res.json().catch(() => null);
    } catch (error) {
      throw new AlifUnreachable(`${path}: ${error instanceof Error ? error.name : "error"}`);
    }
    if (res.status === 404) return null;
    // 408, 409 and 429 don't say that it can't be done.
    if (res.status >= 400 && res.status < 500 && ![408, 409, 429].includes(res.status)) throw new AlifRefused(`${path}: HTTP ${res.status}`);
    if (!res.ok) throw new AlifUnreachable(`${path}: HTTP ${res.status}`);
    if (typeof answer !== "object" || answer === null) throw new AlifUnreachable(`${path}: an answer that isn't JSON`);
    return answer as Record<string, unknown>;
  }

  return {
    async open({ orderNo, amount, method, returnUrl, info }) {
      const gate = GATES[method];
      const answer = await post(
        "/v2/",
        { token: sign(key, terminalId, orderNo, amount, callbackUrl), order_id: orderNo, amount, gate, callback_url: callbackUrl, return_url: returnUrl, info },
        { gate },
      );
      const page = answer?.url;
      if (typeof page !== "string" || !page.startsWith("https://")) throw new AlifUnreachable("/v2/: no payment page");
      return { url: page };
    },

    async status(orderNo) {
      const answer = await post("/checktxn", { token: sign(key, terminalId, orderNo), orderId: orderNo });
      if (!answer) return null;
      const [status, transactionId] = [String(answer.status), String(answer.transactionId ?? "")];
      if (String(answer.orderId) !== orderNo || !sameSignature(answer.token, sign(key, orderNo, status, transactionId))) {
        throw new AlifUnreachable("/checktxn: an answer Alif didn't sign");
      }
      const amount = Number(answer.amount);
      return {
        status: (["ok", "failed", "canceled"] as const).find((s) => s === status) ?? "pending",
        transactionId: transactionId || null,
        amount: answer.amount == null || !Number.isFinite(amount) ? null : amount.toFixed(2),
      } satisfies AlifStatus;
    },

    async cancel({ transactionId, amount }) {
      const answer = await post("/cancel/standard", { token: sign(key, terminalId, transactionId, amount), transaction_id: transactionId, amount });
      if (!answer) throw new AlifRefused("/cancel/standard: HTTP 404");
    },

    readCallback: (body) => readSignedCallback(key, body),
  };
}
