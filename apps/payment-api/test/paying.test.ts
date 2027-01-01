import { prisma } from "@stroybazaar/db";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { checkDue } from "../src/upkeep";
import { alif, bearer, booking, DAY, gateway, http, ok, payment, person, premiumOn, resetDatabase, spot, supplier } from "./helpers";

let yard: Awaited<ReturnType<typeof supplier>>;
beforeEach(async () => {
  await resetDatabase();
  yard = await supplier();
  await premiumOn({ adsOn: true });
});

const pay = (body: object, token = yard.staff.token) => http().post("/v1/supplier/payments").set(bearer(token)).send({ method: "korti_milli", from: "web", ...body });
const buyPass = async () => (await pay({ kind: "pass", feature: "assistant" }).expect(201)).body.payment.id as string;
const orderNo = async (id: string) => (await prisma.payment.findUniqueOrThrow({ where: { id } })).orderNo;
/** Alif says `status` about the payment, and calls us. */
const call = async (id: string, status = ok()) => {
  const no = await orderNo(id);
  alif.says.set(no, status);
  return http().post("/v1/alif/callback").send({ signed: true, orderNo: no });
};
const read = async (id: string) => (await http().get(`/v1/supplier/payments/${id}`).set(bearer(yard.staff.token)).expect(200)).body;
const age = (id: string, ms: number) => prisma.payment.update({ where: { id }, data: { createdAt: new Date(Date.now() - ms), nextCheckAt: new Date(Date.now() - 1000) } });

describe("starting to pay", () => {
  it("takes the price from the database and sends the person to Alif", async () => {
    const res = await pay({ kind: "pass", feature: "assistant", amount: 1 }).expect(201);
    expect(res.body).toMatchObject({ url: `https://alif.test/${alif.opened[0]!.orderNo}`, payment: { kind: "pass", feature: "assistant", amount: 200, status: "waiting" } });
    expect(alif.opened[0]).toMatchObject({ amount: "200.00", method: "korti_milli", returnUrl: `http://shop.test/payments/${res.body.payment.id}` });
  });

  it("brings a person paying in the phone app back to a page that says so", async () => {
    await pay({ kind: "pass", feature: "assistant", from: "phone" }).expect(201);
    expect(alif.opened[0]!.returnUrl).toBe("http://pay.test/paid");
    expect((await http().get("/paid").expect(200)).text).toContain("You can go back to the app");
  });

  it("charges a waiting booking what it cost when it was booked", async () => {
    const b = await booking((await spot()).id, yard.id);
    expect((await pay({ kind: "booking", bookingId: b.id }).expect(201)).body.payment).toMatchObject({ kind: "booking", bookingId: b.id, amount: 150 });
  });

  it("refuses what can't be paid", async () => {
    const s = (await spot(9)).id;
    const expectCode = async (body: object, status: number, code: string) => expect((await pay(body).expect(status)).body.code).toBe(code);
    await expectCode({ kind: "booking", bookingId: (await booking(s, yard.id, { status: "booked" })).id }, 409, "ALREADY_PAID");
    await expectCode({ kind: "booking", bookingId: (await booking(s, yard.id, { status: "unpaid" })).id }, 409, "TOO_LATE");
    await expectCode({ kind: "booking", bookingId: (await booking((await spot()).id, yard.id, { payBy: new Date(Date.now() - 1) })).id }, 409, "TOO_LATE");
    await expectCode({ kind: "pass", feature: "assistant", method: "visa" }, 422, "BAD_METHOD");
    await prisma.paymentSettings.update({ where: { id: 1 }, data: { premiumOn: false } });
    await expectCode({ kind: "pass", feature: "assistant" }, 409, "SWITCHED_OFF");
    expect(await prisma.payment.count()).toBe(0);
  });

  it("keeps suppliers apart, and buyers out", async () => {
    const other = await supplier("Other");
    const b = await booking((await spot()).id, other.id);
    await pay({ kind: "booking", bookingId: b.id }).expect(404);
    const id = await buyPass();
    await http().get(`/v1/supplier/payments/${id}`).set(bearer(other.staff.token)).expect(404);
    expect((await http().get("/v1/supplier/payments").set(bearer(other.staff.token)).expect(200)).body).toEqual([]);
    await pay({ kind: "pass", feature: "assistant" }, (await person()).token).expect(403);
  });

  it("says so when Alif can't be reached, or isn't set up", async () => {
    alif.down = true;
    expect((await pay({ kind: "pass", feature: "assistant" }).expect(502)).body.code).toBe("ALIF_UNREACHABLE");
    expect(await prisma.payment.findFirst()).toMatchObject({ status: "failed" });
    const bare = request(createApp({ publicUrl: "http://pay.test", supplierAppUrl: "http://shop.test", gateway: null }));
    const res = await bare.post("/v1/supplier/payments").set(bearer(yard.staff.token)).send({ kind: "pass", feature: "assistant", method: "wallet", from: "web" }).expect(503);
    expect(res.body.code).toBe("PAYMENTS_NOT_SET_UP");
    expect((await bare.get("/v1/supplier/payment-options").set(bearer(yard.staff.token)).expect(200)).body).toMatchObject({ ready: false });
  });
});

