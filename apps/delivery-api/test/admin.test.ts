import { prisma } from "@stroybazaar/db";
import { stroyporter } from "@stroybazaar/delivery-db";
import { beforeEach, describe, expect, it } from "vitest";
import { assigned, bearer, driver, failSms, http, market, post, sentSms, step, t, type Market } from "./helpers";

let m: Market;
beforeEach(async () => {
  m = await market();
});
const admin = () => bearer(m.admin.token);

describe("admin access", () => {
  it.each(["/sizes", "/drivers", "/loads"])("%s is for admins only", async (path) => {
    await http().get(`/v1/admin${path}`).expect(401);
    await http().get(`/v1/admin${path}`).set(bearer(m.yard.staff.token)).expect(403);
    await http().get(`/v1/admin${path}`).set(admin()).expect(200);
  });
});

describe("sizes and prices", () => {
  it("adds and changes a size, and sets or clears a city's price", async () => {
    const made = await http().post("/v1/admin/sizes").set(admin()).send({ name: t("Van"), maxKg: 800, position: 1, active: true }).expect(201);
    const url = `/v1/admin/sizes/${made.body.id}`;
    await http().patch(url).set(admin()).send({ maxKg: 900 }).expect(200);
    const priced = await http().put(`${url}/prices`).set(admin()).send({ prices: [{ city: "dushanbe", amount: 90 }, { city: "khujand", amount: 80 }] }).expect(200);
    expect(priced.body).toMatchObject({ maxKg: 900, prices: [{ city: "dushanbe", amount: 90 }, { city: "khujand", amount: 80 }] });
    const cleared = await http().put(`${url}/prices`).set(admin()).send({ prices: [{ city: "khujand", amount: 85.5 }] }).expect(200);
    expect(cleared.body.prices).toEqual([{ city: "khujand", amount: 85.5 }]);
  });

  it("shows drivers the active sizes only", async () => {
    await http().patch(`/v1/admin/sizes/${m.large.id}`).set(admin()).send({ active: false }).expect(200);
    const res = await http().get("/v1/sizes").set(bearer(m.a.token)).expect(200);
    expect(res.body.map((s: { id: string }) => s.id)).toEqual([m.small.id]);
  });
});

describe("drivers", () => {
  const status = (driverId: string, body: object) => http().post(`/v1/admin/drivers/${driverId}/status`).set(admin()).send(body);

  it("lists the waiting ones, with their phone", async () => {
    const waiting = await driver(m.small.id, { status: "pending", name: "Waiting" });
    const res = await http().get("/v1/admin/drivers?status=pending").set(admin()).expect(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toMatchObject({ name: "Waiting", phone: waiting.phone });
  });

  it("approves with an SMS, and a failing SMS doesn't undo it", async () => {
    const waiting = await driver(m.small.id, { status: "pending" });
    failSms(new Error("NO_PROVIDER"));
    await status(waiting.driverId, { status: "approved" }).expect(200);
    expect(sentSms).toHaveLength(1);
    expect(sentSms[0]!.phone).toBe(waiting.phone);
    expect((await stroyporter.driver.findUniqueOrThrow({ where: { id: waiting.driverId } })).status).toBe("approved");
  });

  it("needs a reason to reject or suspend", async () => {
    expect((await status(m.a.driverId, { status: "rejected" }).expect(422)).body.code).toBe("REASON_REQUIRED");
    await status(m.a.driverId, { status: "suspended", reason: "  " }).expect(422);
    expect((await status(m.a.driverId, { status: "suspended", reason: "Complaints" }).expect(200)).body).toMatchObject({ status: "suspended", statusReason: "Complaints" });
  });
});

describe("loads", () => {
  it("shows a load with its steps, and lists by status", async () => {
    const { loadId } = await assigned(m);
    await post(m);
    const list = await http().get("/v1/admin/loads?status=assigned").set(admin()).expect(200);
    expect(list.body.map((l: { id: string }) => l.id)).toEqual([loadId]);
    const one = await http().get(`/v1/admin/loads/${loadId}`).set(admin()).expect(200);
    expect(one.body.events.map((e: { kind: string }) => e.kind)).toEqual(["posted", "chosen"]);
    expect(one.body).toMatchObject({ price: 150, supplierName: "Yard", driver: { name: "Driver A", phone: m.a.phone } });
  });

  it("corrects a stuck load, with a reason, and the order follows", async () => {
    const { loadId, orderId } = await assigned(m);
    await step(loadId, m.a.token, "picked-up").expect(200);
    const correct = (body: object) => http().post(`/v1/admin/loads/${loadId}/correct`).set(admin()).send(body);
    await correct({ status: "delivered" }).expect(422);
    await correct({ status: "delivered", reason: "Driver's phone died" }).expect(200);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe("delivered");
    expect((await correct({ status: "cancelled", reason: "Again" }).expect(409)).body.code).toBe("LOAD_CHANGED");
  });

  it("cancelling a picked-up load gives the order back to the supplier", async () => {
    const { loadId, orderId } = await assigned(m);
    await step(loadId, m.a.token, "picked-up").expect(200);
    await http().post(`/v1/admin/loads/${loadId}/correct`).set(admin()).send({ status: "cancelled", reason: "Breakdown" }).expect(200);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe("confirmed");
    expect(sentSms.at(-1)!.phone).toBe(m.a.phone);
  });
});
