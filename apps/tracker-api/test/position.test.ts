import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { prisma } from "@stroybazaar/db";
import { moveOrderByHand, receiveOrder } from "@stroybazaar/server";
import { afterAll, afterEach, beforeEach, expect, it } from "vitest";
import { dropLeftovers } from "../src/positions";
import { as, http, inMinutes, order, ownDriver, person, supplier, yard, type Yard } from "./helpers";

let y: Yard;
let osrm: Server | undefined;
beforeEach(async () => {
  y = await yard();
  delete process.env.OSRM_URL;
});
afterEach(() => void osrm?.close());
afterAll(() => void delete process.env.OSRM_URL);

const HERE = { lat: 38.56, lng: 68.78 };
const THERE = { lat: 38.5, lng: 68.7 };
const given = (data: Parameters<typeof order>[2] = {}) => order(y.shop.id, y.buyer.id, { ownDriverId: y.driverId, on: true, ...data });
const send = async (more: object = {}, token = y.rustam.token) => (await post("/driver/position", { ...HERE, accuracy: 20, secondsAgo: 0, ...more }, token).expect(200)).body.share as boolean;
const post = (path: string, body: object, token: string) => http().post(`/v1${path}`).set({ Authorization: `Bearer ${token}` }).send(body);
const del = (path: string, token: string) => http().delete(`/v1${path}`).set({ Authorization: `Bearer ${token}` });
const kept = (orderId: string) => prisma.position.findUnique({ where: { orderId } });
const supplierSees = async (orderId: string) => (await as(y.shop.token).get(`/supplier/tracking?orderIds=${orderId}`).expect(200)).body[0].tracking;
/** A route service that takes `seconds`, and how often it was asked. */
const roads = async (answer: () => object, delay = 0) => {
  const asked: string[] = [];
  osrm = createServer((req, res) => (asked.push(req.url!), setTimeout(() => res.end(JSON.stringify(answer())), delay)));
  await new Promise<void>((done) => osrm!.listen(0, done));
  process.env.OSRM_URL = `http://127.0.0.1:${(osrm.address() as AddressInfo).port}`;
  return asked;
};
const drive = (seconds: number) => () => ({ code: "Ok", routes: [{ duration: seconds }] });

it("shows the truck to the buyer and the supplier of the next order only", async () => {
  const other = await person();
  const first = await given({ leftMinutesAgo: 30 });
  const second = await order(y.shop.id, other.id, { ownDriverId: y.driverId, on: true });
  expect(await send()).toBe(true);
  expect((await y.seen(first)).position).toMatchObject({ ...HERE, old: false });
  expect((await supplierSees(first)).position).toMatchObject(HERE);
  expect((await y.seen(second, other.token)).position).toBeNull();
  await as(other.token).get(`/buyer/orders/${first}/tracking`).expect(404);

  await as(y.rustam.token).put("/driver/next", { orderId: second }).expect(204);
  expect(await kept(first)).toBeNull();
  await send(THERE);
  expect((await y.seen(first)).position).toBeNull();
  expect((await y.seen(second, other.token)).position).toMatchObject(THERE);
  expect(await prisma.position.count()).toBe(1);
});

it("keeps only the last one, and ignores old, vague and overtaken ones", async () => {
  const id = await given();
  await send({ secondsAgo: 60 });
  const before = (await kept(id))!;
  expect(Date.now() - before.at.getTime()).toBeGreaterThan(55_000);
  for (const bad of [{ secondsAgo: 120 }, { secondsAgo: 301 }, { accuracy: 501 }]) expect(await send({ ...THERE, ...bad })).toBe(true);
  expect(await kept(id)).toEqual(before);
  await send({ ...THERE, secondsAgo: 5 });
  expect(await kept(id)).toMatchObject(THERE);
  await post("/driver/position", { lat: 91, lng: 0, accuracy: 1, secondsAgo: 0 }, y.rustam.token).expect(422);
});

