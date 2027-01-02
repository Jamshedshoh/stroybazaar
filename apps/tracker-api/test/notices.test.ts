import { prisma } from "@stroybazaar/db";
import { beforeEach, expect, it } from "vitest";
import { readPush, tellBuyers, type PushInput } from "../src/notices";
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

it("never says the driver is coming when the driver was removed", async () => {
  await given({ leftMinutesAgo: 30 });
  await given();
  await tell();
  await prisma.ownDriver.delete({ where: { id: y.driverId } });
  expect(await tell()).toEqual([]);
});

it("tells someone who was pushed back when their turn comes again", async () => {
  const [first, second] = [await given({ leftMinutesAgo: 30 }), await given()];
  await tell();
  await as(y.rustam.token).put("/driver/next", { orderId: second }).expect(204);
  expect(await tell()).toEqual([expect.stringMatching(new RegExp(`^${second}: You are next`))]);
  await prisma.order.update({ where: { id: second }, data: { status: "delivered" } });
  expect(await tell()).toEqual([expect.stringMatching(new RegExp(`^${first}: You are next`))]);
});

it("goes on telling about a drive longer than 12 hours", async () => {
  const id = await given();
  await tell();
  await prisma.order.update({ where: { id }, data: { goodsPickedUpAt: inMinutes(-20 * 60) } });
  await time(id, inMinutes(90));
  expect(await tell()).toEqual([expect.stringContaining("time has changed")]);
});

it("says nothing of an order that was delivered or switched off while others were being told", async () => {
  const [, second, third] = [await given({ leftMinutesAgo: 30 }), await given({ leftMinutesAgo: 20 }), await given()];
  await tellBuyers({
    send: async (input) => {
      sent.push(input);
      await prisma.order.update({ where: { id: second }, data: { status: "delivered" } });
      await prisma.tracking.update({ where: { orderId: third }, data: { chosen: false } });
    },
  });
  expect(sent).toHaveLength(1);
});

it("sends through message-api with its key, and names only the code of a refusal", async () => {
  expect(readPush({ MESSAGE_API_URL: "http://m/v1" })).toBeNull();
  const calls: [string, RequestInit][] = [];
  const answer = (status: number, body: object) => (async (url: string, init: RequestInit) => (calls.push([url, init]), Response.json(body, { status }))) as unknown as typeof fetch;
  const env = { MESSAGE_API_URL: "http://m/v1/", MESSAGE_API_KEY: "k" };
  const input: PushInput = { userId: "u", text: "Hi", data: { type: "order", orderId: "o" } };
  await readPush(env, answer(200, {}))!.send(input);
  expect(calls[0]![0]).toBe("http://m/v1/messages");
  expect(calls[0]![1].headers).toMatchObject({ "X-Service-Key": "k" });
  expect(JSON.parse(calls[0]![1].body as string)).toMatchObject({ purpose: "delivery_notice", channel: "push", to: { userId: "u", app: "buyer" }, text: "Hi" });
  await expect(readPush(env, answer(409, { code: "NO_DEVICES", message: "k" }))!.send(input)).rejects.toThrow(/^NO_DEVICES$/);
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
