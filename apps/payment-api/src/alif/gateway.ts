import type { PayMethod } from "@stroybazaar/db";
import type { Router } from "express";
import { sameSignature, sign } from "./sign";

export type AlifStatus = { status: "pending" | "ok" | "failed" | "canceled"; transactionId: string | null; /** Null when Alif doesn't say. */ amount: string | null };
export type OpenInput = { orderNo: string; amount: string; method: PayMethod; returnUrl: string; info: string };

/** All that payment-api knows about Alif. Amounts are strings with two decimals: what is signed is what is sent. */
export interface Gateway {
  /** Starts a payment; the person pays on the page at `url`. */
  open(input: OpenInput): Promise<{ url: string }>;
  /** What Alif says about our order now; null when it doesn't know it. */
  status(orderNo: string): Promise<AlifStatus | null>;
  /** Asks for all of a payment to be sent back. That it was accepted is not yet that it was sent: ask for the status. */
  cancel(input: { transactionId: string; amount: string }): Promise<void>;
  /** Which payment a call is about, or null when Alif didn't sign it. What it says about the payment isn't believed. */
  readCallback(body: unknown): { orderNo?: string; transactionId?: string } | null;
  /** The stand-in's own payment page. */
  page?: Router;
}

/** Alif said no: asking the same again won't help. */
export class AlifRefused extends Error {}
/** No answer, or one that can't be trusted: what happened isn't known. */
export class AlifUnreachable extends Error {}

const plain = (value: unknown) => (typeof value === "string" || typeof value === "number" ? String(value) : null);

export function readSignedCallback(key: string, body: unknown) {
  if (typeof body !== "object" || body === null) return null;
  const b = body as Record<string, unknown>;
  const status = plain(b.status);
  if (b.event === undefined || b.event === "payment") {
    const [orderNo, transactionId] = [plain(b.orderId), plain(b.transactionId)];
    return orderNo && status && transactionId && sameSignature(b.token, sign(key, orderNo, status, transactionId)) ? { orderNo } : null;
  }
  if (b.event !== "cancel") return null;
  const [terminalId, transactionId] = [plain(b.terminal_id), plain(b.transaction_id)];
  return terminalId && transactionId && status && sameSignature(b.token, sign(key, terminalId, transactionId, status)) ? { transactionId } : null;
}
