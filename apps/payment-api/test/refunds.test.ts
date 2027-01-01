import { prisma, type Prisma } from "@stroybazaar/db";
import { beforeEach, describe, expect, it } from "vitest";
import { askRefunds, checkDue, releaseOverdue } from "../src/upkeep";
import { alif, bearer, booking, DAY, gateway, http, inDays, ok, payment, person, premiumOn, resetDatabase, spot, supplier } from "./helpers";

let yard: Awaited<ReturnType<typeof supplier>>;
let admin: Awaited<ReturnType<typeof person>>;
beforeEach(async () => {
  await resetDatabase();
  yard = await supplier();
  admin = await person({ role: "admin" });
  await premiumOn();
});

const HOUR = 60 * 60_000;
const row = (id: string) => prisma.payment.findUniqueOrThrow({ where: { id } });
const due = (data: Partial<Prisma.PaymentUncheckedCreateInput> = {}) =>
  payment(yard.id, { status: "refund_due", refundAmount: 200, refundReason: "place_gone", transactionId: "77", paidAt: new Date(), nextCheckAt: new Date(Date.now() - 1000), ...data });
const post = (path: string, body: object) => http().post(`/v1/admin/${path}`).set(bearer(admin.token)).send(body);
const canceled = { status: "canceled" as const, transactionId: "77", amount: "200.00" };

describe("sending money back through Alif", () => {
  it("asks once, however many workers there are, and is done when Alif says so", async () => {
    const p = await due();
    await Promise.all([askRefunds(gateway), askRefunds(gateway), askRefunds(gateway)]);
    expect(alif.cancelled).toEqual([{ transactionId: "77", amount: "200.00" }]);
    expect(await row(p.id)).toMatchObject({ status: "refunding" });
    alif.says.set(p.orderNo, canceled);
    await http().post("/v1/alif/callback").send({ signed: true, transactionId: "77" }).expect(200);
    expect(await row(p.id)).toMatchObject({ status: "refunded", refundedAt: expect.any(Date), nextCheckAt: null });
  });

  it("goes to the by-hand list when Alif refuses", async () => {
    const p = await due();
    alif.refuses = true;
    await askRefunds(gateway);
    expect(await row(p.id)).toMatchObject({ status: "refund_due", refundByHand: true });
    await askRefunds(gateway);
    expect(alif.cancelled).toHaveLength(1);
  });

  it("isn't asked again when Alif doesn't answer: only its status decides", async () => {
    const p = await due();
    alif.down = true;
    await askRefunds(gateway);
    expect(await row(p.id)).toMatchObject({ status: "refunding" });
    alif.down = false;
    alif.says.set(p.orderNo, ok());
    const later = (ms: number) => new Date(Date.now() + ms);
    await checkDue(gateway, later(5 * 60_000));
    expect(await row(p.id)).toMatchObject({ status: "refunding" });
    await checkDue(gateway, later(HOUR + 5 * 60_000));
    expect(await row(p.id)).toMatchObject({ status: "refund_due", refundByHand: true });
    await askRefunds(gateway, later(2 * HOUR));
    expect(alif.cancelled).toHaveLength(1);
  });

  it("goes on after every switch is turned off", async () => {
    const p = await due();
    await prisma.paymentSettings.updateMany({ data: { premiumOn: false, adsOn: false } });
    await askRefunds(gateway);
    expect(await row(p.id)).toMatchObject({ status: "refunding" });
  });

  it("notices money that Alif sent back without us, and takes back what it bought", async () => {
    const p = await payment(yard.id, { status: "paid", transactionId: "77", paidAt: new Date() });
    await prisma.premiumPass.create({ data: { supplierId: yard.id, feature: "assistant", source: "paid", paymentId: p.id, startsAt: inDays(-1), endsAt: inDays(29) } });
    alif.says.set(p.orderNo, canceled);
    await http().post("/v1/alif/callback").send({ signed: true, transactionId: "77" }).expect(200);
    expect(await row(p.id)).toMatchObject({ status: "refunded" });
    expect((await prisma.premiumPass.findFirstOrThrow()).endsAt.getTime()).toBeLessThanOrEqual(Date.now());

    const b = await booking((await spot()).id, yard.id, { status: "booked" });
    const ad = await payment(yard.id, { kind: "booking", feature: null, bookingId: b.id, status: "paid", transactionId: "78", paidAt: new Date() });
    alif.says.set(ad.orderNo, { ...canceled, transactionId: "78" });
    await http().post("/v1/alif/callback").send({ signed: true, transactionId: "78" }).expect(200);
    expect(await prisma.booking.findUniqueOrThrow({ where: { id: b.id } })).toMatchObject({ status: "cancelled" });
    expect(await prisma.spotPlace.count()).toBe(0);
  });
});

