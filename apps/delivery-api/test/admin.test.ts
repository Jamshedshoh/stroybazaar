import { prisma } from "@stroybazaar/db";
import { beforeEach, describe, expect, it } from "vitest";
import { assigned, bearer, http, market, sentSms, step, t, type Market } from "./helpers";

let m: Market;
beforeEach(async () => {
  m = await market();
});
const admin = () => bearer(m.admin.token);

describe("admin access", () => {
  it.each(["/sizes", "/loads"])("%s is for admins only", async (path) => {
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
});

describe("loads", () => {
  it("shows a load with its steps, and lists by status", async () => {
    const { loadId } = await assigned(m);
    await step((await assigned(m)).loadId, m.a.token, "cancel").expect(200);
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
