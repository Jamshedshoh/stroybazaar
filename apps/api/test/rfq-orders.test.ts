import { prisma } from "@stroybazaar/db";
import { beforeEach, describe, expect, it } from "vitest";
import { bearer, http, nextWeek, resetDatabase, seedMarketplace } from "./helpers";

let world: Awaited<ReturnType<typeof seedMarketplace>>;

beforeEach(async () => {
  await resetDatabase();
  world = await seedMarketplace();
});

const note = { en: "Delivery included", ru: "С доставкой", tj: "Бо интиқол" };

async function postRfq(token = world.tokens.buyer) {
  const res = await http()
    .post("/v1/rfqs")
    .set(bearer(token))
    .send({
      items: [{ productId: world.cement.id, quantity: 200 }],
      city: "khujand",
      deliveryLocation: "Site X",
      neededBy: nextWeek(),
    })
    .expect(201);
  return res.body;
}

describe("RFQ flow", () => {
  it("runs from posting to award", async () => {
    const rfq = await postRfq();
    expect(rfq).toMatchObject({ status: "open", quotes: [], awardedQuoteId: null });
    expect(rfq.items[0]).toMatchObject({ productId: world.cement.id, quantity: 200, productName: { en: "Portland cement M400" } });

    // The RFQ list is the caller's own requests as a buyer; suppliers find open RFQs in supplier-api.
    const staffList = await http().get("/v1/rfqs").set(bearer(world.tokens.supplierB)).expect(200);
    expect(staffList.body).toEqual([]);

    const quoteA = await http()
      .post(`/v1/rfqs/${rfq.id}/quotes`)
      .set(bearer(world.tokens.supplierA))
      .send({ total: 14000, deliveryDays: 2, note })
      .expect(201);
    await http()
      .post(`/v1/rfqs/${rfq.id}/quotes`)
      .set(bearer(world.tokens.supplierB))
      .send({ total: 15000, deliveryDays: 1, note })
      .expect(201);

    // Suppliers only ever see their own quote.
    const asB = await http().get(`/v1/rfqs/${rfq.id}/quotes`).set(bearer(world.tokens.supplierB)).expect(200);
    expect(asB.body.map((q: { total: number }) => q.total)).toEqual([15000]);

    const asBuyer = await http().get(`/v1/rfqs/${rfq.id}`).set(bearer(world.tokens.buyer)).expect(200);
    expect(asBuyer.body.status).toBe("quoted");
    expect(asBuyer.body.quotes.map((q: { total: number }) => q.total)).toEqual([14000, 15000]);

    const awarded = await http()
      .post(`/v1/rfqs/${rfq.id}/award`)
      .set(bearer(world.tokens.buyer))
      .send({ quoteId: quoteA.body.id })
      .expect(200);
    expect(awarded.body).toMatchObject({ status: "awarded", awardedQuoteId: quoteA.body.id });

    const again = await http()
      .post(`/v1/rfqs/${rfq.id}/award`)
      .set(bearer(world.tokens.buyer))
      .send({ quoteId: quoteA.body.id })
      .expect(409);
    expect(again.body.code).toBe("RFQ_ALREADY_AWARDED");

    await http()
      .post(`/v1/rfqs/${rfq.id}/quotes`)
      .set(bearer(world.tokens.supplierB))
      .send({ total: 1, deliveryDays: 1, note })
      .expect(409);
  });

  it("allows one quote per supplier and only from verified suppliers", async () => {
    const rfq = await postRfq();
    const body = { total: 14000, deliveryDays: 2, note };
    await http().post(`/v1/rfqs/${rfq.id}/quotes`).set(bearer(world.tokens.supplierA)).send(body).expect(201);
    const dup = await http().post(`/v1/rfqs/${rfq.id}/quotes`).set(bearer(world.tokens.supplierA)).send(body).expect(409);
    expect(dup.body.code).toBe("QUOTE_ALREADY_SUBMITTED");

    const unverified = await http().post(`/v1/rfqs/${rfq.id}/quotes`).set(bearer(world.tokens.pending)).send(body).expect(403);
    expect(unverified.body.code).toBe("SUPPLIER_NOT_VERIFIED");
    const notStaff = await http().post(`/v1/rfqs/${rfq.id}/quotes`).set(bearer(world.tokens.buyer)).send(body).expect(403);
    expect(notStaff.body.code).toBe("NO_SUPPLIER");
  });

  it("keeps RFQs private between buyers", async () => {
    const rfq = await postRfq();
    await http().get(`/v1/rfqs/${rfq.id}`).set(bearer(world.tokens.otherBuyer)).expect(404);
    const list = await http().get("/v1/rfqs").set(bearer(world.tokens.otherBuyer)).expect(200);
    expect(list.body).toEqual([]);
  });

  it("validates products and dates", async () => {
    const res = await http()
      .post("/v1/rfqs")
      .set(bearer(world.tokens.buyer))
      .send({ items: [{ productId: "missing", quantity: 1 }], city: "khujand", deliveryLocation: "X", neededBy: nextWeek() })
      .expect(422);
    expect(res.body).toMatchObject({ code: "UNKNOWN_PRODUCT", details: { productIds: ["missing"] } });

    const past = await http()
      .post("/v1/rfqs")
      .set(bearer(world.tokens.buyer))
      .send({ items: [{ productId: world.cement.id, quantity: 1 }], city: "khujand", deliveryLocation: "X", neededBy: "2020-01-01" })
      .expect(422);
    expect(past.body.code).toBe("NEEDED_BY_IN_PAST");
  });

  it("simulates quotes from verified suppliers in demo mode", async () => {
    const rfq = await postRfq();
    const res = await http().post(`/v1/rfqs/${rfq.id}/quotes/simulate`).set(bearer(world.tokens.buyer)).expect(200);
    expect(res.body.status).toBe("quoted");
    expect(res.body.quotes).toHaveLength(2);
  });
});