it("tells the phone to stop when nobody waits to see it", async () => {
  expect(await send()).toBe(false);
  const id = await given({ status: "confirmed" });
  expect(await send()).toBe(false);
  const quiet = await given({ on: false });
  expect(await send()).toBe(false);
  expect(await send({}, (await person()).token)).toBe(false);
  await post("/driver/position", { ...HERE, accuracy: 1, secondsAgo: 0 }, (await person({ proved: false })).token).expect(403);
  expect([await kept(id), await kept(quiet)]).toEqual([null, null]);
});

it.each(["delivered", "received", "tracking off", "sharing off", "another driver"])("is gone at once: %s", async (how) => {
  const id = await given();
  await send();
  expect(await kept(id)).not.toBeNull();
  if (how === "delivered") await moveOrderByHand(id, "out_for_delivery", "delivered", y.rustam.id);
  if (how === "received") await receiveOrder(id, ["out_for_delivery"], y.buyer.id);
  if (how === "tracking off") await as(y.shop.token).put(`/supplier/orders/${id}/tracking`, { on: false }).expect(200);
  if (how === "sharing off") await del("/driver/position", y.rustam.token).expect(204);
  if (how === "another driver") {
    const { forgetDriver } = await import("@stroybazaar/server");
    await prisma.$transaction((tx) => forgetDriver(tx, { id }));
  }
  expect(await kept(id)).toBeNull();
});

it("doesn't come back with a position sent while the order is being delivered", async () => {
  const id = await given();
  await Promise.all(Array.from({ length: 4 }, () => prisma.$queryRaw`SELECT 1 FROM pg_sleep(1)`));
  const { waiting } = await prisma.$transaction(async (tx) => {
    await tx.order.update({ where: { id }, data: { status: "delivered" } });
    const waiting = send();
    await new Promise((done) => setTimeout(done, 700));
    return { waiting };
  });
  expect(await waiting).toBe(false);
  expect(await kept(id)).toBeNull();
});

it("grows old after 5 minutes, disappears after 30, and leftovers are deleted", async () => {
  const id = await given();
  await send();
  const age = (minutes: number) => prisma.position.update({ where: { orderId: id }, data: { at: inMinutes(-minutes) } });
  await age(6);
  expect((await y.seen(id)).position).toMatchObject({ old: true });
  await dropLeftovers();
  expect(await kept(id)).not.toBeNull();
  await age(31);
  expect((await y.seen(id)).position).toBeNull();
  await dropLeftovers();
  expect(await kept(id)).toBeNull();
  // An order that ended in some other way, and a supplier who no longer shows every delivery.
  await send();
  await prisma.order.update({ where: { id }, data: { status: "cancelled" } });
  await dropLeftovers();
  expect(await kept(id)).toBeNull();
  const shop = await supplier("Two", true);
  const theirs = await order(shop.id, y.buyer.id, { ownDriverId: (await ownDriver(shop.id, y.rustam.phone)).id });
  await send();
  expect(await kept(theirs)).not.toBeNull();
  await dropLeftovers();
  expect(await kept(theirs)).not.toBeNull();
  await prisma.supplier.update({ where: { id: shop.id }, data: { trackDeliveries: false } });
  await dropLeftovers();
  expect(await kept(theirs)).toBeNull();
});

const mark = (id: string, body: object, token = y.buyer.token) => as(token).put(`/buyer/orders/${id}/place`, body);

it("lets the buyer mark the place, for the driver to find", async () => {
  const id = await given({ status: "confirmed" });
  const places = async () => (await as(y.rustam.token).get("/driver/tracking").expect(200)).body.map((row: { place: unknown }) => row.place);
  expect(await places()).toEqual([null]);
  expect((await mark(id, THERE).expect(200)).body.place).toEqual(THERE);
  expect(await places()).toEqual([THERE]);
  expect((await mark(id, { lat: 41.31, lng: 69.28 }).expect(422)).body.code).toBe("BAD_PLACE");
  await mark(id, HERE, (await person()).token).expect(404);
  expect((await del(`/buyer/orders/${id}/place`, y.buyer.token).expect(200)).body.place).toBeNull();
  const quiet = await given({ on: false });
  expect((await mark(quiet, HERE).expect(409)).body.code).toBe("NOT_TRACKED");
  await mark(id, THERE).expect(200);
  await prisma.order.update({ where: { id }, data: { status: "delivered" } });
  expect((await y.seen(id)).place).toBeNull();
  expect(await places()).toEqual([null]);
  expect((await mark(id, HERE).expect(409)).body.code).toBe("ORDER_OVER");
});