describe("being paid", () => {
  it("needs Alif's own word: neither coming back nor a call is enough", async () => {
    const id = await buyPass();
    alif.says.set(await orderNo(id), { status: "pending", transactionId: null, amount: "200.00" });
    await http().post("/v1/alif/callback").send({ signed: true, orderNo: await orderNo(id) }).expect(200);
    expect(await read(id)).toMatchObject({ status: "waiting" });

    alif.says.set(await orderNo(id), ok());
    const asked = alif.asked;
    await http().post("/v1/alif/callback").send({ orderNo: await orderNo(id) }).expect(200);
    expect(alif.asked).toBe(asked);
    expect(await read(id)).toMatchObject({ status: "waiting" });
  });

  it("turns the pass on once, however often Alif calls", async () => {
    const id = await buyPass();
    await Promise.all(Array.from({ length: 5 }, () => call(id)));
    expect(await read(id)).toMatchObject({ status: "paid", paidAt: expect.any(String) });
    expect(await prisma.premiumPass.findMany()).toMatchObject([{ source: "paid", paymentId: id }]);
    const premium = (await http().get("/v1/supplier/premium").set(bearer(yard.staff.token)).expect(200)).body;
    expect(premium).toMatchObject([{ feature: "assistant", price: 200, state: "pass", trialDays: 30, limitReached: false }]);
  });

  it("books the ad", async () => {
    const b = await booking((await spot()).id, yard.id);
    const id = (await pay({ kind: "booking", bookingId: b.id }).expect(201)).body.payment.id;
    await call(id, ok("150.00")).then((res) => expect(res.status).toBe(200));
    expect(await prisma.booking.findUniqueOrThrow({ where: { id: b.id } })).toMatchObject({ status: "booked" });
  });

  it("sends the money back when the ad's place is gone", async () => {
    const s = await spot();
    const b = await booking(s.id, yard.id);
    const id = (await pay({ kind: "booking", bookingId: b.id }).expect(201)).body.payment.id;
    await prisma.spotPlace.deleteMany();
    await prisma.booking.update({ where: { id: b.id }, data: { status: "unpaid" } });
    await booking(s.id, (await supplier("Other")).id, { status: "booked" });
    await call(id, ok("150.00"));
    expect(await read(id)).toMatchObject({ status: "refund_due", refundAmount: 150 });
  });

  it("gives one pass and one refund when two tabs both pay, also after a declined try", async () => {
    const [first, second] = [await buyPass(), await buyPass()];
    await call(first, { status: "failed", transactionId: "1", amount: "200.00" });
    const third = await buyPass();
    await call(second, ok("200.00", "2"));
    await call(third, ok("200.00", "3"));
    await call(first, ok("200.00", "4"));
    expect(await prisma.premiumPass.count()).toBe(1);
    expect((await read(second)).status).toBe("paid");
    expect((await read(third)).status).toBe("refund_due");
    expect((await read(first)).status).toBe("refund_due");
  });

  it("adds 30 days for a pass bought on purpose after the first was paid, even with an old tab open", async () => {
    await buyPass();
    await call(await buyPass(), ok("200.00", "1"));
    await call(await buyPass(), ok("200.00", "2"));
    const passes = await prisma.premiumPass.findMany({ orderBy: { startsAt: "asc" } });
    expect(passes).toHaveLength(2);
    expect(passes[1]!.startsAt).toEqual(passes[0]!.endsAt);
  });

  it("puts a different amount on the list to send back by hand", async () => {
    const id = await buyPass();
    await call(id, ok("1.00"));
    expect(await read(id)).toMatchObject({ status: "refund_due", refundAmount: 1 });
    expect(await prisma.payment.findUniqueOrThrow({ where: { id } })).toMatchObject({ refundByHand: true });
    expect(await prisma.premiumPass.count()).toBe(0);
  });
});