describe("orders", () => {
  async function placeOrder(quantity = 150) {
    const res = await http()
      .post("/v1/orders")
      .set(bearer(world.tokens.buyer))
      .send({
        lines: [{ productId: world.cement.id, quantity, unitPrice: 1 }],
        paymentMethod: "cod",
        city: "khujand",
        deliveryAddress: "12 Lenin Street",
      })
      .expect(201);
    return res.body;
  }

  const advance = (orderId: string, status: string, token = world.tokens.supplierA) =>
    http().patch(`/v1/orders/${orderId}`).set(bearer(token)).send({ status });

  it("recomputes prices from wholesale tiers and ignores client prices", async () => {
    const order = await placeOrder(150);
    expect(order).toMatchObject({ status: "placed", total: 10800, hasReview: false, supplierId: world.supplierA.id });
    expect(order.lines[0]).toMatchObject({ quantity: 150, regularUnitPrice: 72, unitPrice: 72, campaignId: null });
  });

  it("rejects mixed suppliers and insufficient stock", async () => {
    const mixed = await http()
      .post("/v1/orders")
      .set(bearer(world.tokens.buyer))
      .send({
        lines: [
          { productId: world.cement.id, quantity: 1 },
          { productId: world.rebar.id, quantity: 1 },
        ],
        paymentMethod: "cod",
        city: "khujand",
        deliveryAddress: "X",
      })
      .expect(422);
    expect(mixed.body.code).toBe("MULTIPLE_SUPPLIERS");

    const short = await http()
      .post("/v1/orders")
      .set(bearer(world.tokens.buyer))
      .send({ lines: [{ productId: world.rebar.id, quantity: 6 }], paymentMethod: "cod", city: "khujand", deliveryAddress: "X" })
      .expect(409);
    expect(short.body).toMatchObject({ code: "INSUFFICIENT_STOCK", details: { products: [{ available: 5 }] } });
  });

  it("enforces the status lifecycle and roles", async () => {
    const order = await placeOrder();
    expect((await advance(order.id, "confirmed", world.tokens.buyer).expect(403)).body.code).toBe("NO_SUPPLIER");
    await advance(order.id, "confirmed", world.tokens.supplierB).expect(404);
    // Buying from another supplier doesn't let staff move that order along.
    const bought = await http().post("/v1/orders").set(bearer(world.tokens.supplierB))
      .send({ lines: [{ productId: world.cement.id, quantity: 1 }], paymentMethod: "cod", city: "khujand", deliveryAddress: "X" }).expect(201);
    await advance(bought.body.id, "confirmed", world.tokens.supplierB).expect(404);

    const skip = await advance(order.id, "delivered").expect(409);
    expect(skip.body).toMatchObject({ code: "INVALID_STATUS_TRANSITION", details: { allowed: "confirmed" } });

    await advance(order.id, "confirmed_receipt").expect(403);
    await advance(order.id, "confirmed").expect(200);
    await advance(order.id, "out_for_delivery").expect(200);
    const delivered = await advance(order.id, "delivered").expect(200);
    expect(delivered.body.status).toBe("delivered");

    const supplierView = await http().get(`/v1/orders/${order.id}`).set(bearer(world.tokens.supplierA)).expect(200);
    expect(supplierView.body.status).toBe("delivered");
    await http().get(`/v1/orders/${order.id}`).set(bearer(world.tokens.otherBuyer)).expect(404);
  });

  it("lets staff and moderators shop as themselves", async () => {
    const theirs = await placeOrder();
    const body = { lines: [{ productId: world.rebar.id, quantity: 1 }], paymentMethod: "cod", city: "khujand", deliveryAddress: "X" };
    const byStaff = await http().post("/v1/orders").set(bearer(world.tokens.supplierA)).send(body).expect(201);
    const byModerator = await http().post("/v1/orders").set(bearer(world.tokens.admin)).send(body).expect(201);

    // Lists only ever show the caller's own purchases, never their supplier's sales or everyone's orders.
    const staffOrders = await http().get("/v1/orders").set(bearer(world.tokens.supplierA)).expect(200);
    expect(staffOrders.body.map((o: { id: string }) => o.id)).toEqual([byStaff.body.id]);
    const moderatorOrders = await http().get("/v1/orders").set(bearer(world.tokens.admin)).expect(200);
    expect(moderatorOrders.body.map((o: { id: string }) => o.id)).toEqual([byModerator.body.id]);
    expect(theirs.supplierId).toBe(world.supplierA.id);

    const rfq = await postRfq(world.tokens.supplierA);
    const staffRfqs = await http().get("/v1/rfqs").set(bearer(world.tokens.supplierA)).expect(200);
    expect(staffRfqs.body.map((r: { id: string }) => r.id)).toEqual([rfq.id]);
  });

  it("does not let supplier staff review their own supplier", async () => {
    const review = { supplierId: world.supplierA.id, orderId: "example", rating: 5, comment: "Best yard" };
    const own = await http().post("/v1/reviews").set(bearer(world.tokens.supplierA)).send(review).expect(403);
    expect(own.body.code).toBe("OWN_SUPPLIER");
  });

  it("rejects missing order references, other buyers' orders and supplier mismatches", async () => {
    const buyer = bearer(world.tokens.buyer);
    const payload = { supplierId: world.supplierA.id, rating: 4, comment: "Good" };
    for (const orderId of [undefined, null, "", "   "]) {
      await http().post("/v1/reviews").set(buyer).send({ ...payload, orderId }).expect(422);
    }
    const { id: orderId } = await placeOrder();
    const wrongBuyer = await http().post("/v1/reviews").set(bearer(world.tokens.otherBuyer))
      .send({ ...payload, orderId }).expect(422);
    expect(wrongBuyer.body.code).toBe("UNKNOWN_ORDER");
    const wrongSupplier = await http().post("/v1/reviews").set(buyer)
      .send({ ...payload, orderId, supplierId: world.supplierB.id }).expect(422);
    expect(wrongSupplier.body.code).toBe("ORDER_SUPPLIER_MISMATCH");
    expect(await prisma.review.count()).toBe(0);
  });

  it("accrues commission once on receipt confirmation", async () => {
    const order = await placeOrder();
    const early = await http().post(`/v1/orders/${order.id}/confirm-receipt`).set(bearer(world.tokens.buyer)).expect(409);
    expect(early.body.code).toBe("ORDER_NOT_ACCEPTED");

    await advance(order.id, "confirmed").expect(200);
    await advance(order.id, "out_for_delivery").expect(200);

    // Only the buyer confirms receipt: the supplier that sold it, and its other buyers, can't.
    await http().post(`/v1/orders/${order.id}/confirm-receipt`).set(bearer(world.tokens.supplierA)).expect(404);
    await http().post(`/v1/orders/${order.id}/confirm-receipt`).set(bearer(world.tokens.otherBuyer)).expect(404);

    const confirmed = await http().post(`/v1/orders/${order.id}/confirm-receipt`).set(bearer(world.tokens.buyer)).expect(200);
    expect(confirmed.body.status).toBe("confirmed_receipt");
    await http().post(`/v1/orders/${order.id}/confirm-receipt`).set(bearer(world.tokens.buyer)).expect(200);

    const commissions = await prisma.commission.findMany();
    expect(commissions).toHaveLength(1);
    expect(Number(commissions[0]!.amount)).toBe(216); // 2% of 10800
  });

  it("allows one review per confirmed order and updates the rating", async () => {
    const order = await placeOrder();
    const review = { supplierId: world.supplierA.id, orderId: order.id, rating: 4, comment: "Good" };

    const early = await http().post("/v1/reviews").set(bearer(world.tokens.buyer)).send(review).expect(409);
    expect(early.body.code).toBe("ORDER_NOT_CONFIRMED");

    await advance(order.id, "confirmed").expect(200);
    await http().post(`/v1/orders/${order.id}/confirm-receipt`).set(bearer(world.tokens.buyer)).expect(200);

    const eligible = await http().get("/v1/orders").set(bearer(world.tokens.buyer)).expect(200);
    expect(eligible.body[0].canReview).toBe(true);
    const staffOrder = await http().get(`/v1/orders/${order.id}`).set(bearer(world.tokens.supplierA)).expect(200);
    expect(staffOrder.body.canReview).toBe(false);

    const created = await http().post("/v1/reviews").set(bearer(world.tokens.buyer)).send(review).expect(201);
    expect(created.body).toMatchObject({ rating: 4, author: "+992 ••• 0101" });

    const dup = await http().post("/v1/reviews").set(bearer(world.tokens.buyer)).send(review).expect(409);
    expect(dup.body.code).toBe("REVIEW_ALREADY_EXISTS");

    const second = await placeOrder();
    await advance(second.id, "confirmed").expect(200);
    await advance(second.id, "out_for_delivery").expect(200);
    await advance(second.id, "delivered").expect(200);
    await http().post("/v1/reviews").set(bearer(world.tokens.buyer)).send({ ...review, orderId: second.id }).expect(409);
    await http().post(`/v1/orders/${second.id}/confirm-receipt`).set(bearer(world.tokens.buyer)).expect(200);
    await http()
      .post("/v1/reviews")
      .set(bearer(world.tokens.buyer))
      .send({ supplierId: world.supplierA.id, orderId: second.id, rating: 2, comment: "Slow" })
      .expect(201);

    const supplier = await http().get(`/v1/suppliers/${world.supplierA.id}`).expect(200);
    expect(supplier.body).toMatchObject({ rating: 3, reviewCount: 2 });
    const orderAfter = await http().get(`/v1/orders/${order.id}`).set(bearer(world.tokens.buyer)).expect(200);
    expect(orderAfter.body).toMatchObject({ hasReview: true, canReview: false });

    const reviews = await http().get(`/v1/suppliers/${world.supplierA.id}/reviews`).expect(200);
    expect(reviews.body[0].productNames).toEqual([order.lines[0].productName]);
    expect(Object.keys(reviews.body[0]).sort()).toEqual(["author", "comment", "createdAt", "id", "productNames", "rating", "supplierId"]);
    expect(reviews.body.map((r: { comment: string }) => r.comment)).toEqual(["Slow", "Good"]);
  });
});