it("works the time out from the road, a third longer than for a car, at most once a minute", async () => {
  const asked = await roads(drive(30 * 60));
  const id = await given();
  await as(y.rustam.token).put(`/driver/orders/${id}/arrival`, { at: inMinutes(180).toISOString() }).expect(204);
  await send({ secondsAgo: 20 });
  expect((await y.seen(id)).arrival.by).toBe("driver");
  await mark(id, THERE).expect(200);
  await send({ secondsAgo: 10 });
  const { arrival } = await y.seen(id);
  expect(arrival).toMatchObject({ by: "road", late: false });
  // The driver is told the same time, and that it isn't theirs to change.
  expect((await as(y.rustam.token).get("/driver/tracking").expect(200)).body[0]).toMatchObject({ arriveAt: arrival.at, byRoad: true });
  const minutes = (Date.parse(arrival.at) - Date.now()) / 60_000;
  expect(minutes).toBeGreaterThan(38);
  expect(minutes).toBeLessThan(44.1);
  expect(asked).toEqual([`/route/v1/driving/${HERE.lng},${HERE.lat};${THERE.lng},${THERE.lat}?overview=false`]);
  await send();
  expect(asked).toHaveLength(1);
  // The pin moves: asked again at the next position, and the old time is gone at once.
  await mark(id, { ...THERE, lat: 38.4 }).expect(200);
  expect((await y.seen(id)).arrival.by).toBe("driver");
  // A position grown old says nothing about the road.
  await prisma.position.update({ where: { orderId: id }, data: { roadArriveAt: inMinutes(10), roadCheckedAt: new Date(), at: inMinutes(-6) } });
  expect((await y.seen(id)).arrival.by).toBe("driver");
});

it.each<[string, () => object, number]>([["slow", drive(600), 1500], ["no road", () => ({ code: "NoRoute" }), 0], ["nonsense", () => ({ code: "Ok", routes: [{ duration: "soon" }] }), 0]])("does without the road: %s", async (_, answer, delay) => {
  await roads(answer, delay);
  const id = await given();
  await mark(id, THERE).expect(200);
  expect(await send()).toBe(true);
  expect(await y.seen(id)).toMatchObject({ arrival: null, position: HERE });
});

it("suggests a time before leaving, without keeping where the driver is", async () => {
  await roads(drive(20 * 60));
  const id = await given({ status: "confirmed" });
  const ask = (token = y.rustam.token) => post(`/driver/orders/${id}/road-time`, HERE, token);
  expect((await ask().expect(200)).body).toEqual({ minutes: null });
  await mark(id, THERE).expect(200);
  expect((await ask().expect(200)).body).toEqual({ minutes: 30 });
  await ask((await person()).token).expect(404);
  expect(await prisma.position.count()).toBe(0);
});

it("leaves nothing behind when another order becomes the next one while a position is being saved", async () => {
  const [first, second] = [await given({ leftMinutesAgo: 30 }), await given({ leftMinutesAgo: 20 })];
  await Promise.all(Array.from({ length: 4 }, () => prisma.$queryRaw`SELECT 1 FROM pg_sleep(1)`));
  const { waiting } = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM "Order" WHERE "id" = ${first} FOR UPDATE`;
    const waiting = send();
    await new Promise((done) => setTimeout(done, 700));
    await as(y.rustam.token).put("/driver/next", { orderId: second }).expect(204);
    return { waiting };
  });
  expect(await waiting).toBe(true);
  expect(await kept(first)).toBeNull();
});
