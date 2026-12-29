import SwaggerParser from "@apidevtools/swagger-parser";
import { prisma } from "@stroybazaar/db";
import { mediaStore, ObjectId } from "@stroybazaar/media-store";
import { saveFeatureFlags, signAccessToken } from "@stroybazaar/server";
import type { OpenAPI } from "openapi-types";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { seedCatalog } from "./catalog-helpers";

const app = createApp();
const http = () => request(app);
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const t = (en: string) => ({ en, ru: en, tj: en });

let supplierId: string;
let otherSupplierId: string;
let buyerId: string;
let staffToken: string;
let otherStaffToken: string;
let buyerToken: string;
let unlinkedToken: string;
let bothId: string;
let bothToken: string;

const productBody = {
  subgroupId: "cements",
  unitId: "bag",
  specs: { grade: "m400" },
  name: t("Cement M400"),
  attributes: t("50 kg"),
  price: 78,
  stock: 100,
  wholesaleTiers: [{ minQty: 100, pricePerUnit: 72 }],
};

beforeEach(async () => {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((x) => `"${x.tablename}"`).join(", ")} CASCADE`);

  await seedCatalog();
  const supplierData = { location: t("Khujand"), phones: [], languages: ["ru" as const] };
  supplierId = (await prisma.supplier.create({ data: { ...supplierData, name: "Mine", status: "verified" } })).id;
  otherSupplierId = (await prisma.supplier.create({ data: { ...supplierData, name: "Other", status: "verified" } })).id;

  const staff = await prisma.user.create({ data: { phone: "+992900000001", memberships: { create: { supplierId } } } });
  const otherStaff = await prisma.user.create({
    data: { phone: "+992900000002", memberships: { create: { supplierId: otherSupplierId } } },
  });
  const unlinked = await prisma.user.create({ data: { phone: "+992900000003" } });
  const buyer = await prisma.user.create({ data: { phone: "+992925550101" } });
  buyerId = buyer.id;
  staffToken = (await signAccessToken(staff.id)).token;
  otherStaffToken = (await signAccessToken(otherStaff.id)).token;
  unlinkedToken = (await signAccessToken(unlinked.id)).token;
  buyerToken = (await signAccessToken(buyer.id)).token;
  // Staff of both suppliers; "Mine" was joined first.
  const both = await prisma.user.create({ data: { phone: "+992900000004" } });
  await prisma.staffMembership.create({ data: { userId: both.id, supplierId, createdAt: new Date("2026-01-01") } });
  await prisma.staffMembership.create({ data: { userId: both.id, supplierId: otherSupplierId, createdAt: new Date("2026-02-01") } });
  bothId = both.id;
  bothToken = (await signAccessToken(both.id)).token;
});

const as = (id: string) => ({ "X-Supplier-Id": id });

async function createProduct(token = staffToken, body: object = productBody, actAs?: string) {
  const res = await http()
    .post("/v1/products")
    .set(bearer(token))
    .set(actAs ? as(actAs) : {})
    .send(body)
    .expect(201);
  return res.body as { id: string };
}

async function createRfq(productId: string, city: "khujand" | "kulob" = "khujand") {
  return prisma.rfq.create({
    data: {
      buyerId,
      city,
      deliveryLocation: "Site X",
      neededBy: new Date("2030-01-01"),
      items: { create: [{ productId, quantity: 200 }] },
    },
  });
}

describe("supplier-api", () => {
  it("GET /me lists the supplier's features: all means verified, chosen means picked and not suspended, deals need campaigns", async () => {
    const features = async (token: string) => (await http().get("/v1/me").set(bearer(token)).expect(200)).body.supplier.features;
    const adminId = buyerId;
    expect(await features(staffToken)).toEqual([]);
    await saveFeatureFlags(
      [
        { key: "campaigns", mode: "all", supplierIds: [] },
        { key: "deal.percent", mode: "chosen", supplierIds: [supplierId] },
      ],
      adminId,
    );
    expect(await features(staffToken)).toEqual(["campaigns", "deal.percent"]);
    // A pending supplier: not in "all", but in "chosen" when picked.
    await prisma.supplier.update({ where: { id: supplierId }, data: { status: "pending" } });
    expect(await features(staffToken)).toEqual([]);
    await saveFeatureFlags(
      [
        { key: "campaigns", mode: "chosen", supplierIds: [supplierId] },
        { key: "deal.percent", mode: "chosen", supplierIds: [supplierId] },
      ],
      adminId,
    );
    expect(await features(staffToken)).toEqual(["campaigns", "deal.percent"]);
    // A suspended supplier never has a feature.
    await prisma.supplier.update({ where: { id: supplierId }, data: { status: "suspended" } });
    expect(await features(staffToken)).toEqual([]);
    await prisma.supplier.update({ where: { id: supplierId }, data: { status: "verified" } });
    // Deals without campaigns count for nothing.
    await saveFeatureFlags([{ key: "campaigns", mode: "off", supplierIds: [] }], adminId);
    expect(await features(staffToken)).toEqual([]);
  });

  it("serves a valid OpenAPI document", async () => {
    const res = await http().get("/openapi.json").expect(200);
    await expect(SwaggerParser.validate(structuredClone(res.body) as OpenAPI.Document)).resolves.toBeTruthy();
    expect(Object.keys(res.body.paths)).toEqual(
      expect.arrayContaining(["/me", "/dashboard", "/products", "/products/{productId}", "/rfqs/{rfqId}/quotes", "/orders/{orderId}"]),
    );
  });

  it("documents 403 NO_SUPPLIER on every endpoint", async () => {
    const { body } = await http().get("/openapi.json").expect(200);
    const missing = Object.entries(body.paths as Record<string, Record<string, { responses: object }>>).flatMap(
      ([path, ops]) => Object.entries(ops).filter(([, op]) => !("403" in op.responses)).map(([m]) => `${m} ${path}`),
    );
    expect(missing).toEqual([]);
  });

  it("is for linked supplier staff only", async () => {
    await http().get("/v1/me").expect(401);
    expect((await http().get("/v1/me").set(bearer(buyerToken)).expect(403)).body.code).toBe("NO_SUPPLIER");
    expect((await http().get("/v1/products").set(bearer(unlinkedToken)).expect(403)).body.code).toBe("NO_SUPPLIER");
    expect((await http().get("/v1/units").set(bearer(buyerToken)).expect(403)).body.code).toBe("NO_SUPPLIER");

    const me = await http().get("/v1/me").set(bearer(staffToken)).expect(200);
    expect(me.body).toMatchObject({ user: { phone: "+992900000001" }, supplier: { id: supplierId, status: "verified" } });
    expect(me.body.user).not.toHaveProperty("email");
  });

  it("lists, creates and updates only the supplier's own products", async () => {
    const created = await createProduct();
    expect(created).toMatchObject({ active: true, price: 78, wholesaleTiers: [{ minQty: 100, pricePerUnit: 72 }] });
    await createProduct(otherStaffToken);

    const list = await http().get("/v1/products").set(bearer(staffToken)).expect(200);
    expect(list.body.map((p: { id: string }) => p.id)).toEqual([created.id]);

    // Another supplier's product looks like it does not exist.
    await http().get(`/v1/products/${created.id}`).set(bearer(otherStaffToken)).expect(404);
    await http().patch(`/v1/products/${created.id}`).set(bearer(otherStaffToken)).send({ stock: 0 }).expect(404);

    const hidden = await http()
      .patch(`/v1/products/${created.id}`)
      .set(bearer(staffToken))
      .send({ active: false, stock: 5 })
      .expect(200);
    // Fields left out of a PATCH, including tiers, stay as they were.
    expect(hidden.body).toMatchObject({ active: false, stock: 5, price: 78, wholesaleTiers: [{ minQty: 100 }] });

    const onlyHidden = await http().get("/v1/products?active=false").set(bearer(staffToken)).expect(200);
    expect(onlyHidden.body).toHaveLength(1);

    const badCategory = await http()
      .post("/v1/products")
      .set(bearer(staffToken))
      .send({ ...productBody, subgroupId: "nope" })
      .expect(422);
    expect(badCategory.body.code).toBe("UNKNOWN_SUBGROUP");
  });

  it("shows items the buyer typed in, and takes a quote on them", async () => {
    const rfq = await prisma.rfq.create({
      data: {
        buyerId,
        city: "khujand",
        deliveryLocation: "Site X",
        neededBy: new Date("2030-01-01"),
        items: { create: [{ customName: "Лист ОСБ-3", customUnit: "лист", description: "12 мм", quantity: 20 }] },
      },
    });
    const same = (value: string) => ({ en: value, ru: value, tj: value });
    const seen = await http().get(`/v1/rfqs/${rfq.id}`).set(bearer(staffToken)).expect(200);
    expect(seen.body.items).toEqual([
      { productId: "", custom: true, productName: same("Лист ОСБ-3"), unit: same("лист"), description: "12 мм", quantity: 20 },
    ]);
    await http().post(`/v1/rfqs/${rfq.id}/quotes`).set(bearer(staffToken)).send({ total: 900, deliveryDays: 2, note: t("Mine") }).expect(201);
  });

  it("quotes on requests without seeing other suppliers' quotes", async () => {
    const product = await createProduct();
    const rfq = await createRfq(product.id);

    const open = await http().get("/v1/rfqs?filter=open").set(bearer(staffToken)).expect(200);
    expect(open.body).toHaveLength(1);
    expect(open.body[0]).toMatchObject({ id: rfq.id, quoteCount: 0, myQuote: null });

    await http()
      .post(`/v1/rfqs/${rfq.id}/quotes`)
      .set(bearer(otherStaffToken))
      .send({ total: 15000, deliveryDays: 1, note: t("Theirs") })
      .expect(201);

    const quoted = await http()
      .post(`/v1/rfqs/${rfq.id}/quotes`)
      .set(bearer(staffToken))
      .send({ total: 14000, deliveryDays: 2, note: t("Mine") })
      .expect(201);
    expect(quoted.body).toMatchObject({ status: "quoted", quoteCount: 2, myQuote: { total: 14000 }, awardedToMe: false });

    const again = await http()
      .post(`/v1/rfqs/${rfq.id}/quotes`)
      .set(bearer(staffToken))
      .send({ total: 13000, deliveryDays: 2, note: t("Again") })
      .expect(409);
    expect(again.body.code).toBe("QUOTE_ALREADY_SUBMITTED");

    expect((await http().get("/v1/rfqs?filter=open").set(bearer(staffToken)).expect(200)).body).toHaveLength(0);
    expect((await http().get("/v1/rfqs?filter=quoted").set(bearer(staffToken)).expect(200)).body).toHaveLength(1);

    // The buyer picks this supplier's quote.
    await prisma.rfq.update({ where: { id: rfq.id }, data: { status: "awarded", awardedQuoteId: quoted.body.myQuote.id } });
    const won = await http().get("/v1/rfqs?filter=won").set(bearer(staffToken)).expect(200);
    expect(won.body).toMatchObject([{ id: rfq.id, awardedToMe: true }]);
    expect((await http().get("/v1/rfqs?filter=lost").set(bearer(otherStaffToken)).expect(200)).body).toHaveLength(1);

    const dashboard = await http().get("/v1/dashboard").set(bearer(staffToken)).expect(200);
    expect(dashboard.body.rfqs).toEqual({ awaitingQuote: 0, quoted: 0, won: 1 });
  });

  it("hides decided requests from suppliers who did not quote, and blocks unverified quoting", async () => {
    const product = await createProduct();
    const rfq = await createRfq(product.id);
    await prisma.supplier.update({ where: { id: otherSupplierId }, data: { status: "pending" } });

    const blocked = await http()
      .post(`/v1/rfqs/${rfq.id}/quotes`)
      .set(bearer(otherStaffToken))
      .send({ total: 1, deliveryDays: 1, note: t("x") })
      .expect(403);
    expect(blocked.body.code).toBe("SUPPLIER_NOT_VERIFIED");

    await prisma.rfq.update({ where: { id: rfq.id }, data: { status: "awarded" } });
    await http().get(`/v1/rfqs/${rfq.id}`).set(bearer(otherStaffToken)).expect(404);
  });

  it("moves its own orders forward one step at a time and reports them on the dashboard", async () => {
    const product = await createProduct();
    const order = await prisma.order.create({
      data: {
        buyerId,
        city: "khujand",
        supplierId,
        total: 780,
        paymentMethod: "cod",
        deliveryAddress: "12 Lenin Street",
        lines: { create: [{ productId: product.id, quantity: 10, unitPrice: 78, regularUnitPrice: 78 }] },
      },
    });
    await prisma.order.create({
      data: { buyerId, supplierId, total: 500, paymentMethod: "cod", city: "khujand", deliveryAddress: "X", status: "confirmed_receipt", receiptConfirmedAt: new Date() },
    });

    await http().get(`/v1/orders/${order.id}`).set(bearer(otherStaffToken)).expect(404);

    const skip = await http()
      .patch(`/v1/orders/${order.id}`)
      .set(bearer(staffToken))
      .send({ status: "delivered" })
      .expect(409);
    expect(skip.body).toMatchObject({ code: "INVALID_STATUS_TRANSITION", details: { allowed: "confirmed" } });

    const accepted = await http()
      .patch(`/v1/orders/${order.id}`)
      .set(bearer(staffToken))
      .send({ status: "confirmed" })
      .expect(200);
    expect(accepted.body).toMatchObject({ status: "confirmed", nextStatus: "out_for_delivery", total: 780 });

    // Only the buyer can confirm receipt.
    await http().patch(`/v1/orders/${order.id}`).set(bearer(staffToken)).send({ status: "confirmed_receipt" }).expect(422);

    const dashboard = await http().get("/v1/dashboard").set(bearer(staffToken)).expect(200);
    expect(dashboard.body).toEqual({
      products: { active: 1, hidden: 0, outOfStock: 0 },
      rfqs: { awaitingQuote: 0, quoted: 0, won: 0 },
      orders: { toHandle: 1, awaitingReceipt: 0, completed: 1 },
      revenue: { last30Days: 500, allTime: 500 },
    });
  });

  describe("staff of several suppliers", () => {
    it("must say which supplier they work as", async () => {
      const res = await http().get("/v1/products").set(bearer(bothToken)).expect(409);
      expect(res.body.code).toBe("SUPPLIER_REQUIRED");
      const me = await http().get("/v1/me").set(bearer(bothToken)).expect(200);
      expect(me.body.supplier).toBeNull();
      expect(me.body.suppliers).toEqual([
        { id: supplierId, name: "Mine", status: "verified" },
        { id: otherSupplierId, name: "Other", status: "verified" },
      ]);
    });

    it("sees only the chosen supplier's products, RFQs and orders", async () => {
      const mine = await createProduct(staffToken);
      const theirs = await createProduct(otherStaffToken);
      await createRfq(theirs.id);
      await prisma.order.create({
        data: { buyerId, supplierId: otherSupplierId, total: 100, paymentMethod: "cod", city: "khujand", deliveryAddress: "X" },
      });

      const asMine = await http().get("/v1/products").set(bearer(bothToken)).set(as(supplierId)).expect(200);
      expect(asMine.body.map((p: { id: string }) => p.id)).toEqual([mine.id]);
      expect((await http().get("/v1/orders").set(bearer(bothToken)).set(as(supplierId)).expect(200)).body).toHaveLength(0);

      const asOther = await http().get("/v1/products").set(bearer(bothToken)).set(as(otherSupplierId)).expect(200);
      expect(asOther.body.map((p: { id: string }) => p.id)).toEqual([theirs.id]);
      expect((await http().get("/v1/orders").set(bearer(bothToken)).set(as(otherSupplierId)).expect(200)).body).toHaveLength(1);
      const rfqs = await http().get("/v1/rfqs").set(bearer(bothToken)).set(as(otherSupplierId)).expect(200);
      expect(rfqs.body).toHaveLength(1);

      const meAs = await http().get("/v1/me").set(bearer(bothToken)).set(as(otherSupplierId)).expect(200);
      expect(meAs.body.supplier).toMatchObject({ id: otherSupplierId, name: "Other" });
      const created = await createProduct(bothToken, productBody, otherSupplierId);
      expect((await prisma.product.findUniqueOrThrow({ where: { id: created.id } })).supplierId).toBe(otherSupplierId);
    });

    it("can't work as a supplier they aren't staff of", async () => {
      for (const id of [otherSupplierId, "nope"]) {
        const res = await http().get("/v1/products").set(bearer(staffToken)).set(as(id)).expect(403);
        expect(res.body.code).toBe("NOT_STAFF_OF_SUPPLIER");
      }
      const me = await http().get("/v1/me").set(bearer(staffToken)).set(as(otherSupplierId)).expect(403);
      expect(me.body.code).toBe("NOT_STAFF_OF_SUPPLIER");
    });

    it("loses a supplier as soon as the membership is removed", async () => {
      await http().get("/v1/products").set(bearer(bothToken)).set(as(otherSupplierId)).expect(200);
      await prisma.staffMembership.deleteMany({ where: { userId: bothId, supplierId: otherSupplierId } });
      const res = await http().get("/v1/products").set(bearer(bothToken)).set(as(otherSupplierId)).expect(403);
      expect(res.body.code).toBe("NOT_STAFF_OF_SUPPLIER");
      // With one supplier left, no header is needed.
      await http().get("/v1/products").set(bearer(bothToken)).expect(200);
    });

    it("lists the single supplier for one-supplier staff without a header", async () => {
      const me = await http().get("/v1/me").set(bearer(staffToken)).expect(200);
      expect(me.body.supplier).toMatchObject({ id: supplierId });
      expect(me.body.suppliers).toEqual([{ id: supplierId, name: "Mine", status: "verified" }]);
    });
  });

  describe("cities", () => {
    const quote = (rfqId: string) =>
      http().post(`/v1/rfqs/${rfqId}/quotes`).set(bearer(staffToken)).send({ total: 15000, deliveryDays: 1, note: t("Mine") });

    it("saves the supplier's cities", async () => {
      const res = await http()
        .put("/v1/me/cities")
        .set(bearer(staffToken))
        .send({ cities: ["dushanbe", "kulob"] })
        .expect(200);
      expect(res.body.cities).toEqual(["dushanbe", "kulob"]);
      const me = await http().get("/v1/me").set(bearer(staffToken)).expect(200);
      expect(me.body.supplier.cities).toEqual(["dushanbe", "kulob"]);
    });

    it("needs at least one city", async () => {
      await http().put("/v1/me/cities").set(bearer(staffToken)).send({ cities: [] }).expect(422);
      await http().put("/v1/me/cities").set(bearer(staffToken)).send({ cities: ["kulob", "kulob"] }).expect(422);
      const supplier = await prisma.supplier.findUniqueOrThrow({ where: { id: supplierId } });
      expect(supplier.cities).toEqual(["khujand"]);
    });

    it("sets cities only for the chosen supplier", async () => {
      await http()
        .put("/v1/me/cities")
        .set(bearer(bothToken))
        .set(as(otherSupplierId))
        .send({ cities: ["khorog"] })
        .expect(200);
      expect((await prisma.supplier.findUniqueOrThrow({ where: { id: otherSupplierId } })).cities).toEqual(["khorog"]);
      expect((await prisma.supplier.findUniqueOrThrow({ where: { id: supplierId } })).cities).toEqual(["khujand"]);
    });

    it("shows only open requests from its cities", async () => {
      const product = await createProduct();
      const far = await createRfq(product.id, "kulob");
      const near = await createRfq(product.id, "khujand");

      const all = await http().get("/v1/rfqs").set(bearer(staffToken)).expect(200);
      expect(all.body.map((r: { id: string }) => r.id)).toEqual([near.id]);
      expect(all.body[0].city).toBe("khujand");
      const open = await http().get("/v1/rfqs?filter=open").set(bearer(staffToken)).expect(200);
      expect(open.body.map((r: { id: string }) => r.id)).toEqual([near.id]);
      await http().get(`/v1/rfqs/${far.id}`).set(bearer(staffToken)).expect(404);
      await quote(far.id).expect(404);
    });

    it("keeps a request it quoted on after leaving the city", async () => {
      const product = await createProduct();
      const rfq = await createRfq(product.id, "khujand");
      await quote(rfq.id).expect(201);
      await http().put("/v1/me/cities").set(bearer(staffToken)).send({ cities: ["dushanbe"] }).expect(200);

      const all = await http().get("/v1/rfqs").set(bearer(staffToken)).expect(200);
      expect(all.body.map((r: { id: string }) => r.id)).toEqual([rfq.id]);
      const quoted = await http().get("/v1/rfqs?filter=quoted").set(bearer(staffToken)).expect(200);
      expect(quoted.body.map((r: { id: string }) => r.id)).toEqual([rfq.id]);
      await http().get(`/v1/rfqs/${rfq.id}`).set(bearer(staffToken)).expect(200);
    });

    it("counts only requests from its cities on the dashboard", async () => {
      const product = await createProduct();
      await createRfq(product.id, "khujand");
      await createRfq(product.id, "kulob");
      const res = await http().get("/v1/dashboard").set(bearer(staffToken)).expect(200);
      expect(res.body.rfqs.awaitingQuote).toBe(1);
    });
  });

  describe("product images", () => {
    beforeEach(async () => (await mediaStore()).db.dropDatabase());
    afterAll(async () => (await mediaStore()).close());

    async function media(kind: "library" | "upload", owner: string | null) {
      const _id = new ObjectId();
      const now = new Date();
      await (await mediaStore()).media.insertOne({
        _id,
        kind,
        supplierId: owner,
        categoryId: null,
        uploadedById: buyerId,
        mimeType: "image/png",
        byteSize: 10,
        caption: t("Cement bag"),
        description: null,
        textStatus: "approved",
        moderatedById: null,
        moderatedAt: null,
        createdAt: now,
        updatedAt: now,
      });
      return { id: _id.toHexString() };
    }

    it("uses a library image or the supplier's own upload", async () => {
      const library = await media("library", null);
      const mine = await media("upload", supplierId);
      const theirs = await media("upload", otherSupplierId);

      const created = await createProduct(staffToken, { ...productBody, mediaId: library.id });
      const read = await http().get(`/v1/products/${created.id}`).set(bearer(staffToken)).expect(200);
      expect(read.body).toMatchObject({
        image: null,
        media: { id: library.id, kind: "library", url: `http://localhost:4003/files/${library.id}` },
      });

      const changed = await http()
        .patch(`/v1/products/${created.id}`)
        .set(bearer(staffToken))
        .send({ mediaId: mine.id })
        .expect(200);
      expect(changed.body.media.id).toBe(mine.id);

      const refused = await http()
        .patch(`/v1/products/${created.id}`)
        .set(bearer(staffToken))
        .send({ mediaId: theirs.id })
        .expect(422);
      expect(refused.body.code).toBe("UNKNOWN_MEDIA");

      const cleared = await http().patch(`/v1/products/${created.id}`).set(bearer(staffToken)).send({ mediaId: null }).expect(200);
      expect(cleared.body.media).toBeNull();
    });
  });
});
