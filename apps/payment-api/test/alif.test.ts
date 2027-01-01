import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AlifRefused, AlifUnreachable, createAlif, readGateway } from "../src/alif";
import { createStandIn } from "../src/alif/stand-in";

// Worked out with `openssl dgst -sha256 -hmac`, not with our own code: terminal 123456, password super-secret.
const OPEN = "44d75c3ffe31e19dd22b2ccb66d20be89e523823784907f67797995054999fc7";
const STATUS = "bd6978bf18e7bb70db4b27c108b7e8b42d329e2cb48f08ae3fd51f0ac3a556f9";
const CANCEL = "7046527b6110253c96dac2fd297bb7ce8c7b40126d7248655abd28c582d9fe9e";
const PAID = "9a2f6b466b01c9fa1021f00488a965b883370f7f7f773a69d6db6f0c67762051";
const CANCELED = "1e18f12f5fbbad3a682a3b33226a4271f848524160cbc1c081ba8c71042cb1fb";

const seen: { url?: string; headers: IncomingMessage["headers"]; body: Record<string, unknown> }[] = [];
let answer: { status: number; body: unknown } | "silence";
let server: Server;
let base: string;

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      seen.push({ url: req.url, headers: req.headers, body: JSON.parse(raw) });
      if (answer === "silence") return;
      res.writeHead(answer.status, { "content-type": "application/json" }).end(JSON.stringify(answer.body));
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
});
beforeEach(() => {
  seen.length = 0;
});

const alif = () => createAlif({ url: base, terminalId: "123456", password: "super-secret", callbackUrl: "http://pay.test/v1/alif/callback", timeoutMs: 200 });
const tx = { orderId: "SB-1", status: "ok", transactionId: 77, amount: 150, token: PAID };

describe("asking Alif", () => {
  it("opens a payment with the amount it signed, the way to pay in header and body, and never the password", async () => {
    answer = { status: 200, body: { code: 200, url: "https://web.alif.tj/pay/1" } };
    const opened = await alif().open({ orderNo: "SB-1", amount: "150.00", method: "korti_milli", returnUrl: "https://shop.test/back", info: "Ad" });
    expect(opened).toEqual({ url: "https://web.alif.tj/pay/1" });
    expect(seen[0]).toMatchObject({
      url: "/v2/",
      headers: { gate: "korti_milli" },
      body: { key: "123456", order_id: "SB-1", amount: "150.00", gate: "korti_milli", token: OPEN, callback_url: "http://pay.test/v1/alif/callback", return_url: "https://shop.test/back", info: "Ad" },
    });
    expect(JSON.stringify(seen)).not.toContain("super-secret");
  });

  it("won't send anyone to a page that isn't https", async () => {
    answer = { status: 200, body: { url: "javascript:alert(1)" } };
    await expect(alif().open({ orderNo: "SB-1", amount: "150.00", method: "wallet", returnUrl: "https://shop.test", info: "" })).rejects.toThrow(AlifUnreachable);
  });

  it("reads a signed status, and refuses one with a wrong signature", async () => {
    answer = { status: 200, body: tx };
    expect(await alif().status("SB-1")).toEqual({ status: "ok", transactionId: "77", amount: "150.00" });
    expect(seen[0]).toMatchObject({ url: "/checktxn", body: { key: "123456", orderId: "SB-1", token: STATUS } });
    for (const bad of [{ ...tx, token: CANCEL }, { ...tx, token: undefined }, { ...tx, status: "canceled" }]) {
      answer = { status: 200, body: bad };
      await expect(alif().status("SB-1")).rejects.toThrow(AlifUnreachable);
    }
  });

  it("refuses a rightly signed status of another order", async () => {
    answer = { status: 200, body: tx };
    await expect(alif().status("SB-2")).rejects.toThrow(AlifUnreachable);
  });

  it("says null for an order Alif doesn't know", async () => {
    answer = { status: 404, body: { message: "not found" } };
    expect(await alif().status("SB-1")).toBeNull();
  });

  it("asks for the whole amount back", async () => {
    answer = { status: 200, body: { code: 200 } };
    await alif().cancel({ transactionId: "77", amount: "150.00" });
    expect(seen[0]).toMatchObject({ url: "/cancel/standard", body: { key: "123456", transaction_id: "77", amount: "150.00", token: CANCEL } });
  });

  it("tells a clear no from no answer", async () => {
    answer = { status: 400, body: { message: "Частичная отмена не поддерживается" } };
    await expect(alif().cancel({ transactionId: "77", amount: "150.00" })).rejects.toThrow(AlifRefused);
    answer = { status: 502, body: {} };
    await expect(alif().cancel({ transactionId: "77", amount: "150.00" })).rejects.toThrow(AlifUnreachable);
    answer = "silence";
    await expect(alif().cancel({ transactionId: "77", amount: "150.00" })).rejects.toThrow(AlifUnreachable);
  });
});

