import { prisma } from "@stroybazaar/db";
import { receiveOrder } from "@stroybazaar/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createNotify } from "../src/notices";
import { tellDrivers } from "../src/upkeep";
import { ask, assigned, bearer, candidates, choose, http, inHours, market, order, post, sentSms, step, supplier, type Market } from "./helpers";

let m: Market;
beforeEach(async () => {
  m = await market();
});
const staff = () => m.yard.staff.token;
const pick = (loadId: string, requestId: string) => http().post(`/v1/supplier/loads/${loadId}/choose`).set(bearer(staff())).send({ requestId });
const board = async (token: string) => (await http().get("/v1/board").set(bearer(token)).expect(200)).body as { asked: number; myRequest: object | null }[];

describe("a request that no longer holds", () => {
  it("isn't offered or chosen once its arrival time has passed, until the driver gives a new one", async () => {
    const { loadId } = await post(m);
    await ask(loadId, m.a.token).expect(200);
    const [candidate] = await candidates(loadId, staff());
    await prisma.loadRequest.updateMany({ where: { loadId }, data: { arriveAt: new Date(inHours(-1)) } });

    expect(await candidates(loadId, staff())).toEqual([]);
    const res = await pick(loadId, candidate!.requestId);
    expect([res.status, res.body.code]).toEqual([409, "LOAD_CHANGED"]);
    expect(await board(m.a.token)).toMatchObject([{ asked: 0, myRequest: null }]);
    const page = await http().get(`/v1/supplier/orders/${(await prisma.load.findUniqueOrThrow({ where: { id: loadId } })).orderId}/delivery`).set(bearer(staff()));
    expect(page.body.load.asked).toBe(0);

    await ask(loadId, m.a.token, inHours(2)).expect(200);
    expect((await choose(loadId, staff(), "Driver A")).status).toBe(200);
  });

  it("still holds a few minutes past the arrival time", async () => {
    const { loadId } = await post(m);
    await ask(loadId, m.a.token).expect(200);
    await prisma.loadRequest.updateMany({ where: { loadId }, data: { arriveAt: new Date(inHours(-0.1)) } });
    expect((await choose(loadId, staff(), "Driver A")).status).toBe(200);
  });

  it.each([["capacity", { capacityKg: 500 }], ["size", null]] as const)("isn't offered or chosen when the driver's new vehicle is too small by %s", async (_by, change) => {
    const { loadId } = await post(m, { weightKg: 1400 });
    await ask(loadId, m.a.token).expect(200);
    const [candidate] = await candidates(loadId, staff());
    const tiny = await prisma.vehicleSize.create({ data: { name: { en: "Car", ru: "Car", tj: "Car" }, maxKg: 400, position: 1 } });
    await prisma.driver.update({ where: { id: m.a.driverId }, data: change ?? { sizeId: tiny.id } });
    expect(await candidates(loadId, staff())).toEqual([]);
    const res = await pick(loadId, candidate!.requestId);
    expect([res.status, res.body.code]).toEqual([409, "LOAD_CHANGED"]);
  });
});

describe("a buyer's receipt that ends a load", () => {
  const receive = (orderId: string) => receiveOrder(orderId, ["confirmed", "out_for_delivery", "delivered"], m.buyer.id);

  const tell = () => tellDrivers(createNotify({ send: async (sms) => void sentSms.push(sms) }));

  it("tells the chosen driver once, even from two servers at the same time", async () => {
    const { orderId } = await assigned(m);
    sentSms.length = 0;
    await receive(orderId);
    await Promise.all(Array.from({ length: 6 }, tell));
    await tell();
    expect(sentSms.map((s) => [s.phone, s.text])).toEqual([[m.a.phone, expect.stringContaining("отменён")]]);
  });

  it("tells nobody when no driver was chosen, or the driver already has the goods", async () => {
    const open = await post(m);
    await ask(open.loadId, m.b.token).expect(200);
    const taken = await assigned(m);
    await step(taken.loadId, m.a.token, "picked-up").expect(200);
    await receive(open.orderId);
    await receive(taken.orderId);
    sentSms.length = 0;
    await tell();
    expect(sentSms).toEqual([]);
    expect(await prisma.load.count({ where: { activeOrderId: null } })).toBe(2);
  });
});

describe("the deliveries of several orders at once", () => {
  const list = (ids: string[], token = staff()) => http().get("/v1/supplier/deliveries").query({ orderIds: ids.join(",") }).set(bearer(token));

  it("says for each what its own page says, with the drivers asking", async () => {
    const asking = await post(m);
    await ask(asking.loadId, m.b.token).expect(200);
    const taken = await assigned(m);
    const plain = await order(m.yard.id, m.buyer.id, { city: "khujand" });
    const ids = [asking.orderId, taken.orderId, plain.id];
    const { body } = await list(ids).expect(200);
    expect(body.map((d: { orderId: string }) => d.orderId)).toEqual(ids);
    for (const { orderId, candidates: asked, ...rest } of body) {
      expect(rest).toEqual((await http().get(`/v1/supplier/orders/${orderId}/delivery`).set(bearer(staff())).expect(200)).body);
      expect(asked).toEqual(rest.load?.status === "open" ? await candidates(rest.load.id, staff()) : []);
    }
    expect(body[0].candidates).toHaveLength(1);
    expect(body[2]).toMatchObject({ load: null, offers: [] });
  });

  it("leaves out orders of another supplier, and takes at most 100", async () => {
    const { orderId } = await post(m);
    expect((await list([orderId], (await supplier("Other")).staff.token).expect(200)).body).toEqual([]);
    await list(Array.from({ length: 101 }, (_, i) => `x${i}`)).expect(422);
    expect((await http().get("/v1/supplier/deliveries?orderIds=").set(bearer(staff())).expect(200)).body).toEqual([]);
  });

  it("asks the databases no more for 30 orders than for 3", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 30; i++) ids.push((await order(m.yard.id, m.buyer.id)).id);
    const count = async (some: string[]) => {
      const spies = [vi.spyOn(prisma.order, "findMany"), vi.spyOn(prisma.load, "findMany"), vi.spyOn(prisma.load, "findFirst"), vi.spyOn(prisma.deliveryPrice, "findMany")];
      await list(some).expect(200);
      const calls = spies.reduce((sum, spy) => sum + spy.mock.calls.length, 0);
      spies.forEach((spy) => spy.mockRestore());
      return calls;
    };
    expect(await count(ids)).toBe(await count(ids.slice(0, 3)));
  });
});
