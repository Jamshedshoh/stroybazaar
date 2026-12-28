import { prisma, type MessageChannel } from "@stroybazaar/db";
import { beforeEach, describe, expect, it } from "vitest";
import { checkDeliveries } from "../src/delivery-check";
import type { DeliveryState, Providers, SmsProvider } from "../src/providers/types";
import { fakeEmail, fakeTelegram, resetDatabase } from "./helpers";

const NOW = new Date("2026-12-27T12:00:00Z");
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);

beforeEach(resetDatabase);

/** A message row as message-api leaves it after a send. */
async function row(id: string, channel: MessageChannel, providerMessageId: string, createdAt: Date, extra: Record<string, unknown> = {}) {
  await prisma.message.create({
    data: {
      id,
      channel,
      provider: "fake",
      purpose: "test",
      caller: "auth-api",
      recipient: channel === "push" ? `dev-${id}-abcdefghij` : "+992925550101",
      text: "x",
      status: "sent",
      providerMessageId,
      cost: 0,
      createdAt,
      ...extra,
    },
  });
}

const statuses = async () =>
  Object.fromEntries((await prisma.message.findMany({ orderBy: { id: "asc" } })).map((m) => [m.id, m.status]));

/** Providers whose SMS `status` answers from `states` by OsonSMS id (throwing for "boom"), recording what was asked. */
function providers(states: Record<string, DeliveryState | "boom">, receipts: Record<string, { ok: true } | { ok: false; error: string }> = {}) {
  const asked: string[] = [];
  const receiptIds: string[][] = [];
  const p: Providers = {
    sms: {
      name: "fake",
      serves: () => true,
      send: async () => ({ providerMessageId: null, parts: 1 }),
      async status(id) {
        asked.push(id);
        const state = states[id];
        if (state === "boom") throw new TypeError("fetch failed");
        return state ?? "sent";
      },
    },
    email: fakeEmail,
    push: {
      name: "fake",
      send: async () => ({ providerMessageId: null, parts: 1 }),
      async receipts(ids) {
        receiptIds.push(ids);
        return Object.fromEntries(ids.filter((id) => receipts[id]).map((id) => [id, receipts[id]!]));
      },
    },
    telegram: fakeTelegram,
  };
  return { providers: p, asked, receiptIds };
}

