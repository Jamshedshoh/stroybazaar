import { prisma } from "@stroybazaar/db";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { claudeAlways, message, reset, say, says, staff, start, stop, supplier, type Staff } from "./helpers";

const DAY = 24 * 60 * 60_000;
let farida: Staff;
let yard: Awaited<ReturnType<typeof supplier>>;
let depot: Awaited<ReturnType<typeof supplier>>;

beforeAll(start);
afterAll(stop);
beforeEach(async () => {
  await reset();
  yard = await supplier("Yard");
  depot = await supplier("Depot");
  farida = await staff("+992900000001", [yard]);
  claudeAlways(() => says("ok"));
  await prisma.assistantSettings.create({ data: { id: 1, dailyUsd: 100, monthlyUsd: 10, userFreeze: false } });
});

const premium = () => prisma.$transaction([prisma.paymentSettings.create({ data: { id: 1, premiumOn: true, trialDays: 30, passUsd: 5 } }), prisma.premiumPrice.create({ data: { feature: "assistant", price: 200 } })]);
const pass = (source: "trial" | "paid", from: number, to: number) =>
  prisma.premiumPass.create({ data: { supplierId: yard.id, feature: "assistant", source, startsAt: new Date(Date.now() + from * DAY), endsAt: new Date(Date.now() + to * DAY) } });
const used = (supplierId: string, costUsd: number, onPass = false) =>
  prisma.assistantUsage.create({ data: { supplierId, userId: "u", model: "m", inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0, costUsd, onPass } });
const assistant = async () => (await farida.get("/assistant")).body;
const chat = async () => (await farida.post("/conversations")).body.id as string;

it("changes nothing while premium is off", async () => {
  expect(await assistant()).toEqual({ available: true, reason: null });
  await say(farida, await chat(), "hello");
  expect(await prisma.premiumPass.count()).toBe(0);
  expect(await prisma.assistantUsage.findFirst()).toMatchObject({ onPass: false });
});

it("starts the free days with the first message, not by opening the chat", async () => {
  await premium();
  const id = await chat();
  expect(await assistant()).toMatchObject({ available: true, reason: null, premium: { state: "trial_ready", hasPass: false, endsAt: null, price: 200, limitReached: false } });
  expect(await prisma.premiumPass.count()).toBe(0);
  expect((await say(farida, id, "hello")).messages).toHaveLength(2);
  expect(await assistant()).toMatchObject({ available: true, premium: { state: "trial", endsAt: expect.any(String) } });
});

it("doesn't start them with a message it can't answer", async () => {
  await premium();
  await prisma.assistantSettings.update({ where: { id: 1 }, data: { enabled: false } });
  expect((await farida.post(`/conversations/${await chat()}/messages`, message("hello"))).status).toBe(503);
  expect(await prisma.premiumPass.count()).toBe(0);
  // Switched off for everyone: a pass wouldn't help.
  expect(await assistant()).toEqual({ available: false, reason: "off" });
});

it("needs a pass after the free days, and keeps the old chats open", async () => {
  await premium();
  const id = await chat();
  await say(farida, id, "hello");
  await prisma.premiumPass.updateMany({ data: { startsAt: new Date(Date.now() - 31 * DAY), endsAt: new Date(Date.now() - DAY) } });
  // Apps from before passes know the reason `off`.
  expect(await assistant()).toMatchObject({ available: false, reason: "off", premium: { state: "none" } });
  const refused = await farida.post(`/conversations/${id}/messages`, message("again"));
  expect([refused.status, refused.body.details]).toMatchObject([503, { reason: "off", premium: { state: "none" } }]);
  expect((await farida.get(`/conversations/${id}`)).body.messages).toHaveLength(2);
});

it("answers on a pass though the others used up the shared month", async () => {
  await premium();
  await used(depot.id, 11);
  expect(await assistant()).toMatchObject({ available: false, reason: "monthly_limit" });
  await pass("trial", -1, 20);
  expect(await assistant()).toMatchObject({ available: false, reason: "monthly_limit" });
  await pass("paid", 20, 50); // Bought during the trial: it counts at once.
  expect(await assistant()).toMatchObject({ available: true, premium: { state: "trial", hasPass: true } });
  await say(farida, await chat(), "hello");
  expect(await prisma.assistantUsage.findFirst({ where: { supplierId: yard.id } })).toMatchObject({ onPass: true });
});

it("stops a pass at its own limit, counted from its start", async () => {
  await premium();
  await pass("paid", -1, 29);
  const before = await used(yard.id, 50, true);
  await prisma.assistantUsage.update({ where: { id: before.id }, data: { createdAt: new Date(Date.now() - 2 * DAY) } });
  await used(yard.id, 4.9, true);
  expect(await assistant()).toMatchObject({ available: true });
  await used(yard.id, 0.1, true);
  expect(await assistant()).toMatchObject({ available: false, reason: "monthly_limit", premium: { state: "pass", limitReached: true } });
});

it("doesn't count what pass holders used against the free ones", async () => {
  await premium();
  await used(depot.id, 11, true);
  expect(await assistant()).toMatchObject({ available: true, premium: { state: "trial_ready" } });
});

it("tells admins how many suppliers have a pass", async () => {
  const admin = await staff("+992900000009", [], { role: "admin" });
  await premium();
  await pass("paid", -1, 29);
  await pass("paid", 29, 59);
  expect((await admin.get("/admin/settings")).body.suppliersWithPass).toBe(1);
});

it("goes on for who has a pass when premium is switched off, whatever the others used", async () => {
  await premium();
  await pass("paid", -1, 29);
  await used(yard.id, 4, true);
  await prisma.paymentSettings.update({ where: { id: 1 }, data: { premiumOn: false } });
  await used(depot.id, 11);
  expect(await assistant()).toEqual({ available: true, reason: null });
  await say(farida, await chat(), "hello");
  expect(await prisma.assistantUsage.findFirst({ where: { supplierId: yard.id }, orderBy: { createdAt: "desc" } })).toMatchObject({ onPass: true });
  // Their pass is used up: like everyone else, they share the month.
  await used(yard.id, 2, true);
  expect(await assistant()).toMatchObject({ available: false, reason: "monthly_limit" });
  await prisma.assistantUsage.deleteMany({ where: { supplierId: depot.id } });
  expect(await assistant()).toEqual({ available: true, reason: null });
  await say(farida, await chat(), "again");
  expect(await prisma.assistantUsage.findFirst({ where: { supplierId: yard.id }, orderBy: { createdAt: "desc" } })).toMatchObject({ onPass: false });
});

it("gives a long pass its limit again every 30 days", async () => {
  await premium();
  await pass("paid", -31, 300);
  const old = await used(yard.id, 6, true);
  await prisma.assistantUsage.update({ where: { id: old.id }, data: { createdAt: new Date(Date.now() - 10 * DAY) } });
  expect(await assistant()).toMatchObject({ available: true, premium: { limitReached: false } });
  await used(yard.id, 6, true);
  expect(await assistant()).toMatchObject({ available: false, premium: { limitReached: true } });
});
