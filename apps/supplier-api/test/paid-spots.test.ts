import { prisma } from "@stroybazaar/db";
import { addDays, dateOf, saveFeatureFlags, signAccessToken, tajikToday } from "@stroybazaar/server";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { seedCatalog } from "./catalog-helpers";

const http = () => request(createApp());
const t = (en: string) => ({ en, ru: en, tj: en });
const tomorrow = () => addDays(tajikToday(), 1);

type Yard = { id: string; auth: { Authorization: string }; campaignId: string };
let mine: Yard;
let other: Yard;
let spotId: string;

async function yard(name: string, phone: string): Promise<Yard> {
  const s = await prisma.supplier.create({ data: { name, location: t("Dushanbe"), phones: [], languages: ["ru"], status: "verified", cities: ["dushanbe"] } });
  const user = await prisma.user.create({ data: { phone, memberships: { create: { supplierId: s.id } } } });
  const product = await prisma.product.create({ data: { supplierId: s.id, name: t("Cement"), attributes: t(""), price: 78, stock: 9, subgroupId: "cements", unitId: "bag", specs: { grade: "m400" } } });
  const campaign = await prisma.campaign.create({
    data: { supplierId: s.id, title: t("Sale"), kind: "percent", percent: 10, startsOn: dateOf(tomorrow()), endsOn: dateOf(addDays(tomorrow(), 40)), status: "active", products: { create: [{ productId: product.id }] } },
  });
  return { id: s.id, auth: { Authorization: `Bearer ${(await signAccessToken(user.id)).token}` }, campaignId: campaign.id };
}
const book = (who: Yard) => http().post("/v1/bookings").set(who.auth).send({ spotId, cities: ["dushanbe"], unit: "day", count: 10, startsOn: tomorrow(), campaignId: who.campaignId });
const cancel = (who: Yard, id: string) => http().post(`/v1/bookings/${id}/cancel`).set(who.auth);
const adsOn = () => prisma.paymentSettings.create({ data: { id: 1, adsOn: true } });
const payFor = (bookingId: string) =>
  prisma.$transaction([
    prisma.booking.update({ where: { id: bookingId }, data: { status: "booked" } }),
    prisma.payment.create({ data: { orderNo: `T-${bookingId}`, kind: "booking", bookingId, supplierId: mine.id, userId: "u", groupId: "g", amount: 100, method: "wallet", status: "paid", paidAt: new Date() } }),
  ]);

beforeEach(async () => {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((x) => `"${x.tablename}"`).join(", ")} CASCADE`);
  await seedCatalog();
  const admin = await prisma.user.create({ data: { phone: "+992900000009", role: "admin" } });
  await saveFeatureFlags((["campaigns", "deal.percent", "spots"] as const).map((key) => ({ key, mode: "all" as const, supplierIds: [] })), admin.id);
  mine = await yard("Mine", "+992900000001");
  other = await yard("Other", "+992900000002");
  spotId = (await prisma.spot.create({ data: { placement: "homeCarousel", places: 1, priceDay: 10, priceWeek: 60, priceMonth: 200 } })).id;
});

describe("booking a spot while ads are paid for", () => {
  it("is free and booked at once while ads are off, and for a spot that costs nothing", async () => {
    expect((await book(mine).expect(201)).body).toMatchObject({ state: "scheduled", payBy: null, paid: false });
    await adsOn();
    await prisma.spot.update({ where: { id: spotId }, data: { places: 2, priceDay: 0 } });
    expect((await book(other).expect(201)).body).toMatchObject({ state: "scheduled", payBy: null });
  });

  it("holds the places for 30 minutes, then gives them to the next supplier", async () => {
    await adsOn();
    const { body } = await book(mine).expect(201);
    expect(body).toMatchObject({ state: "waiting", price: 100, paid: false });
    expect(new Date(body.payBy).getTime() - Date.now()).toBeGreaterThan(29 * 60_000);
    expect((await book(other).expect(409)).body.code).toBe("SPOT_FULL");
    expect((await http().get("/v1/me").set(mine.auth).expect(200)).body.supplier.hasOpenBookings).toBe(true);

    await prisma.booking.update({ where: { id: body.id }, data: { payBy: new Date(Date.now() - 1000) } });
    expect((await http().get(`/v1/bookings/${body.id}`).set(mine.auth).expect(200)).body.state).toBe("unpaid");
    await book(other).expect(201);
    expect((await cancel(mine, body.id).expect(409)).body.code).toBe("WRONG_STATE");
  });

  it("lets the supplier take back a booking that isn't paid yet", async () => {
    await adsOn();
    const { body } = await book(mine).expect(201);
    expect((await cancel(mine, body.id).expect(200)).body.state).toBe("cancelled");
    expect(await prisma.payment.count()).toBe(0);
    await book(other).expect(201);
  });

  it("sends all the money back when a paid booking is cancelled before it starts", async () => {
    await adsOn();
    const { body } = await book(mine).expect(201);
    await payFor(body.id);
    expect((await http().get(`/v1/bookings/${body.id}`).set(mine.auth).expect(200)).body).toMatchObject({ state: "scheduled", paid: true });
    await cancel(mine, body.id).expect(200);
    const payment = await prisma.payment.findFirstOrThrow();
    expect(payment).toMatchObject({ status: "refund_due", refundByHand: false, refundReason: "cancelled" });
    expect(payment.refundAmount!.toNumber()).toBe(100);
  });
});
