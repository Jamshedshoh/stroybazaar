import { prisma } from "@stroybazaar/db";
import { signAccessToken } from "@stroybazaar/server";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";

const app = createApp();
const http = () => request(app);
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const t = (en: string) => ({ en, ru: `${en} (ru)`, tj: `${en} (tj)` });
const LINKS = {
  newsUrl: "https://t.me/sb_news",
  buyerGroupUrl: "https://t.me/+buyers",
  supplierGroupUrl: "https://t.me/+suppliers-only",
  supportUrl: "https://t.me/sb_support",
};

const supplier = (name: string) =>
  prisma.supplier.create({ data: { name, status: "verified", location: t("Khujand"), phones: [], languages: ["ru"] } });

beforeEach(async () => {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((x) => `"${x.tablename}"`).join(", ")} CASCADE`);
  for (const [audience, title] of [["buyer", "Paying"], ["supplier", "Products"]] as const) {
    await prisma.faqSection.create({
      data: { audience, title: t(title), position: 1, entries: { create: { question: t(`${title}?`), answer: t("Yes."), position: 1 } } },
    });
  }
  await prisma.helpSettings.create({ data: LINKS });
});

describe("GET /help", () => {
  it("shows supplier FAQs and the suppliers' group to staff", async () => {
    const { id: supplierId } = await supplier("Cement Yard");
    const staff = await prisma.user.create({ data: { phone: "+992900000001", memberships: { create: { supplierId } } } });

    const res = await http().get("/v1/help").set(bearer((await signAccessToken(staff.id)).token)).expect(200);
    expect(res.body.sections.map((s: { title: { en: string } }) => s.title.en)).toEqual(["Products"]);
    expect(res.body.links).toEqual({ news: LINKS.newsUrl, group: LINKS.supplierGroupUrl, support: LINKS.supportUrl });
  });

  it("is for supplier staff only", async () => {
    await http().get("/v1/help").expect(401);
    const buyer = await prisma.user.create({ data: { phone: "+992900000002" } });
    const res = await http().get("/v1/help").set(bearer((await signAccessToken(buyer.id)).token)).expect(403);
    expect(res.body.code).toBe("NO_SUPPLIER");
  });

  it("works for staff of several suppliers who haven't chosen one", async () => {
    const [a, b] = [await supplier("A"), await supplier("B")];
    const both = await prisma.user.create({
      data: { phone: "+992900000003", memberships: { create: [{ supplierId: a.id }, { supplierId: b.id }] } },
    });
    await http().get("/v1/help").set(bearer((await signAccessToken(both.id)).token)).expect(200);
  });
});
