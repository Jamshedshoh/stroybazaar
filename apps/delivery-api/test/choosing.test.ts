import { prisma } from "@stroybazaar/db";
import { stroyporter } from "@stroybazaar/delivery-db";
import { beforeEach, describe, expect, it } from "vitest";
import { ask, assigned, bearer, candidates, choose, http, inHours, market, post, sentSms, step, supplier, type Market } from "./helpers";

let m: Market;
beforeEach(async () => {
  m = await market();
});
const staff = () => m.yard.staff.token;
const requestStatus = async (loadId: string, driverId: string) => (await stroyporter.loadRequest.findUniqueOrThrow({ where: { loadId_driverId: { loadId, driverId } } })).status;

describe("candidates", () => {
  it("show rating, history with this supplier and arrival, and sort", async () => {
    // Driver A: one finished delivery for this yard, rated 5 and 4.
    const first = await assigned(m);
    await step(first.loadId, m.a.token, "picked-up").expect(200);
    await step(first.loadId, m.a.token, "delivered").expect(200);
    await stroyporter.driverRating.createMany({ data: [{ loadId: first.loadId, driverId: m.a.driverId, by: "supplier", stars: 5 }, { loadId: first.loadId, driverId: m.a.driverId, by: "buyer", stars: 4 }] });

    const { loadId } = await post(m);
    await ask(loadId, m.a.token, inHours(3)).expect(200);
    await ask(loadId, m.b.token, inHours(2)).expect(200);
    const list = await candidates(loadId, staff());
    expect(list.map((c) => c.name)).toEqual(["Driver B", "Driver A"]);
    expect(list[1]).toMatchObject({ rating: 4.5, ratingCount: 2, delivered: 1, cancelled: 0, late: 0, deliveredForYou: 1, capacityKg: 1500 });
    expect(list[0]).toMatchObject({ rating: null, ratingCount: 0, delivered: 0, deliveredForYou: 0 });
    expect((await candidates(loadId, staff(), "rating")).map((c) => c.name)).toEqual(["Driver A", "Driver B"]);
    expect(JSON.stringify(list)).not.toContain(m.a.phone);
  });

  it("belong to the supplier's own load", async () => {
    const { loadId } = await post(m);
    const other = await supplier("Other");
    await http().get(`/v1/supplier/loads/${loadId}/candidates`).set(bearer(other.staff.token)).expect(404);
  });
});

