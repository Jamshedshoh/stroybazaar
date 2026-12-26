import { prisma } from "@stroybazaar/db";
import { addDays, dateOf, lockSupplierCampaigns, saveFeatureFlags, savePromotionSettings, signAccessToken, tajikToday } from "@stroybazaar/server";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { seedCatalog } from "./catalog-helpers";

const app = createApp();
const http = () => request(app);
const t = (en: string) => ({ en, ru: en, tj: en });

let staff: { Authorization: string };
let mineId: string;
let adminId: string;
let cement: { id: string };
let blocks: { id: string };
let othersProduct: { id: string };
let today: string;

const create = (body: object) => http().post("/v1/campaigns").set(staff).send({ title: t("Winter sale"), ...body });
const list = async () => (await http().get("/v1/campaigns").set(staff).expect(200)).body;

beforeEach(async () => {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((x) => `"${x.tablename}"`).join(", ")} CASCADE`);
  await seedCatalog();
  today = tajikToday();

  const supplierData = { location: t("Khujand"), phones: [], languages: ["ru" as const] };
  const mine = await prisma.supplier.create({ data: { ...supplierData, name: "Mine", status: "verified" } });
  const other = await prisma.supplier.create({ data: { ...supplierData, name: "Other", status: "verified" } });
  mineId = mine.id;
  const user = await prisma.user.create({ data: { phone: "+992900000001", memberships: { create: { supplierId: mine.id } } } });
  staff = { Authorization: `Bearer ${(await signAccessToken(user.id)).token}` };
  adminId = (await prisma.user.create({ data: { phone: "+992900000009", role: "admin" } })).id;

  const product = (supplierId: string, name: string, price: number, tiers: { minQty: number; pricePerUnit: number }[] = []) =>
    prisma.product.create({
      data: {
        supplierId,
        name: t(name),
        attributes: t(""),
        price,
        stock: 1000,
        subgroupId: "cements",
        unitId: "bag",
        specs: { grade: "m400" },
        wholesaleTiers: { create: tiers },
      },
    });
  cement = await product(mine.id, "Cement M400", 78, [{ minQty: 100, pricePerUnit: 72 }]);
  blocks = await product(mine.id, "Gas block", 11);
  othersProduct = await product(other.id, "Their cement", 80);

  await saveFeatureFlags(
    [
      { key: "campaigns", mode: "all", supplierIds: [] },
      { key: "deal.percent", mode: "all", supplierIds: [] },
      { key: "deal.fixedPrice", mode: "all", supplierIds: [] },
    ],
    adminId,
  );
});

describe("campaigns", () => {
  it("a supplier with the features creates a percent campaign that waits for approval", async () => {
    const res = await create({ kind: "percent", percent: 15, startsOn: today, endsOn: addDays(today, 13), products: [{ productId: cement.id }] }).expect(201);
    expect(res.body).toMatchObject({
      kind: "percent",
      percent: 15,
      startsOn: today,
      endsOn: addDays(today, 13),
      state: "pending",
      reviewNote: null,
      products: [{ productId: cement.id, price: 78, salePrice: null }],
    });
    expect((await list()).map((c: { id: string }) => c.id)).toEqual([res.body.id]);
    expect((await http().get(`/v1/campaigns/${res.body.id}`).set(staff).expect(200)).body).toEqual(res.body);
  });

  it("refuses a campaign without the feature, outside the limits, with others' products or overlapping products", async () => {
    await saveFeatureFlags([{ key: "deal.fixedPrice", mode: "off", supplierIds: [] }], adminId);
    const off = await create({ kind: "fixedPrice", startsOn: today, endsOn: today, products: [{ productId: cement.id, salePrice: 69 }] }).expect(403);
    expect(off.body.code).toBe("FEATURE_OFF");
    await saveFeatureFlags([{ key: "deal.fixedPrice", mode: "all", supplierIds: [] }], adminId);

    const cases: [object, string][] = [
      [{ kind: "percent", percent: 51, products: [{ productId: cement.id }] }, "BAD_PERCENT"],
      [{ kind: "fixedPrice", products: [{ productId: cement.id, salePrice: 78 }] }, "BAD_SALE_PRICE"],
      [{ kind: "fixedPrice", products: [{ productId: cement.id, salePrice: 38 }] }, "BAD_SALE_PRICE"], // −51%
      [{ kind: "fixedPrice", products: [{ productId: cement.id }] }, "BAD_SALE_PRICE"], // no sale price
      [{ kind: "percent", percent: 10, startsOn: addDays(today, -1), products: [{ productId: cement.id }] }, "BAD_DATES"],
      [{ kind: "percent", percent: 10, endsOn: addDays(today, -1), products: [{ productId: cement.id }] }, "BAD_DATES"],
      [{ kind: "percent", percent: 10, endsOn: addDays(today, 90), products: [{ productId: cement.id }] }, "TOO_LONG"],
      [{ kind: "percent", percent: 10, products: [{ productId: othersProduct.id }] }, "UNKNOWN_PRODUCT"],
    ];
    for (const [body, code] of cases) {
      expect((await create({ startsOn: today, endsOn: today, ...body }).expect(422)).body.code, code).toBe(code);
    }

    await create({ kind: "percent", percent: 10, startsOn: today, endsOn: addDays(today, 6), products: [{ productId: cement.id }] }).expect(201);
    const overlap = await create({
      kind: "fixedPrice",
      startsOn: addDays(today, 6),
      endsOn: addDays(today, 8),
      products: [{ productId: cement.id, salePrice: 70 }, { productId: blocks.id, salePrice: 10 }],
    }).expect(409);
    expect(overlap.body).toMatchObject({ code: "PRODUCT_IN_CAMPAIGN", details: { productIds: [cement.id] } });
    await create({ kind: "fixedPrice", startsOn: addDays(today, 7), endsOn: addDays(today, 8), products: [{ productId: cement.id, salePrice: 70 }] }).expect(201);
  });

  /**
   * Another write holds the supplier's campaign lock and adds a campaign with the product, not yet
   * committed; a request sent meanwhile must wait for it and then see that campaign. The holder
   * commits once the request is queued on the lock in Postgres, or once it has already answered:
   * without the lock (or without checking under it) it answers first, and wins.
   */
  const whileAnotherWriteHoldsTheLock = async (status: "pending" | "approved", send: () => Promise<request.Response>) => {
    let sent: Promise<request.Response> | undefined;
    let answered = false;
    await prisma.$transaction(
      async (tx) => {
        await lockSupplierCampaigns(tx, mineId);
        await tx.campaign.create({
          data: { supplierId: mineId, title: t("Held"), kind: "percent", percent: 10, startsOn: dateOf(today), endsOn: dateOf(today), status, products: { create: [{ productId: blocks.id }] } },
        });
        sent = send();
        void sent.finally(() => (answered = true));
        for (let waited = 0; !answered && waited < 8000; waited += 25) {
          const [row] = await prisma.$queryRaw<{ waiting: number }[]>`
            SELECT count(*)::int AS waiting FROM pg_locks WHERE locktype = 'advisory' AND NOT granted`;
          if (row && row.waiting > 0) break;
          await new Promise((resolve) => setTimeout(resolve, 25));
        }
      },
      { timeout: 15_000 },
    );
    return sent!;
  };

  it("a campaign sent while another write holds the lock waits for it, then refuses the overlap", async () => {
    const response = await whileAnotherWriteHoldsTheLock("approved", () =>
      create({ kind: "percent", percent: 10, startsOn: today, endsOn: today, products: [{ productId: blocks.id }] }).then((r) => r),
    );
    expect([response.status, response.body.code]).toEqual([409, "PRODUCT_IN_CAMPAIGN"]);
  });

  it("a price change sent while a campaign is being created waits for it, then refuses", async () => {
    const response = await whileAnotherWriteHoldsTheLock("pending", () =>
      http().patch(`/v1/products/${blocks.id}`).set(staff).send({ price: 12 }).then((r) => r),
    );
    expect([response.status, response.body.code]).toEqual([409, "IN_CAMPAIGN"]);
  });

  it("with campaigns switched off, /me still reports the supplier's open campaigns so they can end them", async () => {
    await savePromotionSettings({ maxDiscountPercent: 50, campaignsNeedApproval: false }, adminId);
    const me = async () => (await http().get("/v1/me").set(staff).expect(200)).body.supplier;
    expect((await me()).hasOpenCampaigns).toBe(false);
    const running = (await create({ kind: "percent", percent: 10, startsOn: today, endsOn: addDays(today, 3), products: [{ productId: blocks.id }] }).expect(201)).body;
    expect((await me()).hasOpenCampaigns).toBe(true);

    await saveFeatureFlags([{ key: "campaigns", mode: "off", supplierIds: [] }], adminId);
    expect(await me()).toMatchObject({ features: [], hasOpenCampaigns: true });
    expect((await http().get(`/v1/campaigns/${running.id}`).set(staff).expect(200)).body.state).toBe("paused");
    await http().patch(`/v1/products/${blocks.id}`).set(staff).send({ price: 12 }).expect(409);
    await http().post(`/v1/campaigns/${running.id}/end`).set(staff).expect(200);
    expect((await me()).hasOpenCampaigns).toBe(false);
    await http().patch(`/v1/products/${blocks.id}`).set(staff).send({ price: 12 }).expect(200);
  });

  it("cancels before the start and ends early while running; turning the kind off pauses it", async () => {
    await savePromotionSettings({ maxDiscountPercent: 50, campaignsNeedApproval: false }, adminId);
    const later = (await create({ kind: "percent", percent: 10, startsOn: addDays(today, 3), endsOn: addDays(today, 5), products: [{ productId: blocks.id }] }).expect(201)).body;
    expect(later.state).toBe("scheduled");
    expect((await http().post(`/v1/campaigns/${later.id}/cancel`).set(staff).expect(200)).body.state).toBe("cancelled");

    const now = (await create({ kind: "percent", percent: 10, startsOn: today, endsOn: addDays(today, 5), products: [{ productId: blocks.id }] }).expect(201)).body;
    expect(now.state).toBe("running");
    expect((await http().post(`/v1/campaigns/${now.id}/cancel`).set(staff).expect(409)).body.code).toBe("WRONG_STATE");
    expect((await http().post(`/v1/campaigns/${now.id}/end`).set(staff).expect(200)).body.state).toBe("ended");
    expect((await http().post(`/v1/campaigns/${now.id}/end`).set(staff).expect(409)).body.code).toBe("WRONG_STATE");

    const again = (await create({ kind: "percent", percent: 10, startsOn: today, endsOn: today, products: [{ productId: cement.id }] }).expect(201)).body;
    await saveFeatureFlags([{ key: "deal.percent", mode: "off", supplierIds: [] }], adminId);
    expect((await http().get(`/v1/campaigns/${again.id}`).set(staff).expect(200)).body.state).toBe("paused");
  });

  it("a product in a pending, scheduled or running campaign keeps its price and tiers; other edits save", async () => {
    const campaign = (await create({ kind: "percent", percent: 10, startsOn: addDays(today, 2), endsOn: addDays(today, 4), products: [{ productId: cement.id }] }).expect(201)).body;
    const patch = (body: object) => http().patch(`/v1/products/${cement.id}`).set(staff).send(body);
    expect((await patch({ price: 80 }).expect(409)).body).toMatchObject({ code: "IN_CAMPAIGN", details: { campaignIds: [campaign.id] } });
    expect((await patch({ wholesaleTiers: [{ minQty: 100, pricePerUnit: 70 }] }).expect(409)).body.code).toBe("IN_CAMPAIGN");
    expect((await patch({ wholesaleTiers: [] }).expect(409)).body.code).toBe("IN_CAMPAIGN");
    // A full-form save with the same price and tiers goes through.
    await patch({ price: 78, wholesaleTiers: [{ minQty: 100, pricePerUnit: 72 }], name: t("Cement M400 fresh"), stock: 900 }).expect(200);
    await http().post(`/v1/campaigns/${campaign.id}/cancel`).set(staff).expect(200);
    await patch({ price: 80 }).expect(200);
  });

  it("hides other suppliers' campaigns", async () => {
    const mine = (await create({ kind: "percent", percent: 10, startsOn: today, endsOn: today, products: [{ productId: cement.id }] }).expect(201)).body;
    const other = await prisma.user.create({ data: { phone: "+992900000002", memberships: { create: { supplierId: (await prisma.product.findUniqueOrThrow({ where: { id: othersProduct.id } })).supplierId } } } });
    const theirs = { Authorization: `Bearer ${(await signAccessToken(other.id)).token}` };
    await http().get(`/v1/campaigns/${mine.id}`).set(theirs).expect(404);
    await http().post(`/v1/campaigns/${mine.id}/cancel`).set(theirs).expect(404);
    expect((await http().get("/v1/campaigns").set(theirs).expect(200)).body).toEqual([]);
  });
});
