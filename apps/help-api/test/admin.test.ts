import { prisma } from "@stroybazaar/db";
import { beforeEach, describe, expect, it } from "vitest";
import { TelegramUndelivered } from "../src/delivery";
import { fakePush, fakeTelegram, http, order, person, pushSent, resetDatabase, staff, supplier, telegramSent } from "./helpers";

beforeEach(resetDatabase);

const admin = () => person("+992900000001", { role: "admin", name: "Admin Aziz" });

async function websiteRequest(userId: string, overrides: Record<string, unknown> = {}) {
  return prisma.helpRequest.create({
    data: { audience: "buyer", topic: "order", source: "website", userId, messages: { create: { author: "person", authorId: userId, text: "Help" } }, ...overrides },
  });
}

async function telegramRequest() {
  const contact = await prisma.telegramContact.create({ data: { chatId: "5550001", name: "Ali T", username: "ali_t", language: "ru", audience: "buyer" } });
  const request = await prisma.helpRequest.create({
    data: { audience: "buyer", topic: "other", source: "telegram", telegramContactId: contact.id, messages: { create: { author: "person", text: "Привет" } } },
  });
  return { contact, request };
}

describe("admin requests", () => {
  it("only admins", async () => {
    const buyer = await person("+992925550101");
    const routes = [
      () => http().get("/v1/admin/requests"),
      () => http().get("/v1/admin/requests/x"),
      () => http().post("/v1/admin/requests/x/messages").send({ text: "Hi" }),
      () => http().patch("/v1/admin/requests/x").send({ status: "closed" }),
      () => http().get("/v1/admin/assignees"),
    ];
    for (const route of routes) {
      await route().expect(401);
      await route().set(buyer.auth).expect(403);
    }
  });

  it("lists a group with counts", async () => {
    const boss = await admin();
    const ali = await person("+992925550101", { name: "Ali" });
    const seller = await staff("+992925550202", [await supplier("S1")]);
    const now = Date.now();
    const made = [];
    for (const [i, status] of (["new", "open", "waiting", "closed"] as const).entries()) {
      made.push(await websiteRequest(ali.user.id, { status, lastMessageAt: new Date(now - i * 60_000) }));
    }
    const forSupplier = await websiteRequest(seller.user.id, { audience: "supplier", status: "new", lastMessageAt: new Date(now - 3600_000) });

    const needs = await http().get("/v1/admin/requests").set(boss.auth).expect(200);
    expect(needs.body.items.map((r: { id: string }) => r.id)).toEqual([made[0]!.id, made[1]!.id, forSupplier.id]);
    expect(needs.body).toMatchObject({ total: 3, page: 1, pageSize: 20, counts: { new: 2, open: 1, waiting: 1, closed: 1 } });
    expect(needs.body.items[0].person).toEqual({ name: "Ali", phone: "+992 ••• 0101", telegram: null });

    const waiting = await http().get("/v1/admin/requests?group=waiting").set(boss.auth).expect(200);
    expect(waiting.body.items.map((r: { id: string }) => r.id)).toEqual([made[2]!.id]);
    const all = await http().get("/v1/admin/requests?group=all&audience=supplier").set(boss.auth).expect(200);
    expect(all.body.items.map((r: { id: string }) => r.id)).toEqual([forSupplier.id]);
    expect(all.body.counts).toEqual({ new: 1, open: 0, waiting: 0, closed: 0 });
  });

  it("a reply to a website request goes into the thread and pushes to the person's app", async () => {
    const boss = await admin();
    const ali = await person("+992925550101");
    const request = await websiteRequest(ali.user.id);
    const reply = await http().post(`/v1/admin/requests/${request.id}/messages`).set(boss.auth).send({ text: "  On its way  " }).expect(201);
    expect(reply.body).toMatchObject({ author: "admin", authorName: "Admin Aziz", text: "On its way", deliveryError: null });

    expect((await prisma.helpRequest.findUniqueOrThrow({ where: { id: request.id } })).status).toBe("waiting");
    expect(pushSent).toEqual([
      { userId: ali.user.id, app: "buyer", title: "StroyBazaar", text: "Ответ на ваше обращение №1", data: { type: "help_reply", requestId: request.id } },
    ]);
    expect(telegramSent).toEqual([]);
    expect((await http().get("/v1/requests").set(ali.auth)).body[0]).toMatchObject({ unread: true, status: "waiting" });
  });

  it("a push that fails doesn't fail the reply", async () => {
    const boss = await admin();
    const ali = await person("+992925550101", { language: "en" });
    const request = await websiteRequest(ali.user.id);
    fakePush.failNext = new Error("NO_DEVICES");
    await http().post(`/v1/admin/requests/${request.id}/messages`).set(boss.auth).send({ text: "Done" }).expect(201);
    expect(await prisma.helpRequestMessage.count({ where: { requestId: request.id, author: "admin" } })).toBe(1);
  });

  it("a reply to a Telegram request goes through the bot", async () => {
    const boss = await admin();
    const { request } = await telegramRequest();
    await http().post(`/v1/admin/requests/${request.id}/messages`).set(boss.auth).send({ text: "Здравствуйте!" }).expect(201);
    expect(telegramSent).toEqual([["5550001", "Здравствуйте!"]]);
    expect(pushSent).toEqual([]);
  });

  it("a blocked bot is marked on the message", async () => {
    const boss = await admin();
    const { contact, request } = await telegramRequest();
    fakeTelegram.failNext = new TelegramUndelivered("Forbidden: bot was blocked by the user", true);
    const reply = await http().post(`/v1/admin/requests/${request.id}/messages`).set(boss.auth).send({ text: "Hello?" }).expect(201);
    expect(reply.body.deliveryError).toBe("Forbidden: bot was blocked by the user");
    expect((await prisma.telegramContact.findUniqueOrThrow({ where: { id: contact.id } })).blockedAt).not.toBeNull();

    const detail = await http().get(`/v1/admin/requests/${request.id}`).set(boss.auth).expect(200);
    expect(detail.body.telegram).toMatchObject({ name: "Ali T", username: "ali_t", blocked: true });
    expect(detail.body.messages.at(-1).deliveryError).toBe("Forbidden: bot was blocked by the user");
  });

  it("the admin chooses the status after a reply", async () => {
    const boss = await admin();
    const ali = await person("+992925550101");
    const request = await websiteRequest(ali.user.id);
    await http().post(`/v1/admin/requests/${request.id}/messages`).set(boss.auth).send({ text: "Solved", status: "closed" }).expect(201);
    expect((await prisma.helpRequest.findUniqueOrThrow({ where: { id: request.id } })).status).toBe("closed");
  });

  it("PATCH sets the status and an admin assignee", async () => {
    const boss = await admin();
    const ali = await person("+992925550101");
    const request = await websiteRequest(ali.user.id);
    const updated = await http().patch(`/v1/admin/requests/${request.id}`).set(boss.auth).send({ status: "open", assigneeId: boss.user.id }).expect(200);
    expect(updated.body).toMatchObject({ status: "open", assignee: { id: boss.user.id, name: "Admin Aziz" } });
    const refused = await http().patch(`/v1/admin/requests/${request.id}`).set(boss.auth).send({ assigneeId: ali.user.id }).expect(422);
    expect(refused.body.code).toBe("NOT_AN_ADMIN");
    const cleared = await http().patch(`/v1/admin/requests/${request.id}`).set(boss.auth).send({ assigneeId: null }).expect(200);
    expect(cleared.body.assignee).toBeNull();
    await http().patch("/v1/admin/requests/missing").set(boss.auth).send({ status: "open" }).expect(404);

    const assignees = await http().get("/v1/admin/assignees").set(boss.auth).expect(200);
    expect(assignees.body).toEqual([{ id: boss.user.id, name: "Admin Aziz", phone: "+992900000001" }]);
  });

  it("the request page shows the person, their suppliers and the order", async () => {
    const boss = await admin();
    const shop = await supplier("Shop");
    const ali = await staff("+992925550101", [shop]);
    await prisma.user.update({ where: { id: ali.user.id }, data: { name: "Ali" } });
    const placed = await order(ali.user.id, shop.id);
    const request = await websiteRequest(ali.user.id, { orderId: placed.id });

    const detail = await http().get(`/v1/admin/requests/${request.id}`).set(boss.auth).expect(200);
    expect(detail.body).toMatchObject({
      number: 1,
      audience: "buyer",
      source: "website",
      account: { id: ali.user.id, name: "Ali", phone: "+992925550101", suppliers: [{ id: shop.id, name: "Shop" }] },
      telegram: null,
      supplier: null,
      order: { id: placed.id, status: "placed", total: 150, supplierName: "Shop" },
    });
    expect(detail.body.messages).toEqual([expect.objectContaining({ author: "person", authorName: "Ali", text: "Help", deliveryError: null })]);
    await http().get("/v1/admin/requests/missing").set(boss.auth).expect(404);
  });
});
