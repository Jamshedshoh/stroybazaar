import { prisma } from "@stroybazaar/db";
import { signAccessToken } from "@stroybazaar/server";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";

const app = createApp();
const t = (en: string) => ({ en, ru: en, tj: en });
let adminToken: string;
let buyerToken: string;
let ids: { catalog: string; typed: string; mixed: string; buyer: string; supplier: string };

const get = (query = "", token = adminToken) => request(app).get(`/v1/rfqs${query}`).set({ Authorization: `Bearer ${token}` });

beforeEach(async () => {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((x) => `"${x.tablename}"`).join(", ")} CASCADE`);

  const admin = await prisma.user.create({ data: { phone: "+992900000009", role: "admin", phoneVerifiedAt: new Date() } });
  const buyer = await prisma.user.create({ data: { phone: "+992925550101", phoneVerifiedAt: new Date() } });
  adminToken = (await signAccessToken(admin.id)).token;
  buyerToken = (await signAccessToken(buyer.id)).token;
  const supplier = await prisma.supplier.create({
    data: { name: "Cement Yard", status: "verified", location: t("Khujand"), phones: ["+992 1"], languages: ["ru"] },
  });
  const cement = await prisma.product.create({
    data: { supplierId: supplier.id, name: t("Cement"), legacyUnit: t("bag"), attributes: t(""), price: 78, stock: 10 },
  });
  const typedItem = { customName: "Лист ОСБ-3", customUnit: "лист", description: "12 мм", quantity: 20 };
  const rfq = (day: number, items: object[]) =>
    prisma.rfq.create({
      data: {
        buyerId: buyer.id,
        city: "khujand",
        deliveryLocation: "Site X",
        neededBy: new Date("2030-01-01"),
        createdAt: new Date(`2026-12-0${day}`),
        items: { create: items as [] },
      },
    });
  const catalog = await rfq(1, [{ productId: cement.id, quantity: 5 }]);
  const typed = await rfq(2, [typedItem]);
  const mixed = await rfq(3, [{ productId: cement.id, quantity: 5 }, typedItem]);
  const quote = await prisma.quote.create({
    data: { rfqId: catalog.id, supplierId: supplier.id, total: 390, deliveryDays: 2, note: t("") },
  });
  await prisma.rfq.update({ where: { id: catalog.id }, data: { status: "awarded", awardedQuoteId: quote.id } });
  ids = { catalog: catalog.id, typed: typed.id, mixed: mixed.id, buyer: buyer.id, supplier: supplier.id };
});

const idsOf = (body: { items: { id: string }[] }) => body.items.map((r) => r.id);

describe("quote requests", () => {
  it("is admin-only", async () => {
    await request(app).get("/v1/rfqs").expect(401);
    await get("", buyerToken).expect(403);
  });

  it("lists every request, newest first, with its buyer, items and quotes", async () => {
    const { body } = await get().expect(200);
    expect(idsOf(body)).toEqual([ids.mixed, ids.typed, ids.catalog]);
    expect(body.total).toBe(3);
    expect(body.items[1]).toMatchObject({
      buyerId: ids.buyer,
      buyerPhone: "+992925550101",
      buyerName: null,
      city: "khujand",
      deliveryLocation: "Site X",
      neededBy: "2030-01-01",
      status: "open",
      items: [{ productId: "", name: t("Лист ОСБ-3"), unit: t("лист"), quantity: 20, custom: true, description: "12 мм" }],
      quotes: [],
    });
    expect(body.items[2]).toMatchObject({
      status: "awarded",
      items: [{ name: t("Cement"), unit: t("bag"), custom: false }],
      quotes: [{ supplierId: ids.supplier, supplierName: "Cement Yard", total: 390, deliveryDays: 2, awarded: true }],
    });
  });

  it("narrows to requests with something not in the catalog, keeping all their items", async () => {
    const { body } = await get("?custom=true&pageSize=1").expect(200);
    expect(idsOf(body)).toEqual([ids.mixed]);
    expect(body.items[0].items).toHaveLength(2);
    expect(body.total).toBe(2);
  });

  it("filters by status", async () => {
    expect(idsOf((await get("?status=awarded").expect(200)).body)).toEqual([ids.catalog]);
  });
});
