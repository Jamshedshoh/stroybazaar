import { prisma } from "@stroybazaar/db";
import { beforeEach, expect, it } from "vitest";
import { as, DAY, inMinutes, order, person, shown, supplier, trackingRow, yard, type Yard } from "./helpers";

let y: Yard;
beforeEach(async () => {
  y = await yard();
});
const turn = (id: string, on: boolean, token = y.shop.token) => as(token).put(`/supplier/orders/${id}/tracking`, { on });
const time = (id: string, at: Date | null) => as(y.shop.token).put(`/supplier/orders/${id}/arrival`, { at: at?.toISOString() ?? null });

it("is off at first; the supplier turns it on for one order, and the buyer sees the steps", async () => {
  const [id, other] = [await order(y.shop.id, y.buyer.id), await order(y.shop.id, y.buyer.id)];
  expect(await y.seen(id)).toEqual({ canTrack: true, on: false, step: "on_the_way", pickedUpAt: null, deliveredAt: null, turn: null, arrival: null, position: null, place: null });
  const { body } = await turn(id, true).expect(200);
  expect(body).toMatchObject({ on: true, step: "on_the_way", pickedUpAt: expect.any(String) });
  expect(await y.seen(id)).toEqual(body);
  expect((await y.seen(other)).on).toBe(false);
  await turn(id, false).expect(200);
  expect((await y.seen(id)).on).toBe(false);
});

it("tracks every delivery when the supplier wants that, except orders with a choice of their own", async () => {
  const [plain, off] = [await order(y.shop.id, y.buyer.id), await order(y.shop.id, y.buyer.id, { on: false })];
  const settings = as(y.shop.token);
  expect((await settings.get("/supplier/tracking-settings").expect(200)).body).toEqual({ every: false });
  expect((await settings.put("/supplier/tracking-settings", { every: true }).expect(200)).body).toEqual({ every: true });
  expect((await y.seen(plain)).on).toBe(true);
  expect((await y.seen(off)).on).toBe(false);
});

it("can't be turned on for an order the buyer picks up, or one that is over", async () => {
  await as(y.shop.token).put("/supplier/tracking-settings", { every: true }).expect(200);
  const pickup = await order(y.shop.id, y.buyer.id, { way: "pickup", status: "confirmed" });
  expect((await turn(pickup, true).expect(409)).body.code).toBe("CANT_TRACK");
  expect(await y.seen(pickup)).toMatchObject({ canTrack: false, on: false });
  for (const status of ["delivered", "confirmed_receipt", "cancelled"] as const) {
    expect((await turn(await order(y.shop.id, y.buyer.id, { status }), true).expect(409)).body.code).toBe("ORDER_OVER");
  }
});

it("lists the supplier's own orders only, and strangers find nothing", async () => {
  const id = await order(y.shop.id, y.buyer.id, { on: true });
  const other = await supplier("Other");
  const list = async (token: string) => (await as(token).get(`/supplier/tracking?orderIds=${id},nothing`).expect(200)).body;
  expect(await list(y.shop.token)).toEqual([{ orderId: id, tracking: expect.objectContaining({ on: true }) }]);
  expect(await list(other.token)).toEqual([]);
  await turn(id, false, other.token).expect(404);
  await as(other.token).put(`/supplier/orders/${id}/arrival`, { at: null }).expect(404);
  await as((await person()).token).get(`/buyer/orders/${id}/tracking`).expect(404);
  await as(y.buyer.token).put(`/supplier/orders/${id}/tracking`, { on: false }).expect(403);
});

it("lets the supplier give the time, change it and take it back", async () => {
  const id = await order(y.shop.id, y.buyer.id, { on: true, status: "confirmed" });
  const when = inMinutes(90);
  await time(id, when).expect(200);
  expect(await y.seen(id)).toMatchObject({ step: "preparing", arrival: { at: shown(when), by: "supplier", late: false } });
  await time(id, null).expect(200);
  expect((await y.seen(id)).arrival).toBeNull();
});

it("refuses a time that makes no sense, or for an order that isn't tracked", async () => {
  const id = await order(y.shop.id, y.buyer.id, { on: true });
  for (const at of [inMinutes(-10), new Date(Date.now() + 15 * DAY)]) expect((await time(id, at).expect(422)).body.code).toBe("BAD_TIME");
  const untracked = await order(y.shop.id, y.buyer.id);
  expect((await time(untracked, inMinutes(30)).expect(409)).body.code).toBe("NOT_TRACKED");
  expect(await trackingRow(untracked)).toBeNull();
});

it("says when it is over, without a time", async () => {
  const id = await order(y.shop.id, y.buyer.id, { status: "delivered", on: true });
  expect(await y.seen(id)).toMatchObject({ step: "delivered", turn: null, arrival: null, deliveredAt: expect.any(String) });
});

it("refuses a time when the order is being delivered at that very moment", async () => {
  const id = await order(y.shop.id, y.buyer.id, { on: true });
  // Connections opened first, or the request would only read the order after it is delivered.
  await Promise.all(Array.from({ length: 4 }, () => prisma.$queryRaw`SELECT 1 FROM pg_sleep(1)`));
  const answer = await prisma.$transaction(async (tx) => {
    await tx.order.update({ where: { id }, data: { status: "delivered" } });
    const waiting = time(id, inMinutes(30)).then((res) => res);
    await new Promise((done) => setTimeout(done, 700));
    return { waiting };
  });
  const res = await answer.waiting;
  expect([res.status, res.body.code]).toEqual([409, "ORDER_OVER"]);
  expect((await trackingRow(id))!.arriveAt).toBeNull();
});