describe("asking Alif without a call", () => {
  it("finds a payment nobody told us about", async () => {
    const id = await buyPass();
    alif.says.set(await orderNo(id), ok());
    await checkDue(gateway);
    expect((await read(id)).status).toBe("waiting"); // Not yet: the first question comes after a minute.
    await age(id, 2 * 60_000);
    await checkDue(gateway);
    expect((await read(id)).status).toBe("paid");
  });

  it("asks each minute at first, then each quarter of an hour, and gives up after a day", async () => {
    const id = await buyPass();
    const next = async () => (await prisma.payment.findUniqueOrThrow({ where: { id } })).nextCheckAt!.getTime() - Date.now();
    await age(id, 5 * 60_000);
    await checkDue(gateway);
    expect(await next()).toBeGreaterThan(50_000);
    expect(await next()).toBeLessThan(61_000);
    await age(id, 60 * 60_000);
    await checkDue(gateway);
    expect(await next()).toBeGreaterThan(14 * 60_000);
    await age(id, DAY + 1000);
    await checkDue(gateway);
    expect(await read(id)).toMatchObject({ status: "failed" });
    await call(id);
    expect((await read(id)).status).toBe("paid");
  });

  it("doesn't give up while Alif is silent", async () => {
    const id = await buyPass();
    await age(id, 2 * DAY);
    alif.down = true;
    await checkDue(gateway);
    expect((await read(id)).status).toBe("waiting");
  });
});

it("tells the supplier why money comes back, but not an admin's words", async () => {
  const yard = await supplier();
  const known = await payment(yard.id, { status: "refund_due", refundAmount: 200, refundReason: "place_gone" });
  const words = await payment(yard.id, { status: "refund_due", refundAmount: 200, refundReason: "The owner of the yard shouted at me" });
  const reason = async (id: string) => (await http().get(`/v1/supplier/payments/${id}`).set(bearer(yard.staff.token)).set("X-Supplier-Id", yard.id).expect(200)).body.refundReason;
  expect([await reason(known.id), await reason(words.id)]).toEqual(["place_gone", "other"]);
});

it("doesn't sell a pass for an assistant that admins switched off", async () => {
  const offers = async () => (await http().get("/v1/supplier/premium").set(bearer(yard.staff.token)).expect(200)).body;
  expect(await offers()).toMatchObject([{ onSale: true }]);
  await prisma.assistantSettings.create({ data: { id: 1, enabled: false } });
  expect(await offers()).toMatchObject([{ onSale: false }]);
  expect((await pay({ kind: "pass", feature: "assistant" }).expect(409)).body.code).toBe("SWITCHED_OFF");
});

it("says whether there is anything about payments to show", async () => {
  const options = async () => (await http().get("/v1/supplier/payment-options").set(bearer(yard.staff.token)).expect(200)).body;
  expect(await options()).toMatchObject({ adsOn: true, premiumOn: true, hasPayments: false });
  await prisma.paymentSettings.updateMany({ data: { adsOn: false, premiumOn: false } });
  await payment(yard.id);
  expect(await options()).toMatchObject({ adsOn: false, premiumOn: false, hasPayments: true });
});