describe("Alif calling us", () => {
  it("knows its signature on payments and cancellations", () => {
    expect(alif().readCallback({ event: "payment", orderId: "SB-1", status: "ok", transactionId: "77", token: PAID })).toEqual({ orderNo: "SB-1" });
    expect(alif().readCallback({ orderId: "SB-1", status: "ok", transactionId: 77, token: PAID })).toEqual({ orderNo: "SB-1" });
    expect(alif().readCallback({ event: "cancel", terminal_id: "123456", transaction_id: "77", status: "canceled", token: CANCELED })).toEqual({ transactionId: "77" });
  });

  it("refuses a changed status, no signature, a short one, another terminal and things that aren't a callback", () => {
    const good = { event: "payment", orderId: "SB-1", status: "ok", transactionId: "77", token: PAID };
    for (const bad of [{ ...good, status: "failed" }, { ...good, token: undefined }, { ...good, token: PAID.slice(1) }, { ...good, orderId: { a: 1 } }, null, "x", [], { event: "tokenize", token: PAID }]) {
      expect(alif().readCallback(bad)).toBeNull();
    }
  });
});

describe("choosing how to reach Alif", () => {
  const read = (env: Record<string, string>) => readGateway(env, "http://pay.test");
  const keys = { ALIF_TERMINAL_ID: "123456", ALIF_TERMINAL_PASSWORD: "super-secret" };

  it("uses the stand-in only outside production, and never Alif's test address in production", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(read({})?.page).toBeDefined();
    expect(read(keys)?.page).toBeUndefined();
    expect(read({ NODE_ENV: "production" })).toBeNull();
    expect(read({ NODE_ENV: "production", ...keys })).toBeNull();
    expect(read({ NODE_ENV: "production", ...keys, ALIF_URL: "https://test-web.alif.tj" })).toBeNull();
    expect(read({ NODE_ENV: "production", ...keys, ALIF_URL: "https://web.alif.tj" })).not.toBeNull();
    expect(JSON.stringify(warn.mock.calls)).not.toContain("super-secret");
    warn.mockRestore();
  });
});

describe("the stand-in", () => {
  it("shows a page to pay or decline, tells us with a signed call, and refunds what Alif refunds", async () => {
    const calls: unknown[] = [];
    const standIn = createStandIn("http://pay.test", async (body) => void calls.push(body));
    const web = request(express().use(standIn.page!));
    const { url } = await standIn.open({ orderNo: "SB-1", amount: "150.00", method: "korti_milli", returnUrl: "http://shop.test/back", info: "<b>Ad</b>" });
    expect(url).toBe("http://pay.test/stand-in/pay/SB-1");
    const page = await web.get("/stand-in/pay/SB-1").expect(200);
    expect(page.text).toContain("150.00");
    expect(page.text).not.toContain("<b>Ad</b>");
    expect(await standIn.status("SB-1")).toMatchObject({ status: "pending" });

    await web.get("/stand-in/pay/SB-1/ok").expect(302).expect("location", "http://shop.test/back");
    const paid = await standIn.status("SB-1");
    expect(paid).toMatchObject({ status: "ok", amount: "150.00" });
    expect(standIn.readCallback(calls[0])).toEqual({ orderNo: "SB-1" });

    await standIn.cancel({ transactionId: paid!.transactionId!, amount: "150.00" });
    expect(await standIn.status("SB-1")).toMatchObject({ status: "canceled" });
    expect(standIn.readCallback(calls[1])).toEqual({ transactionId: paid!.transactionId });
    await expect(standIn.cancel({ transactionId: "999", amount: "1.00" })).rejects.toThrow(AlifRefused);
  });
});
