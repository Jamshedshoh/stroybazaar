import { prisma } from "@stroybazaar/db";
import { signAccessToken } from "@stroybazaar/server";
import request from "supertest";
import { beforeEach, expect, it } from "vitest";
import { createApp } from "../src/app";

const app = createApp();
const t = (en: string) => ({ en, ru: en, tj: en });
const person = async (data: { role?: "admin"; name: string; phone: string }) => {
  const user = await prisma.user.create({ data });
  return { id: user.id, token: (await signAccessToken(user.id, user.tokenVersion)).token };
};
const get = (id: string, token: string) => request(app).get(`/v1/orders/${id}`).set({ Authorization: `Bearer ${token}` });

let ids: { admin: string; buyer: string; order: string };
beforeEach(async () => {
  await prisma.$executeRaw`TRUNCATE "User", "Supplier" CASCADE`;
  const admin = await person({ role: "admin", name: "Admin", phone: "+992900000101" });
  const buyer = await person({ name: "Buyer", phone: "+992900000102" });
  const staff = await person({ name: "Staff", phone: "+992900000103" });
  const supplier = await prisma.supplier.create({ data: { name: "Yard", status: "verified", location: t("X"), phones: ["+992 1"], languages: ["ru"] } });
  const product = await prisma.product.create({ data: { supplierId: supplier.id, name: t("Cement"), attributes: t(""), price: 78, specs: {} } });
  const order = await prisma.order.create({
    data: {
      buyerId: buyer.id, supplierId: supplier.id, paymentMethod: "cod", city: "dushanbe", deliveryAddress: "Rudaki 1", total: 780, way: "supplier_priced", status: "confirmed",
      deliveryPrice: 250, deliveryPricedAt: new Date(), deliveryAcceptedAt: new Date(), ownDriver: { name: "Karim", phone: "+992921112233", vehicle: "Kamaz", plate: "7777" }, driverPickup: { address: "Gate 3", note: null },
      lines: { create: { productId: product.id, quantity: 10, unitPrice: 78, regularUnitPrice: 78 } },
      events: {
        create: [
          { kind: "price_accepted", actorId: buyer.id, amount: 250, createdAt: new Date("2027-01-02T11:00:00Z") },
          { kind: "priced", actorId: staff.id, amount: 250, createdAt: new Date("2027-01-02T10:00:00Z") },
          { kind: "driver_named", note: "Karim", createdAt: new Date("2027-01-02T12:00:00Z") },
        ],
      },
    },
  });
  ids = { admin: admin.token, buyer: buyer.token, order: order.id };
});

it("shows one order with its delivery price, driver and steps in order", async () => {
  const { body } = await get(ids.order, ids.admin).expect(200);
  expect(body).toMatchObject({
    id: ids.order, total: 780, finalTotal: 1030, delivery: { state: "accepted", price: 250 }, buyerPhone: "+992900000102", supplierName: "Yard", ownDriver: { name: "Karim" }, driverPickup: { address: "Gate 3" },
    lines: [{ productName: t("Cement"), quantity: 10, unitPrice: 78 }],
  });
  expect(body.events.map((e: { kind: string; actorName: string | null; amount: number | null; note: string | null }) => [e.kind, e.actorName, e.amount, e.note])).toEqual([
    ["priced", "Staff", 250, null], ["price_accepted", "Buyer", 250, null], ["driver_named", null, null, "Karim"],
  ]);
});

it("is for admins, and for orders that exist", async () => {
  await get(ids.order, ids.buyer).expect(403);
  await get("nope", ids.admin).expect(404);
});
