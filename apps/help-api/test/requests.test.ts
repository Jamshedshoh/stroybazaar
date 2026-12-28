import { prisma } from "@stroybazaar/db";
import { beforeEach, describe, expect, it } from "vitest";
import { http, order, person, resetDatabase, staff, supplier } from "./helpers";

beforeEach(resetDatabase);

const ask = (overrides: Record<string, unknown> = {}) => ({ topic: "order", text: "Where is my order?", source: "website", ...overrides });

describe("a buyer's requests", () => {
  it("a buyer opens a request, reads it and writes again", async () => {
    const ali = await person("+992925550101");
    const created = await http().post("/v1/requests").set(ali.auth).send(ask({ text: "  Where is my order?  " })).expect(201);
    expect(created.body).toMatchObject({ number: 1, status: "new", topic: "order", source: "website", unread: false, order: null });

    const list = await http().get("/v1/requests").set(ali.auth).expect(200);
    expect(list.body.map((r: { id: string }) => r.id)).toEqual([created.body.id]);

    await http().post(`/v1/requests/${created.body.id}/messages`).set(ali.auth).send({ text: "It was due yesterday" }).expect(201);
    const thread = await http().get(`/v1/requests/${created.body.id}`).set(ali.auth).expect(200);
    expect(thread.body.status).toBe("new");
    expect(thread.body.messages.map((m: { author: string; text: string }) => [m.author, m.text])).toEqual([
      ["person", "Where is my order?"],
      ["person", "It was due yesterday"],
    ]);
  });

  it("needs a sign-in", async () => {
    const calls = [
      http().post("/v1/requests").send(ask()),
      http().get("/v1/requests"),
      http().get("/v1/requests/x"),
      http().post("/v1/requests/x/messages").send({ text: "Hi" }),
      http().post("/v1/supplier/requests").send(ask()),
      http().get("/v1/supplier/requests"),
      http().get("/v1/supplier/requests/x"),
      http().post("/v1/supplier/requests/x/messages").send({ text: "Hi" }),
    ];
    for (const call of calls) await call.expect(401);
  });

  it("another buyer's request answers 404", async () => {
    const ali = await person("+992925550101");
    const vali = await person("+992925550102");
    const { body } = await http().post("/v1/requests").set(ali.auth).send(ask()).expect(201);
    await http().get(`/v1/requests/${body.id}`).set(vali.auth).expect(404);
    await http().post(`/v1/requests/${body.id}/messages`).set(vali.auth).send({ text: "Mine now" }).expect(404);
    expect((await http().get("/v1/requests").set(vali.auth).expect(200)).body).toEqual([]);
  });

  it("an order must be the person's own", async () => {
    const ali = await person("+992925550101");
    const vali = await person("+992925550102");
    const shop = await supplier("Shop");
    const other = await supplier("Other");
    const valis = await order(vali.user.id, shop.id);
    const alis = await order(ali.user.id, shop.id);

    const refused = await http().post("/v1/requests").set(ali.auth).send(ask({ orderId: valis.id })).expect(422);
    expect(refused.body.code).toBe("ORDER_NOT_YOURS");
    const ok = await http().post("/v1/requests").set(ali.auth).send(ask({ orderId: alis.id })).expect(201);
    expect(ok.body.order).toMatchObject({ id: alis.id, total: 150 });

    const seller = await staff("+992925550103", [other]);
    const notTheirs = await http().post("/v1/supplier/requests").set(seller.auth).send(ask({ orderId: alis.id })).expect(422);
    expect(notTheirs.body.code).toBe("ORDER_NOT_YOURS");
    const theirs = await order(ali.user.id, other.id);
    await http().post("/v1/supplier/requests").set(seller.auth).send(ask({ orderId: theirs.id })).expect(201);
  });

  it("the 11th new request in a day is refused", async () => {
    const ali = await person("+992925550101");
    for (let i = 0; i < 10; i++) await http().post("/v1/requests").set(ali.auth).send(ask()).expect(201);
    const refused = await http().post("/v1/requests").set(ali.auth).send(ask()).expect(429);
    expect(refused.body.code).toBe("TOO_MANY_REQUESTS");

    await prisma.helpRequest.updateMany({ data: { createdAt: new Date(Date.now() - 25 * 3600_000) } });
    await http().post("/v1/requests").set(ali.auth).send(ask()).expect(201);
  });

  it("a reply makes it unread until opened", async () => {
    const ali = await person("+992925550101");
    const { body } = await http().post("/v1/requests").set(ali.auth).send(ask()).expect(201);
    const at = new Date();
    await prisma.helpRequestMessage.create({ data: { requestId: body.id, author: "admin", text: "On its way", createdAt: at } });
    await prisma.helpRequest.update({ where: { id: body.id }, data: { lastMessageAt: at, status: "waiting" } });

    expect((await http().get("/v1/requests").set(ali.auth)).body[0]).toMatchObject({ unread: true, status: "waiting" });
    const thread = await http().get(`/v1/requests/${body.id}`).set(ali.auth).expect(200);
    expect(thread.body.messages.at(-1)).toMatchObject({ author: "admin", text: "On its way" });
    expect(thread.body.messages.at(-1)).not.toHaveProperty("authorName");
    expect((await http().get("/v1/requests").set(ali.auth)).body[0].unread).toBe(false);
  });

  it("a waiting or closed request reopens when the person writes", async () => {
    const ali = await person("+992925550101");
    const { body } = await http().post("/v1/requests").set(ali.auth).send(ask()).expect(201);
    for (const status of ["waiting", "closed"] as const) {
      await prisma.helpRequest.update({ where: { id: body.id }, data: { status } });
      await http().post(`/v1/requests/${body.id}/messages`).set(ali.auth).send({ text: "Still there?" }).expect(201);
      expect((await prisma.helpRequest.findUniqueOrThrow({ where: { id: body.id } })).status).toBe("open");
    }
  });

  it("text is 1 to 4000 characters", async () => {
    const ali = await person("+992925550101");
    await http().post("/v1/requests").set(ali.auth).send(ask({ text: "   " })).expect(422);
    await http().post("/v1/requests").set(ali.auth).send(ask({ text: "x".repeat(4001) })).expect(422);
    const { body } = await http().post("/v1/requests").set(ali.auth).send(ask({ text: "x".repeat(4000) })).expect(201);
    await http().post(`/v1/requests/${body.id}/messages`).set(ali.auth).send({ text: "" }).expect(422);
  });
});