describe("checkDeliveries", () => {
  it("marks SMS delivered or undelivered from OsonSMS states, and leaves pending ones sent", async () => {
    await row("a", "sms", "1", ago(10));
    await row("b", "sms", "2", ago(10));
    await row("c", "sms", "3", ago(10));
    const { providers: p } = providers({ "1": "delivered", "2": "undelivered", "3": "sent" });

    const result = await checkDeliveries(p, NOW);
    expect(await statuses()).toEqual({ a: "delivered", b: "undelivered", c: "sent" });
    expect(result).toEqual({ checked: 3, failed: 0 });
    for (const m of await prisma.message.findMany()) expect(m.deliveryCheckedAt).toEqual(NOW);
  });

  it("leaves SMS older than a day and ones checked in the last two minutes alone", async () => {
    await row("old", "sms", "1", ago(24 * 60 + 1));
    await row("recent", "sms", "2", ago(10), { deliveryCheckedAt: ago(1) });
    await row("due", "sms", "3", ago(10), { deliveryCheckedAt: ago(3) });
    await row("failed", "sms", "4", ago(10), { status: "failed" });
    await row("noid", "sms", "", ago(10), { providerMessageId: null });
    const { providers: p, asked } = providers({});

    await checkDeliveries(p, NOW);
    expect(asked).toEqual(["3"]);
  });

  it("doesn't ask a provider about Verify sends", async () => {
    await row("verify", "sms", "VE1", ago(10), { providerCode: true });
    await row("plain", "sms", "2", ago(10));
    const { providers: p, asked } = providers({ "2": "delivered" });

    await checkDeliveries(p, NOW);
    expect(asked).toEqual(["2"]);
    expect(await prisma.message.findUniqueOrThrow({ where: { id: "verify" } })).toMatchObject({ status: "sent", deliveryCheckedAt: null });
  });

  it("after a switch, asks the SMS provider only about its own messages", async () => {
    await row("ours", "sms", "1", ago(10));
    await row("oson", "sms", "2", ago(10), { provider: "osonsms" });
    const { providers: p, asked } = providers({ "1": "delivered", "2": "delivered" });

    await checkDeliveries(p, NOW);
    expect(asked).toEqual(["1"]);
    expect(await prisma.message.findUniqueOrThrow({ where: { id: "oson" } })).toMatchObject({ status: "sent", deliveryCheckedAt: null });
  });

  it("asks every ready provider about its own SMS, after switching back too", async () => {
    await row("o", "sms", "1", ago(10), { provider: "osonsms" });
    await row("t", "sms", "2", ago(10), { provider: "twilio" });
    const askedOson: string[] = [];
    const askedTwilio: string[] = [];
    const smsAnswering = (name: string, asked: string[], state: DeliveryState): SmsProvider => ({
      name,
      serves: () => true,
      send: async () => ({ providerMessageId: null, parts: 1 }),
      async status(id) {
        asked.push(id);
        return state;
      },
    });
    const oson = smsAnswering("osonsms", askedOson, "delivered");
    const twilio = smsAnswering("twilio", askedTwilio, "undelivered");
    const { providers: base } = providers({});
    const p: Providers = {
      ...base,
      sms: oson,
      smsOptions: [
        { name: "osonsms", provider: oson, missing: [] },
        { name: "twilio", provider: twilio, missing: [] },
        { name: "telnyx", provider: null, missing: ["TELNYX_API_KEY"] },
      ],
    };

    await checkDeliveries(p, NOW);
    expect(askedOson).toEqual(["1"]);
    expect(askedTwilio).toEqual(["2"]);
    expect(await statuses()).toEqual({ o: "delivered", t: "undelivered" });
  });

  it("skips SMS when the provider can't tell delivery", async () => {
    await row("a", "sms", "1", ago(10));
    const { providers: p } = providers({});
    delete p.sms.status;
    expect(await checkDeliveries(p, NOW)).toEqual({ checked: 0, failed: 0 });
  });

  it("reads push receipts after 15 minutes and drops dead devices", async () => {
    const user = await prisma.user.create({ data: { phone: "+992925550101" } });
    const device = (deviceId: string, lastSeenAt: Date) =>
      prisma.device.create({
        data: { deviceId, userId: user.id, app: "buyer", platform: "android", pushToken: `ExponentPushToken[${deviceId}]`, tokenVersion: 0, lastSeenAt },
      });
    await device("dev-p1-abcdefghij", ago(60));
    await device("dev-p2-abcdefghij", ago(60));
    await row("p1", "push", "t-1", ago(20));
    await row("p2", "push", "t-2", ago(20));
    await row("p3", "push", "t-3", ago(5));
    const { providers: p, receiptIds } = providers({}, { "t-1": { ok: true }, "t-2": { ok: false, error: "DeviceNotRegistered" } });

    await checkDeliveries(p, NOW);
    expect(receiptIds).toEqual([["t-1", "t-2"]]);
    expect(await statuses()).toEqual({ p1: "delivered", p2: "undelivered", p3: "sent" });
    expect((await prisma.device.findMany()).map((d) => d.deviceId)).toEqual(["dev-p1-abcdefghij"]);
  });

  it("keeps a device the phone recorded again after the push", async () => {
    const user = await prisma.user.create({ data: { phone: "+992925550101" } });
    await prisma.device.create({
      data: { deviceId: "dev-p1-abcdefghij", userId: user.id, app: "buyer", platform: "android", pushToken: "ExponentPushToken[new]", tokenVersion: 0, lastSeenAt: ago(1) },
    });
    await row("p1", "push", "t-1", ago(20));
    const { providers: p } = providers({}, { "t-1": { ok: false, error: "DeviceNotRegistered" } });

    await checkDeliveries(p, NOW);
    expect(await statuses()).toEqual({ p1: "undelivered" });
    expect(await prisma.device.count()).toBe(1);
  });

  it("keeps checking when one request fails", async () => {
    await row("a", "sms", "1", ago(10));
    await row("b", "sms", "boom", ago(10));
    await row("c", "sms", "3", ago(10));
    const { providers: p } = providers({ "1": "delivered", boom: "boom", "3": "undelivered" });

    const result = await checkDeliveries(p, NOW);
    expect(result).toEqual({ checked: 2, failed: 1 });
    expect(await statuses()).toEqual({ a: "delivered", b: "sent", c: "undelivered" });
    const b = await prisma.message.findUniqueOrThrow({ where: { id: "b" } });
    expect(b.deliveryCheckedAt).toBeNull();
  });

  it("counts a failed receipts request and still checks SMS", async () => {
    await row("a", "sms", "1", ago(10));
    await row("p1", "push", "t-1", ago(20));
    const { providers: p } = providers({ "1": "delivered" });
    p.push.receipts = async () => {
      throw new TypeError("fetch failed");
    };

    expect(await checkDeliveries(p, NOW)).toEqual({ checked: 1, failed: 1 });
    expect(await statuses()).toEqual({ a: "delivered", p1: "sent" });
  });
});
