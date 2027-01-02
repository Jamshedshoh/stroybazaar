import { prisma } from "@stroybazaar/db";
import { beforeEach, expect, it } from "vitest";
import { tellBuyers, type PushInput } from "../src/notices";
import { as, inMinutes, order, person, yard, type Yard } from "./helpers";

let y: Yard;
let sent: PushInput[];
const push = { send: async (input: PushInput) => void sent.push(input) };
const tell = async () => {
  sent = [];
  await tellBuyers(push);
  return sent.map(({ text, data }) => `${data.orderId}: ${text}`);
};
beforeEach(async () => {
  y = await yard();
  sent = [];
});
const given = (data: Parameters<typeof order>[2] = {}) => order(y.shop.id, y.buyer.id, { ownDriverId: y.driverId, on: true, ...data });
const time = (orderId: string, at: Date) => as(y.rustam.token).put(`/driver/orders/${orderId}/arrival`, { at: at.toISOString() }).expect(204);

it("tells once that the order is on the way, with the time", async () => {
  const id = await given();
  await time(id, new Date(Date.UTC(new Date().getUTCFullYear() + 0, new Date().getUTCMonth(), new Date().getUTCDate() + 1, 10, 40)));
  const [text, ...more] = await tell();
  expect(more).toEqual([]);
  // 10:40 UTC is 15:40 in Tajikistan.
  expect(text).toMatch(new RegExp(`^${id}: Your order is on the way\\. .*15:40`));
  expect(sent[0]).toMatchObject({ userId: y.buyer.id, data: { type: "order", orderId: id } });
  expect(await tell()).toEqual([]);
});

it("speaks the buyer's language, and works without a time", async () => {
  const buyer = await person({ language: "ru" });
  await order(y.shop.id, buyer.id, { on: true });
  expect(await tell()).toEqual([expect.stringMatching(/Ваш заказ в пути\.$/)]);
});

it("tells who waited behind another order when they are next", async () => {
  const [first, second] = [await given({ leftMinutesAgo: 30 }), await given()];
  expect(await tell()).toHaveLength(2);
  expect(await tell()).toEqual([]);
  await prisma.order.update({ where: { id: first }, data: { status: "delivered" } });
  expect(await tell()).toEqual([expect.stringMatching(new RegExp(`^${second}: You are next`))]);
  expect(await tell()).toEqual([]);
});

it("tells of a time moved by half an hour or more, and of a first one", async () => {
  const id = await given();
  await tell();
  const at = inMinutes(60);
  await time(id, at);
  expect(await tell()).toHaveLength(1);
  await time(id, inMinutes(29, at.getTime()));
  expect(await tell()).toEqual([]);
  await time(id, inMinutes(30, at.getTime()));
  expect(await tell()).toEqual([expect.stringContaining("time has changed")]);
  expect(await tell()).toEqual([]);
});

it("stays silent about orders that aren't tracked, haven't left, or left long ago", async () => {
  await given({ on: false });
  await given({ status: "confirmed" });
  await given({ leftMinutesAgo: 13 * 60 });
  await order(y.shop.id, y.buyer.id, { way: "buyer_driver", on: true });
  expect(await tell()).toEqual([]);
  await prisma.supplier.update({ where: { id: y.shop.id }, data: { trackDeliveries: true } });
  await order(y.shop.id, y.buyer.id);
  expect(await tell()).toHaveLength(1);
});

it("sends one push when two checks run at once, and goes on after a failure", async () => {
  const ids = [await given(), await given(), await given(), await given()];
  // Connections opened first and slow pushes, so that every check reads the orders before the first one is through.
  await Promise.all(Array.from({ length: 5 }, () => prisma.$queryRaw`SELECT 1 FROM pg_sleep(1)`));
  const slow = { send: (input: PushInput) => new Promise<void>((done) => setTimeout(() => { sent.push(input); done(); }, 50)) };
  await Promise.all(Array.from({ length: 5 }, () => tellBuyers(slow)));
  expect(sent.map((one) => one.data.orderId).sort()).toEqual(ids.sort());
  await order(y.shop.id, y.buyer.id, { on: true });
  await order(y.shop.id, y.buyer.id, { on: true });
  let tries = 0;
  await tellBuyers({ send: async () => { tries++; throw new Error("NO_DEVICES"); } });
  expect(tries).toBe(2);
});
