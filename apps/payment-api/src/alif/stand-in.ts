// Plays Alif for local work: a page with "Paid" and "Declined" in place of Alif's, the same signed calls, and
// refunds. It lives in memory and is never used in production (index.ts).
import express from "express";
import { AlifRefused, readSignedCallback, type AlifStatus, type Gateway, type OpenInput } from "./gateway";
import { sign, signingKey } from "./sign";

const TERMINAL = "stand-in";
const KEY = signingKey(TERMINAL, "stand-in");

const post = (url: string) => async (body: unknown) => {
  await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
};
const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** `call` delivers a callback; to our own address when left out. */
export function createStandIn(publicUrl: string, call: (body: unknown) => Promise<void> = post(`${publicUrl}/v1/alif/callback`)): Gateway {
  const orders = new Map<string, OpenInput & AlifStatus>();
  let next = 1000;
  const tell = (body: unknown) => call(body).catch((error: unknown) => console.warn(`[stand-in] the callback failed: ${error instanceof Error ? error.message : "error"}`));

  const page = express.Router();
  page.get("/stand-in/pay/:orderNo", (req, res) => {
    const order = orders.get(req.params.orderNo);
    if (!order) return void res.status(404).send("No such payment. The stand-in forgets them when payment-api restarts.");
    const link = (to: string, label: string) => `<p><a href="/stand-in/pay/${encodeURIComponent(order.orderNo)}/${to}">${label}</a></p>`;
    res.send(
      `<!doctype html><meta name="viewport" content="width=device-width"><title>Alif stand-in</title><h1>Alif stand-in</h1><p>No real money.</p>` +
        `<p>${escape(order.info)}: <b>${order.amount} TJS</b>, ${order.method}</p>${order.status === "pending" ? link("ok", "Paid") + link("failed", "Declined") : `<p>${order.status}</p>`}`,
    );
  });
  page.get("/stand-in/pay/:orderNo/:result", async (req, res) => {
    const order = orders.get(req.params.orderNo);
    const { result } = req.params;
    if (!order || (result !== "ok" && result !== "failed")) return void res.status(404).send("No such payment.");
    if (order.status === "pending") {
      order.status = result;
      order.transactionId = String(++next);
      await tell({ event: "payment", orderId: order.orderNo, status: result, transactionId: order.transactionId, token: sign(KEY, order.orderNo, result, order.transactionId) });
    }
    res.redirect(order.returnUrl);
  });

  return {
    page,
    async open(input) {
      orders.set(input.orderNo, { ...input, status: "pending", transactionId: null });
      return { url: `${publicUrl}/stand-in/pay/${encodeURIComponent(input.orderNo)}` };
    },
    async status(orderNo) {
      const order = orders.get(orderNo);
      return order ? { status: order.status, transactionId: order.transactionId, amount: order.amount } : null;
    },
    async cancel({ transactionId, amount }) {
      const order = [...orders.values()].find((o) => o.transactionId === transactionId);
      if (order?.status !== "ok" || order.amount !== amount) throw new AlifRefused("the stand-in has no such paid payment");
      order.status = "canceled";
      await tell({ event: "cancel", terminal_id: TERMINAL, transaction_id: transactionId, status: "canceled", token: sign(KEY, TERMINAL, transactionId, "canceled") });
    },
    readCallback: (body) => readSignedCallback(KEY, body),
  };
}