describe("choosing", () => {
  it("assigns the driver, tells the others no and sends one SMS", async () => {
    const { loadId, orderId } = await post(m);
    const arriveAt = inHours(1.5);
    await ask(loadId, m.a.token, arriveAt).expect(200);
    await ask(loadId, m.b.token).expect(200);
    const res = await choose(loadId, staff(), "Driver A");
    expect(res.body).toMatchObject({ status: "assigned", driver: { name: "Driver A", phone: m.a.phone, plate: "1234AB01" }, arriveAt });
    expect(await requestStatus(loadId, m.a.driverId)).toBe("chosen");
    expect(await requestStatus(loadId, m.b.driverId)).toBe("not_chosen");
    expect(sentSms.map((s) => s.phone)).toEqual([m.a.phone]);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe("confirmed");
  });

  it("withdraws the driver's other requests that clash, and only those", async () => {
    const [one, near, far] = [await post(m), await post(m), await post(m, { readyAt: inHours(5) })];
    await ask(one.loadId, m.a.token, inHours(1)).expect(200);
    await ask(near.loadId, m.a.token, inHours(2)).expect(200);
    await ask(far.loadId, m.a.token, inHours(6)).expect(200);
    await choose(one.loadId, staff(), "Driver A");
    expect(await requestStatus(near.loadId, m.a.driverId)).toBe("withdrawn");
    expect(await requestStatus(far.loadId, m.a.driverId)).toBe("waiting");
    expect((await ask(near.loadId, m.a.token, inHours(2))).body.code).toBe("DRIVER_BUSY");
  });

  it.each(["suspended", "pending"] as const)("leaves out a driver who became %s", async (status) => {
    const { loadId } = await post(m);
    await ask(loadId, m.a.token).expect(200);
    const [candidate] = await candidates(loadId, staff());
    await stroyporter.driver.update({ where: { id: m.a.driverId }, data: { status } });
    expect(await candidates(loadId, staff())).toEqual([]);
    const res = await http().post(`/v1/supplier/loads/${loadId}/choose`).set(bearer(staff())).send({ requestId: candidate!.requestId });
    expect([res.status, res.body.code]).toEqual([409, "LOAD_CHANGED"]);
  });

  const pick = (loadId: string, token: string, requestId: string) => http().post(`/v1/supplier/loads/${loadId}/choose`).set(bearer(token)).send({ requestId });
  const idOf = async (loadId: string, token: string, name: string) => (await candidates(loadId, token)).find((c) => c.name === name)!.requestId;
  const freeDrivers = () => stroyporter.load.updateMany({ data: { status: "cancelled", activeOrderId: null } });

  it("two choices at once: one wins", async () => {
    for (let i = 0; i < 10; i++) {
      const { loadId } = await post(m);
      await ask(loadId, m.a.token).expect(200);
      await ask(loadId, m.b.token).expect(200);
      const [a, b] = [await idOf(loadId, staff(), "Driver A"), await idOf(loadId, staff(), "Driver B")];
      const res = await Promise.all([pick(loadId, staff(), a), pick(loadId, staff(), b)]);
      expect(res.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(res.find((r) => r.status === 409)!.body.code).toBe("LOAD_CHANGED");
      expect(await stroyporter.loadRequest.count({ where: { loadId, status: "chosen" } })).toBe(1);
      await freeDrivers();
    }
  });

  it("two suppliers choosing different drivers who both asked for both loads: both succeed", async () => {
    const other = await supplier("Other");
    for (let i = 0; i < 10; i++) {
      const [x, y] = [await post(m), await post(m, {}, other)];
      for (const { loadId } of [x, y]) for (const d of [m.a, m.b]) await ask(loadId, d.token).expect(200);
      const [a, b] = [await idOf(x.loadId, staff(), "Driver A"), await idOf(y.loadId, other.staff.token, "Driver B")];
      const res = await Promise.all([pick(x.loadId, staff(), a), pick(y.loadId, other.staff.token, b)]);
      expect(res.map((r) => r.status)).toEqual([200, 200]);
      await freeDrivers();
    }
  });

  it("one driver, two loads at the same time: one succeeds", async () => {
    const other = await supplier("Other");
    for (let i = 0; i < 10; i++) {
      const [x, y] = [await post(m), await post(m, {}, other)];
      await ask(x.loadId, m.a.token, inHours(1)).expect(200);
      await ask(y.loadId, m.a.token, inHours(2)).expect(200);
      const [[cx], [cy]] = [await candidates(x.loadId, staff()), await candidates(y.loadId, other.staff.token)];
      const res = await Promise.all([pick(x.loadId, staff(), cx!.requestId), pick(y.loadId, other.staff.token, cy!.requestId)]);
      expect(res.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(res.find((r) => r.status === 409)!.body.code).toBe("DRIVER_BUSY");
      await freeDrivers();
    }
  });
});

describe("dropping the driver", () => {
  it("puts the load back with the others waiting again, and isn't the driver's cancellation", async () => {
    const { loadId } = await post(m);
    await ask(loadId, m.a.token).expect(200);
    await ask(loadId, m.b.token).expect(200);
    await choose(loadId, staff(), "Driver A");
    sentSms.length = 0;
    await http().post(`/v1/supplier/loads/${loadId}/drop`).set(bearer(staff())).expect(200);
    expect(sentSms.map((s) => s.phone)).toEqual([m.a.phone]);
    expect(await requestStatus(loadId, m.a.driverId)).toBe("not_chosen");
    expect((await candidates(loadId, staff())).map((c) => c.name)).toEqual(["Driver B"]);
    const again = await post(m);
    await ask(again.loadId, m.a.token).expect(200);
    expect((await candidates(again.loadId, staff()))[0]).toMatchObject({ cancelled: 0 });
  });
});
