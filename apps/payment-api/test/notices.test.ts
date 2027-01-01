import { prisma, type PassSource } from "@stroybazaar/db";
import { beforeEach, describe, expect, it } from "vitest";
import { createPushSender, remindPasses, tellPlaceGone, type PushInput, type PushSender } from "../src/notices";
import { DAY, inDays, payment, person, premiumOn, resetDatabase, supplier } from "./helpers";

let yard: Awaited<ReturnType<typeof supplier>>;
let sent: PushInput[];
const push: PushSender = { send: async (input) => void sent.push(input) };
const broken: PushSender = { send: async () => { throw new Error("NO_DEVICES"); } };
const pass = (from: number, to: number, source: PassSource = "gift") => prisma.premiumPass.create({ data: { supplierId: yard.id, feature: "assistant", source, startsAt: inDays(from), endsAt: inDays(to) } });

beforeEach(async () => {
  await resetDatabase();
  yard = await supplier();
  await premiumOn();
  sent = [];
});

describe("a pass that ends", () => {
  it("is pointed out to everyone on the staff three days before and on the last day, once each", async () => {
    const second = await person();
    await prisma.staffMembership.create({ data: { userId: second.id, supplierId: yard.id } });
    await prisma.user.update({ where: { id: second.id }, data: { language: "en" } });
    await pass(-20, 10);
    const at = (days: number) => remindPasses(push, new Date(Date.now() + days * DAY));
    await at(6);
    expect(sent).toEqual([]);
    await Promise.all([at(7.5), at(7.5)]);
    await at(8);
    expect(sent.map((s) => s.userId).sort()).toEqual([yard.staff.id, second.id].sort());
    expect(sent.find((s) => s.userId === second.id)!.text).toMatch(/^The assistant is on until /);
    sent = [];
    await at(9.5);
    await at(9.8);
    await at(11);
    expect(sent).toHaveLength(2);
    expect(sent.find((s) => s.userId === second.id)!.text).toContain("last day");
  });

  it("is pointed out once when it is found only on the last day", async () => {
    await pass(-29.5, 0.5, "trial");
    await remindPasses(push);
    await remindPasses(push);
    expect(sent).toHaveLength(1);
  });

  it("isn't when the next days are bought, or the assistant is free again", async () => {
    await pass(-28, 2, "trial");
    await prisma.premiumPass.create({ data: { supplierId: yard.id, feature: "assistant", source: "gift", startsAt: inDays(2), endsAt: inDays(32) } });
    await remindPasses(push);
    await resetDatabase();
    yard = await supplier();
    await pass(-28, 2);
    await remindPasses(push);
    expect(sent).toEqual([]);
  });
});

it("tells the payer once that the ad's places were taken and the money comes back", async () => {
  const p = await payment(yard.id, { kind: "booking", feature: null, userId: yard.staff.id, status: "refund_due", refundAmount: 150, refundReason: "place_gone", paidAt: new Date() });
  await payment(yard.id, { userId: yard.staff.id, status: "refund_due", refundAmount: 200, refundReason: "twice" });
  await Promise.all([tellPlaceGone(push), tellPlaceGone(push)]);
  await tellPlaceGone(push);
  expect(sent).toMatchObject([{ userId: yard.staff.id, data: { type: "payment", paymentId: p.id } }]);
  expect(sent[0]!.text).toContain("150");
});

it("never fails, and changes nothing about the money, when a push can't be sent", async () => {
  await pass(-28, 2);
  const p = await payment(yard.id, { kind: "booking", feature: null, userId: yard.staff.id, status: "refund_due", refundAmount: 150, refundReason: "place_gone", paidAt: new Date() });
  await remindPasses(broken);
  await tellPlaceGone(broken);
  await remindPasses(null);
  expect(await prisma.payment.findUniqueOrThrow({ where: { id: p.id } })).toMatchObject({ status: "refund_due", refundAmount: expect.anything() });
});

it("goes to the supplier's app through message-api, with payment-api's key", async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const answer = (async (url: string, init: RequestInit) => (calls.push({ url, init }), new Response("{}", { status: 202 }))) as unknown as typeof fetch;
  await createPushSender({ url: "http://message.test/v1/", key: "secret" }, answer).send({ userId: "u1", text: "Hello", data: { type: "pass" } });
  expect(calls[0]!.url).toBe("http://message.test/v1/messages");
  expect(calls[0]!.init.headers).toMatchObject({ "X-Service-Key": "secret" });
  expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ channel: "push", purpose: "payment_notice", to: { userId: "u1", app: "supplier" }, title: "StroyBazaar", text: "Hello", data: { type: "pass" } });
  const refused = (async () => new Response(JSON.stringify({ code: "NO_DEVICES" }), { status: 422 })) as unknown as typeof fetch;
  await expect(createPushSender({ url: "http://m", key: "secret" }, refused).send({ userId: "u1", text: "Hello", data: { type: "pass" } })).rejects.toThrow("NO_DEVICES");
});
