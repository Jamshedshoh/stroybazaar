import { stroyporter } from "@stroybazaar/delivery-db";
import { beforeEach, describe, expect, it } from "vitest";
import { ask, bearer, driver, http, inHours, market, post, t, type Market } from "./helpers";

let m: Market;
beforeEach(async () => {
  m = await market();
});
const board = async (token: string) => (await http().get("/v1/board").set(bearer(token)).expect(200)).body as Record<string, unknown>[];

describe("the board", () => {
  it("shows the goods, weight, areas, price and how many asked, and nothing private", async () => {
    const { loadId } = await post(m, { note: "Ring at the gate" });
    await ask(loadId, m.b.token).expect(200);
    const [load] = await board(m.a.token);
    expect(load).toMatchObject({
      id: loadId, weightKg: 1000, pickupArea: "Korvon", dropoffArea: "Centre", price: 150, asked: 1, fit: "ok", myRequest: null,
      goods: [{ name: t("Cement M400"), quantity: 50, unit: t("bag") }],
    });
    const json = JSON.stringify(load);
    for (const secret of ["gate 3", "Lenin", "Buyer Name", m.buyer.phone, m.yard.staff.phone, "+992 372", "Ring at"]) expect(json).not.toContain(secret);
  });

  it("is for approved drivers", async () => {
    const waiting = await driver(m.small.id, { status: "pending" });
    for (const token of [waiting.token, m.buyer.token]) {
      expect((await http().get("/v1/board").set(bearer(token)).expect(403)).body.code).toBe("NOT_A_DRIVER");
    }
  });

  it("shows only open loads in the driver's cities that haven't expired", async () => {
    const { loadId } = await post(m);
    const elsewhere = await driver(m.small.id, { cities: ["khujand"] });
    expect(await board(elsewhere.token)).toEqual([]);
    await stroyporter.load.update({ where: { id: loadId }, data: { readyAt: new Date(Date.now() - 24 * 3_600_000 - 1000) } });
    expect(await board(m.a.token)).toEqual([]);
    expect((await ask(loadId, m.a.token)).status).toBe(409);
  });

  it("marks a load too big for the vehicle and refuses asking for it", async () => {
    const { loadId } = await post(m, { sizeId: m.large.id, weightKg: 100 });
    const light = await driver(m.small.id, { capacityKg: 900 });
    const { loadId: heavy } = await post(m, { weightKg: 1000 });
    expect((await board(m.a.token)).find((l) => l.id === loadId)!.fit).toBe("too_small");
    expect((await board(light.token)).find((l) => l.id === heavy)!.fit).toBe("too_small");
    expect((await ask(loadId, m.a.token)).body.code).toBe("VEHICLE_TOO_SMALL");
  });
});

describe("asking", () => {
  it("can be changed and withdrawn", async () => {
    const { loadId } = await post(m);
    await ask(loadId, m.a.token, inHours(1)).expect(200);
    const later = inHours(2);
    await ask(loadId, m.a.token, later).expect(200);
    expect((await board(m.a.token))[0]!.myRequest).toEqual({ arriveAt: later });
    await http().delete(`/v1/board/${loadId}/request`).set(bearer(m.a.token)).expect(204);
    expect((await board(m.a.token))[0]).toMatchObject({ myRequest: null, asked: 0 });
    await ask(loadId, m.a.token).expect(200);
  });

  it("refuses an arrival in the past or after the load expires", async () => {
    const { loadId } = await post(m);
    expect((await ask(loadId, m.a.token, inHours(-1))).body.code).toBe("BAD_ARRIVAL_TIME");
    expect((await ask(loadId, m.a.token, inHours(26))).body.code).toBe("BAD_ARRIVAL_TIME");
  });
});
