import SwaggerParser from "@apidevtools/swagger-parser";
import { prisma } from "@stroybazaar/db";
import { signAccessToken } from "@stroybazaar/server";
import type { OpenAPI } from "openapi-types";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";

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

const productBody = {
  categoryId: "cement",
  name: t("Cement M400"),
  unit: t("bag"),
  attributes: t("50 kg"),
  price: 78,
  stock: 100,
  wholesaleTiers: [{ minQty: 100, pricePerUnit: 72 }],
};

beforeEach(async () => {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((x) => `"${x.tablename}"`).join(", ")} CASCADE`);

  await prisma.category.create({ data: { id: "cement", name: t("Cement"), icon: "layers" } });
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
});

async function createProduct(token = staffToken, body: object = productBody) {
  const res = await http().post("/v1/products").set(bearer(token)).send(body).expect(201);
  return res.body as { id: string };
}

async function createRfq(productId: string) {
  return prisma.rfq.create({
    data: {
      buyerId,
      deliveryLocation: "Site X",
      neededBy: new Date("2030-01-01"),
      items: { create: [{ productId, quantity: 200 }] },
    },
  });
}

describe("supplier-api", () => {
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
    expect((await http().get("/v1/categories").set(bearer(buyerToken)).expect(403)).body.code).toBe("NO_SUPPLIER");

    const me = await http().get("/v1/me").set(bearer(staffToken)).expect(200);
    expect(me.body).toMatchObject({ user: { phone: "+992900000001" }, supplier: { id: supplierId, status: "verified" } });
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
      .send({ ...productBody, categoryId: "nope" })
      .expect(422);
    expect(badCategory.body.code).toBe("UNKNOWN_CATEGORY");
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
        supplierId,
        total: 780,
        paymentMethod: "cod",
        deliveryAddress: "12 Lenin Street",
        lines: { create: [{ productId: product.id, quantity: 10, unitPrice: 78 }] },
      },
    });
    await prisma.order.create({
      data: { buyerId, supplierId, total: 500, paymentMethod: "cod", deliveryAddress: "X", status: "confirmed_receipt", receiptConfirmedAt: new Date() },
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
});
