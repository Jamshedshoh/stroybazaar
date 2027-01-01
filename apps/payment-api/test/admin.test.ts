import { prisma } from "@stroybazaar/db";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { bearer, http, payment, person, premiumOn, resetDatabase, supplier } from "./helpers";

let yard: Awaited<ReturnType<typeof supplier>>;
let admin: Awaited<ReturnType<typeof person>>;
beforeEach(async () => {
  await resetDatabase();
  yard = await supplier("Cement Yard");
  admin = await person({ role: "admin", name: "Admin" });
});
const get = async (path: string) => (await http().get(`/v1/admin/${path}`).set(bearer(admin.token)).expect(200)).body;
const settings = { adsOn: true, premiumOn: true, cardsOn: false, trialDays: 14, passUsd: 7.5, prices: [{ feature: "assistant", price: 150, on: true }] };
const put = (body: object, app = http()) => app.put("/v1/admin/payment-settings").set(bearer(admin.token)).send(body);

it("lets only admins in", async () => {
  const p = await payment(yard.id);
  const routes = [
    ["get", "payments"], ["get", "payments/counts"], ["get", `payments/${p.id}`], ["post", `payments/${p.id}/refund`], ["post", `payments/${p.id}/refunded`],
    ["get", "payment-settings"], ["put", "payment-settings"], ["post", "passes"], ["get", `suppliers/${yard.id}/premium`],
  ] as const;
  for (const [method, path] of routes) {
    await http()[method](`/v1/admin/${path}`).set(bearer(yard.staff.token)).send({}).expect(403);
    await http()[method](`/v1/admin/${path}`).send({}).expect(401);
  }
});

describe("the list of payments", () => {
  it("filters, counts what is to do, and shows who paid and every step", async () => {
    const other = await supplier("Other");
    const todo = await payment(yard.id, { userId: yard.staff.id, status: "refund_due", refundByHand: true, refundAmount: 200, refundReason: "place_gone", events: { create: { kind: "opened", actorId: yard.staff.id } } });
    await payment(yard.id, { status: "refund_due", refundAmount: 200 });
    await payment(other.id, { status: "paid", kind: "booking", feature: null, createdAt: new Date("2026-12-01T20:00:00Z") });

    expect(await get("payments/counts")).toEqual({ refunds: 1 });
    expect((await get("payments")).total).toBe(3);
    expect((await get("payments?todo=refunds")).items.map((p: { id: string }) => p.id)).toEqual([todo.id]);
    expect((await get("payments?status=paid&kind=booking")).total).toBe(1);
    expect((await get(`payments?supplierId=${yard.id}`)).total).toBe(2);
    // 1 December 20:00 UTC is 2 December in Tajikistan.
    expect((await get("payments?from=2026-12-02&to=2026-12-02")).total).toBe(1);
    expect((await get("payments?to=2026-12-01")).total).toBe(0);
    expect((await get("payments?page=2")).items).toEqual([]);

    expect(await get(`payments/${todo.id}`)).toMatchObject({
      orderNo: todo.orderNo, refundReason: "place_gone", refundByHand: true, supplier: { name: "Cement Yard" }, payer: { phone: yard.staff.phone },
      events: [{ kind: "opened", actor: { phone: yard.staff.phone } }],
    });
  });
});

describe("the settings", () => {
  it("start with everything off, and are saved with the admin who changed them", async () => {
    expect(await get("payment-settings")).toMatchObject({ setUp: true, adsOn: false, premiumOn: false, cardsOn: false, trialDays: 30, passUsd: 5, prices: [{ feature: "assistant", price: 0, on: true }], updatedBy: null });
    expect((await put(settings).expect(200)).body).toMatchObject({ ...settings, updatedBy: { id: admin.id } });
    expect(await get("payment-settings")).toMatchObject(settings);
  });

  it("don't switch premium on without a price", async () => {
    const free = { ...settings, prices: [{ feature: "assistant", price: 0, on: true }] };
    expect((await put(free).expect(422)).body.code).toBe("PRICE_MISSING");
    await put({ ...free, premiumOn: false }).expect(200);
    await put({ ...free, prices: [{ feature: "assistant", price: 0, on: false }] }).expect(200);
  });

  it("don't switch anything on without Alif, but can switch it off", async () => {
    const bare = () => request(createApp({ publicUrl: "http://pay.test", supplierAppUrl: "http://shop.test", gateway: null }));
    expect((await put(settings, bare()).expect(409)).body.code).toBe("PAYMENTS_NOT_SET_UP");
    expect((await put({ ...settings, adsOn: false, premiumOn: false }, bare()).expect(200)).body).toMatchObject({ setUp: false });
  });
});

it("gives a supplier free days", async () => {
  await premiumOn();
  const res = await http().post("/v1/admin/passes").set(bearer(admin.token)).send({ supplierId: yard.id, feature: "assistant", days: 10 }).expect(201);
  expect(res.body).toMatchObject([{ feature: "assistant", state: "pass", hasPass: true }]);
  expect(await prisma.premiumPass.findFirstOrThrow()).toMatchObject({ source: "gift", givenById: admin.id });
  expect(await get(`suppliers/${yard.id}/premium`)).toMatchObject([{ state: "pass" }]);
  await http().post("/v1/admin/passes").set(bearer(admin.token)).send({ supplierId: "nope", feature: "assistant", days: 10 }).expect(404);
});
