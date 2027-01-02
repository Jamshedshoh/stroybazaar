import { prisma } from "@stroybazaar/db";
import { moveOrderByHand } from "@stroybazaar/server";
import { beforeEach, expect, it } from "vitest";
import { as, inMinutes, order, ownDriver, person, shown, supplier, yard, type Yard } from "./helpers";

let y: Yard;
beforeEach(async () => {
  y = await yard();
});
const mine = async () => (await as(y.rustam.token).get("/driver/tracking").expect(200)).body as { orderId: string; on: boolean; isNext: boolean; arriveAt: string | null }[];
const next = (orderId: string) => as(y.rustam.token).put("/driver/next", { orderId });
const time = (orderId: string, at: Date | null, token = y.rustam.token) => as(token).put(`/driver/orders/${orderId}/arrival`, { at: at?.toISOString() ?? null });
const given = (data: Parameters<typeof order>[2] = {}) => order(y.shop.id, y.buyer.id, { ownDriverId: y.driverId, on: true, ...data });

it("takes the order picked up first as the next one, until the driver says otherwise", async () => {
  const [first, second] = [await given({ leftMinutesAgo: 30 }), await given({ leftMinutesAgo: 20 })];
  expect((await y.seen(first)).turn).toBe("next");
  expect((await y.seen(second)).turn).toBe("other_first");
  await next(second).expect(204);
  expect((await y.seen(first)).turn).toBe("other_first");
  expect((await y.seen(second)).turn).toBe("next");
  expect((await mine()).filter((row) => row.isNext).map((row) => row.orderId)).toEqual([second]);
  await moveOrderByHand(second, "out_for_delivery", "delivered", y.rustam.id);
  expect((await y.seen(first)).turn).toBe("next");
});

it("has one next order for a driver of two suppliers, tracked or not", async () => {
  const other = await supplier("Other");
  const theirs = await order(other.id, y.buyer.id, { ownDriverId: (await ownDriver(other.id, y.rustam.phone)).id, leftMinutesAgo: 60 });
  const ours = await given();
  expect((await y.seen(ours)).turn).toBe("other_first");
  expect((await mine()).map(({ orderId, on, isNext }) => ({ orderId, on, isNext }))).toEqual([
    { orderId: theirs, on: false, isNext: true },
    { orderId: ours, on: true, isNext: false },
  ]);
  await next(ours).expect(204);
  expect((await y.seen(ours)).turn).toBe("next");
});

it("lets the driver give the time before leaving and change it on the way", async () => {
  const id = await given({ status: "confirmed" });
  const when = inMinutes(60);
  await time(id, when).expect(204);
  expect(await mine()).toEqual([{ orderId: id, on: true, isNext: false, place: null, arriveAt: shown(when), byRoad: false }]);
  await moveOrderByHand(id, "confirmed", "out_for_delivery", y.rustam.id);
  expect(await y.seen(id)).toMatchObject({ step: "on_the_way", turn: "next", arrival: { at: shown(when), by: "driver" } });
  await time(id, inMinutes(120)).expect(204);
  expect((await y.seen(id)).arrival.at).toBe(shown(inMinutes(120)));
});

it("refuses what doesn't fit: no tracking, not on the way, over", async () => {
  expect((await time(await given({ on: false }), inMinutes(30)).expect(409)).body.code).toBe("NOT_TRACKED");
  expect((await next(await given({ status: "confirmed" })).expect(409)).body.code).toBe("NOT_ON_THE_WAY");
  expect((await time(await given({ status: "delivered" }), inMinutes(30)).expect(409)).body.code).toBe("ORDER_OVER");
  expect((await time(await given(), inMinutes(-30)).expect(422)).body.code).toBe("BAD_TIME");
});

it("is only for the order's driver, with a proved number", async () => {
  const id = await given();
  const stranger = await person();
  await time(id, inMinutes(30), stranger.token).expect(404);
  await as(stranger.token).put("/driver/next", { orderId: id }).expect(404);
  expect((await as(stranger.token).get("/driver/tracking").expect(200)).body).toEqual([]);
  await prisma.user.update({ where: { id: y.rustam.id }, data: { phoneVerifiedAt: null } });
  for (const res of [await next(id), await time(id, null), await as(y.rustam.token).get("/driver/tracking")]) {
    expect([res.status, res.body.code]).toEqual([403, "PHONE_NOT_PROVED"]);
  }
});

it("has no turn when nobody from the supplier's list brings it", async () => {
  expect((await y.seen(await order(y.shop.id, y.buyer.id, { on: true }))).turn).toBeNull();
});