describe("a supplier's requests", () => {
  it("supplier staff share their supplier's requests", async () => {
    const s1 = await supplier("S1");
    const s2 = await supplier("S2");
    const a = await staff("+992925550201", [s1]);
    const b = await staff("+992925550202", [s1]);
    const c = await staff("+992925550203", [s2]);
    const both = await staff("+992925550204", [s1, s2]);

    const { body } = await http().post("/v1/supplier/requests").set(a.auth).set("X-Supplier-Id", s1.id).send(ask({ topic: "products" })).expect(201);
    expect(body).toMatchObject({ number: 1, topic: "products", status: "new" });
    const listed = await http().get("/v1/supplier/requests").set(b.auth).expect(200);
    expect(listed.body.map((r: { id: string }) => r.id)).toEqual([body.id]);
    await http().get(`/v1/supplier/requests/${body.id}`).set(b.auth).expect(200);
    await http().post(`/v1/supplier/requests/${body.id}/messages`).set(b.auth).send({ text: "Me too" }).expect(201);
    await http().get(`/v1/supplier/requests/${body.id}`).set(c.auth).expect(404);
    expect((await http().get("/v1/requests").set(a.auth).expect(200)).body).toEqual([]);
    await http().get(`/v1/requests/${body.id}`).set(a.auth).expect(404);

    const unchosen = await http().get("/v1/supplier/requests").set(both.auth).expect(409);
    expect(unchosen.body.code).toBe("SUPPLIER_REQUIRED");
    await http().get("/v1/supplier/requests").set(both.auth).set("X-Supplier-Id", s1.id).expect(200);
  });

  it("a removed staff member loses the supplier's requests", async () => {
    const s1 = await supplier("S1");
    const s2 = await supplier("S2");
    const a = await staff("+992925550201", [s1]);
    const b = await staff("+992925550202", [s1, s2]);
    const c = await staff("+992925550203", [s1]);
    const { body } = await http().post("/v1/supplier/requests").set(a.auth).send(ask()).expect(201);
    await prisma.staffMembership.deleteMany({ where: { userId: { in: [b.user.id, c.user.id] }, supplierId: s1.id } });
    // Still staff of another supplier: refused for this one.
    const refused = await http().get(`/v1/supplier/requests/${body.id}`).set(b.auth).set("X-Supplier-Id", s1.id).expect(403);
    expect(refused.body.code).toBe("NOT_STAFF_OF_SUPPLIER");
    // No supplier left at all.
    const gone = await http().get(`/v1/supplier/requests/${body.id}`).set(c.auth).expect(403);
    expect(gone.body.code).toBe("NO_SUPPLIER");
  });
});