describe("sending money back by hand", () => {
  const byHand = (data: Partial<Prisma.PaymentUncheckedCreateInput> = {}) => due({ refundByHand: true, nextCheckAt: null, ...data });
  const starting = (id: string) => post(`payments/${id}/sending`, {});

  it("starts by asking Alif, and by one admin only", async () => {
    const p = await byHand();
    expect((await post(`payments/${p.id}/refunded`, { reference: "TR-1" }).expect(409)).body.code).toBe("WRONG_STATE");
    alif.down = true;
    expect((await starting(p.id).expect(502)).body.code).toBe("ALIF_UNREACHABLE");
    alif.down = false;
    alif.says.set(p.orderNo, ok());
    const answers = await Promise.all([starting(p.id), starting(p.id)]);
    expect(answers.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(answers.find((r) => r.status === 409)!.body.code).toBe("ALREADY_SENDING");
    expect(answers.find((r) => r.status === 200)!.body.sending).toMatchObject({ by: { id: admin.id }, at: expect.any(String) });
  });

  it("isn't started when Alif sent it after all", async () => {
    const p = await byHand();
    alif.says.set(p.orderNo, canceled);
    expect((await starting(p.id).expect(409)).body.code).toBe("ALREADY_REFUNDED");
    expect(await row(p.id)).toMatchObject({ status: "refunded", refundReference: null, sendingAt: null });
  });

  it("leaves the list by itself when a slow refund arrives from Alif", async () => {
    const p = await due({ status: "refunding", refundAskedAt: new Date(Date.now() - 2 * HOUR) });
    alif.says.set(p.orderNo, ok());
    await checkDue(gateway);
    expect(await row(p.id)).toMatchObject({ status: "refund_due", refundByHand: true });
    alif.says.set(p.orderNo, canceled);
    await checkDue(gateway, new Date(Date.now() + 20 * 60_000));
    expect(await row(p.id)).toMatchObject({ status: "refunded", refundByHand: false });
  });

  it("keeps the transfer number when Alif sent it too, however that is noticed", async () => {
    const events = (id: string) => prisma.paymentEvent.findMany({ where: { paymentId: id, kind: "twice_back" } });
    const [asked, noticed, later] = [await byHand(), await byHand({ transactionId: "78" }), await byHand({ transactionId: "79" })];
    for (const p of [asked, noticed, later]) await starting(p.id).expect(200);
    for (const p of [asked, noticed]) alif.says.set(p.orderNo, canceled);
    expect((await post(`payments/${asked.id}/refunded`, { reference: "TR-1" }).expect(409)).body.code).toBe("REFUNDED_TWICE");
    expect(await events(asked.id)).toMatchObject([{ note: "TR-1", actorId: admin.id }]);
    expect((await post(`payments/${asked.id}/refunded`, { reference: "TR-1" }).expect(409)).body.code).toBe("WRONG_STATE");

    await http().post("/v1/alif/callback").send({ signed: true, transactionId: "78" }).expect(200);
    expect((await post(`payments/${noticed.id}/refunded`, { reference: "TR-2" }).expect(409)).body.code).toBe("REFUNDED_TWICE");
    expect(await events(noticed.id)).toHaveLength(1);

    await post(`payments/${later.id}/refunded`, { reference: "TR-3" }).expect(200);
    alif.says.set(later.orderNo, { ...canceled, transactionId: "79" });
    for (let i = 0; i < 2; i++) await http().post("/v1/alif/callback").send({ signed: true, transactionId: "79" }).expect(200);
    expect(await events(later.id)).toHaveLength(1);
    expect(await row(later.id)).toMatchObject({ status: "refunded", refundReference: "TR-3" });
  });

  it("needs a transfer number, which can't be used twice", async () => {
    const [a, b] = [await byHand(), await byHand({ transactionId: "78" })];
    for (const p of [a, b]) await starting(p.id).expect(200);
    await post(`payments/${a.id}/refunded`, { reference: " " }).expect(422);
    const done = await post(`payments/${a.id}/refunded`, { reference: "TR-1" }).expect(200);
    expect(done.body).toMatchObject({ status: "refunded", refundReference: "TR-1" });
    expect((await post(`payments/${b.id}/refunded`, { reference: "TR-1" }).expect(409)).body.code).toBe("REFERENCE_USED");
    expect((await post(`payments/${a.id}/refunded`, { reference: "TR-2" }).expect(409)).body.code).toBe("WRONG_STATE");
    expect((await row(a.id)).refundedById).toBe(admin.id);
  });

  it("waits with the transfer number while Alif can't say", async () => {
    const p = await byHand();
    await starting(p.id).expect(200);
    alif.down = true;
    expect((await post(`payments/${p.id}/refunded`, { reference: "TR-1" }).expect(502)).body.code).toBe("ALIF_UNREACHABLE");
    expect(await row(p.id)).toMatchObject({ status: "refund_due" });
  });

  it("isn't for a payment Alif is sending back", async () => {
    const p = await due({ status: "refunding" });
    expect((await post(`payments/${p.id}/refunded`, { reference: "TR-1" }).expect(409)).body.code).toBe("WRONG_STATE");
  });
});

describe("an admin's refund", () => {
  const paidPass = async (startsAt: number) => {
    const p = await payment(yard.id, { status: "paid", transactionId: String(startsAt), paidAt: new Date() });
    await prisma.premiumPass.create({ data: { supplierId: yard.id, feature: "assistant", source: "paid", paymentId: p.id, startsAt: inDays(startsAt), endsAt: inDays(startsAt + 30) } });
    return p;
  };

  it("of the whole pass ends it, and moves the next one earlier", async () => {
    const [first, second] = [await paidPass(-10), await paidPass(20)];
    await post(`payments/${first.id}/refund`, { amount: 200, reason: "Bought by mistake" }).expect(200);
    expect(await row(first.id)).toMatchObject({ status: "refund_due", refundByHand: false });
    const next = await prisma.premiumPass.findUniqueOrThrow({ where: { paymentId: second.id } });
    expect(Math.abs(next.startsAt.getTime() - Date.now())).toBeLessThan(5000);
    expect(next.endsAt.getTime() - next.startsAt.getTime()).toBe(30 * DAY);
  });

  it("of a part leaves the pass, and is sent by hand", async () => {
    const p = await paidPass(0);
    await post(`payments/${p.id}/refund`, { amount: 50.5, reason: "It was down for a week" }).expect(200);
    expect(await row(p.id)).toMatchObject({ status: "refund_due", refundByHand: true });
    expect((await prisma.premiumPass.findFirstOrThrow()).endsAt.getTime()).toBeGreaterThan(Date.now() + 29 * DAY);
  });

  it("of a part waits until an ad is over: cancelling it would give nothing more back", async () => {
    const b = await booking((await spot()).id, yard.id, { status: "booked" });
    const ad = await payment(yard.id, { kind: "booking", feature: null, bookingId: b.id, amount: 100, status: "paid", transactionId: "5", paidAt: new Date() });
    expect((await post(`payments/${ad.id}/refund`, { amount: 20, reason: "Sorry" }).expect(409)).body.code).toBe("AD_RUNNING");
    expect(await row(ad.id)).toMatchObject({ status: "paid" });
    await prisma.booking.update({ where: { id: b.id }, data: { startsOn: inDays(-9), endsOn: inDays(-3) } });
    await post(`payments/${ad.id}/refund`, { amount: 20, reason: "Sorry" }).expect(200);
  });

  it("can't be more than was paid, or of money that didn't come", async () => {
    const p = await paidPass(0);
    expect((await post(`payments/${p.id}/refund`, { amount: 200.01, reason: "x" }).expect(422)).body.code).toBe("TOO_MUCH");
    await post(`payments/${p.id}/refund`, { amount: 0, reason: "x" }).expect(422);
    await post(`payments/${p.id}/refund`, { amount: 1.005, reason: "x" }).expect(422);
    const waiting = await payment(yard.id);
    expect((await post(`payments/${waiting.id}/refund`, { amount: 1, reason: "x" }).expect(409)).body.code).toBe("WRONG_STATE");
  });
});

it("frees the places of ads that weren't paid in time", async () => {
  const b = await booking((await spot()).id, yard.id, { payBy: new Date(Date.now() - 1000) });
  const waiting = await booking((await spot()).id, yard.id);
  await releaseOverdue();
  expect((await prisma.booking.findUniqueOrThrow({ where: { id: b.id } })).status).toBe("unpaid");
  expect((await prisma.booking.findUniqueOrThrow({ where: { id: waiting.id } })).status).toBe("waiting");
});
