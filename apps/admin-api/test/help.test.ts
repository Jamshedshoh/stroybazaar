import { prisma } from "@stroybazaar/db";
import { signAccessToken } from "@stroybazaar/server";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";

const app = createApp();
const http = () => request(app);
const t = (en: string) => ({ en, ru: `${en} (ru)`, tj: `${en} (tj)` });

let admin: { Authorization: string };
let adminId: string;
let buyer: { Authorization: string };

beforeEach(async () => {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((x) => `"${x.tablename}"`).join(", ")} CASCADE`);
  const a = await prisma.user.create({ data: { phone: "+992900000009", role: "admin", phoneVerifiedAt: new Date() } });
  const b = await prisma.user.create({ data: { phone: "+992925550101", phoneVerifiedAt: new Date() } });
  admin = { Authorization: `Bearer ${(await signAccessToken(a.id)).token}` };
  buyer = { Authorization: `Bearer ${(await signAccessToken(b.id)).token}` };
  adminId = a.id;
});

const addSection = async (title: string, audience: "buyer" | "supplier" = "buyer") =>
  (await http().post("/v1/help/sections").set(admin).send({ audience, title: t(title) }).expect(201)).body;
const addEntry = async (sectionId: string, question: string) =>
  (await http().post(`/v1/help/sections/${sectionId}/entries`).set(admin).send({ question: t(question), answer: t(`${question} answer`) }).expect(201)).body;
const list = async (audience: "buyer" | "supplier" = "buyer") =>
  (await http().get(`/v1/help/sections?audience=${audience}`).set(admin).expect(200)).body.sections as {
    id: string;
    title: { en: string };
    visible: boolean;
    entries: { id: string; question: { en: string }; visible: boolean; position: number }[];
  }[];
const titles = async (audience: "buyer" | "supplier" = "buyer") => (await list(audience)).map((s) => s.title.en);

describe("editing the Help pages", () => {
  it("is for admins only", async () => {
    const calls: [string, string, object?][] = [
      ["get", "/v1/help/sections?audience=buyer"],
      ["post", "/v1/help/sections", { audience: "buyer", title: t("X") }],
      ["patch", "/v1/help/sections/x", { visible: false }],
      ["delete", "/v1/help/sections/x"],
      ["post", "/v1/help/sections/x/move", { direction: "up" }],
      ["post", "/v1/help/sections/x/entries", { question: t("Q"), answer: t("A") }],
      ["patch", "/v1/help/entries/x", { visible: false }],
      ["delete", "/v1/help/entries/x"],
      ["post", "/v1/help/entries/x/move", { direction: "up" }],
      ["get", "/v1/settings/help"],
      ["put", "/v1/settings/help", { newsUrl: null, buyerGroupUrl: null, supplierGroupUrl: null, supportUrl: null }],
    ];
    for (const [method, path, body] of calls) {
      const call = (auth?: Record<string, string>) => {
        const req = (http() as unknown as Record<string, (p: string) => request.Test>)[method]!(path);
        if (auth) req.set(auth);
        return body ? req.send(body) : req;
      };
      await call().expect(401);
      await call(buyer).expect(403);
    }
  });

  it("creates sections and entries in order, edits them and lists hidden ones", async () => {
    const paying = await addSection("Paying");
    await addSection("Delivery");
    await addSection("Products", "supplier");
    expect(paying).toMatchObject({ audience: "buyer", title: t("Paying"), visible: true, entries: [] });

    const first = await addEntry(paying.id, "How do I pay?");
    const second = await addEntry(paying.id, "Can I pay by card?");
    expect(second.position).toBeGreaterThan(first.position);

    await http().patch(`/v1/help/entries/${second.id}`).set(admin).send({ visible: false }).expect(200);
    await http().patch(`/v1/help/sections/${paying.id}`).set(admin).send({ title: t("Payment") }).expect(200);

    const sections = await list();
    expect(sections.map((s) => s.title.en)).toEqual(["Payment", "Delivery"]);
    expect(sections[0]!.entries.map((e) => [e.question.en, e.visible])).toEqual([
      ["How do I pay?", true],
      ["Can I pay by card?", false],
    ]);
    expect(await titles("supplier")).toEqual(["Products"]);
    expect(await prisma.faqEntry.findUniqueOrThrow({ where: { id: second.id } })).toMatchObject({ updatedById: adminId });

    await http().patch("/v1/help/entries/missing").set(admin).send({ visible: false }).expect(404);
    await http().post("/v1/help/sections/missing/entries").set(admin).send({ question: t("Q"), answer: t("A") }).expect(404);
  });

  it("requires all three languages", async () => {
    await http().post("/v1/help/sections").set(admin).send({ audience: "buyer", title: { en: "Pay", ru: " ", tj: "Пул" } }).expect(422);
    const section = await addSection("Paying");
    await http()
      .post(`/v1/help/sections/${section.id}/entries`)
      .set(admin)
      .send({ question: { en: "Q", ru: "В", tj: "" }, answer: t("A") })
      .expect(422);
  });

  it("moves within the audience, and at the edges changes nothing", async () => {
    const a = await addSection("A");
    const b = await addSection("B");
    const c = await addSection("C");
    await addSection("S", "supplier");
    await http().delete(`/v1/help/sections/${b.id}`).set(admin).expect(204);

    // Positions now have a gap: C moves past it to swap with A.
    const moved = await http().post(`/v1/help/sections/${c.id}/move`).set(admin).send({ direction: "up" }).expect(200);
    expect(moved.body.sections.map((s: { title: { en: string } }) => s.title.en)).toEqual(["C", "A"]);
    await http().post(`/v1/help/sections/${c.id}/move`).set(admin).send({ direction: "up" }).expect(200);
    await http().post(`/v1/help/sections/${a.id}/move`).set(admin).send({ direction: "down" }).expect(200);
    expect(await titles()).toEqual(["C", "A"]);
    expect(await titles("supplier")).toEqual(["S"]);

    const one = await addEntry(a.id, "One");
    const two = await addEntry(a.id, "Two");
    await http().post(`/v1/help/entries/${two.id}/move`).set(admin).send({ direction: "up" }).expect(200);
    await http().post(`/v1/help/entries/${two.id}/move`).set(admin).send({ direction: "up" }).expect(200);
    const entries = (await list()).find((s) => s.id === a.id)!.entries;
    expect(entries.map((e) => e.question.en)).toEqual(["Two", "One"]);
    expect(new Set(entries.map((e) => e.position)).size).toBe(2);
    expect(one.id).not.toBe(two.id);
  });

  it("deleting a section deletes its entries", async () => {
    const section = await addSection("Paying");
    const entry = await addEntry(section.id, "How do I pay?");
    await http().delete(`/v1/help/sections/${section.id}`).set(admin).expect(204);
    expect(await prisma.faqEntry.findUnique({ where: { id: entry.id } })).toBeNull();
    await http().delete(`/v1/help/entries/${entry.id}`).set(admin).expect(404);
  });

  it("saves Telegram links: trimmed, empty means none, others refused", async () => {
    const empty = await http().get("/v1/settings/help").set(admin).expect(200);
    expect(empty.body).toEqual({ newsUrl: null, buyerGroupUrl: null, supplierGroupUrl: null, supportUrl: null, updatedAt: null, updatedBy: null });

    const saved = await http()
      .put("/v1/settings/help")
      .set(admin)
      .send({ newsUrl: "  https://t.me/stroybazaar  ", buyerGroupUrl: "", supplierGroupUrl: "https://t.me/+suppliers", supportUrl: null })
      .expect(200);
    expect(saved.body).toMatchObject({
      newsUrl: "https://t.me/stroybazaar",
      buyerGroupUrl: null,
      supplierGroupUrl: "https://t.me/+suppliers",
      supportUrl: null,
      updatedBy: { id: adminId },
    });
    expect(saved.body.updatedAt).toEqual(expect.any(String));

    for (const bad of ["http://t.me/x", "https://example.com"]) {
      await http().put("/v1/settings/help").set(admin).send({ newsUrl: bad, buyerGroupUrl: null, supplierGroupUrl: null, supportUrl: null }).expect(422);
    }
    expect((await http().get("/v1/settings/help").set(admin).expect(200)).body.newsUrl).toBe("https://t.me/stroybazaar");
  });
});