describe("product edits", () => {
  it("keeps the wholesale tiers when an edit leaves them out", async () => {
    await http().patch(`/v1/products/${world.cement.id}`).set(bearer(world.tokens.supplierA)).send({ stock: 900 }).expect(200);
    const tiers = await prisma.wholesaleTier.findMany({ where: { productId: world.cement.id }, orderBy: { minQty: "asc" } });
    expect(tiers.map((t) => [t.minQty, t.pricePerUnit.toNumber()])).toEqual([
      [100, 72],
      [500, 68],
    ]);
  });

  it("refuses a price change for a product in a campaign that isn't over", async () => {
    const today = new Date(`${new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10)}T00:00:00Z`);
    const campaign = await prisma.campaign.create({
      data: {
        supplierId: world.supplierA.id,
        title: { en: "Sale", ru: "Sale", tj: "Sale" },
        kind: "percent",
        percent: 10,
        status: "active",
        startsOn: today,
        endsOn: today,
        products: { create: [{ productId: world.cement.id }] },
      },
    });
    const patch = (body: object) => http().patch(`/v1/products/${world.cement.id}`).set(bearer(world.tokens.supplierA)).send(body);
    expect((await patch({ price: 80 }).expect(409)).body).toMatchObject({ code: "IN_CAMPAIGN", details: { campaignIds: [campaign.id] } });
    await patch({ stock: 900 }).expect(200);
  });
});

describe("errors", () => {
  it("returns the standard error body for malformed JSON and unknown routes", async () => {
    const bad = await http()
      .post("/v1/rfqs")
      .set(bearer(world.tokens.buyer))
      .set("Content-Type", "application/json")
      .send("{not json")
      .expect(400);
    expect(bad.body.code).toBe("BAD_REQUEST");

    const missing = await http().get("/v1/nope").expect(404);
    expect(missing.body.code).toBe("ROUTE_NOT_FOUND");
  });
});
