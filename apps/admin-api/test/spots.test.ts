import { prisma } from "@stroybazaar/db";
import { addDays, dateOf, signAccessToken, tajikToday } from "@stroybazaar/server";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { seedCatalog } from "./catalog-helpers";

const app = createApp();
const http = () => request(app);

let admin: { Authorization: string };
let adminId: string;
const post = (body: object) => http().post("/v1/spots").set(admin).send(body);

beforeEach(async () => {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((x) => `"${x.tablename}"`).join(", ")} CASCADE`);
  await seedCatalog();
  const a = await prisma.user.create({ data: { phone: "+992900000009", role: "admin", phoneVerifiedAt: new Date() } });
  admin = { Authorization: `Bearer ${(await signAccessToken(a.id)).token}` };
  adminId = a.id;
});

describe("spot setup", () => {
  it("creates one spot per home placement and per category placement and category", async () => {
    const home = await post({ placement: "homeCarousel", places: 4, priceDay: 50, priceWeek: 300, priceMonth: 1000 }).expect(201);
    expect(home.body).toMatchObject({ placement: "homeCarousel", category: null, places: 4, priceWeek: 300, active: true });
    expect((await post({ placement: "homeCarousel", places: 2, priceDay: 1, priceWeek: 1, priceMonth: 1 }).expect(409)).body.code).toBe("SPOT_EXISTS");
    const banner = await post({ placement: "categoryBanner", categoryId: "building", places: 2, priceDay: 40, priceWeek: 250, priceMonth: 900 }).expect(201);
    expect(banner.body.category).toMatchObject({ id: "building", name: { en: "Building Materials" } });
    await post({ placement: "categoryBanner", categoryId: "floors", places: 2, priceDay: 30, priceWeek: 200, priceMonth: 700 }).expect(201);
    expect((await post({ placement: "categoryBanner", categoryId: "building", places: 1, priceDay: 1, priceWeek: 1, priceMonth: 1 }).expect(409)).body.code).toBe("SPOT_EXISTS");
  });

  it("needs a category for category placements, and only a category", async () => {
    const base = { places: 2, priceDay: 1, priceWeek: 5, priceMonth: 20 };
    for (const body of [{ placement: "categoryPinned" }, { placement: "categoryPinned", categoryId: "cements" }, { placement: "homeDeals", categoryId: "building" }]) {
      expect([body, (await post({ ...base, ...body }).expect(422)).body.code]).toEqual([body, "BAD_CATEGORY"]);
    }
  });

  it("edits places, prices and on/off, and lists spots", async () => {
    const spot = (await post({ placement: "homeDeals", places: 2, priceDay: 20, priceWeek: 120, priceMonth: 400 }).expect(201)).body;
    await http().patch(`/v1/spots/${spot.id}`).set(admin).send({ places: 3, priceMonth: 450, active: false }).expect(200);
    expect((await http().get("/v1/spots").set(admin).expect(200)).body).toEqual([expect.objectContaining({ id: spot.id, places: 3, priceMonth: 450, active: false })]);
  });

  it("accepts the spots switch", async () => {
    const body = { flags: [{ key: "spots", mode: "all", supplierIds: [] }], maxDiscountPercent: 50 };
    await http().put("/v1/settings/promotion").set(admin).send(body).expect(200);
    const flags = (await http().get("/v1/settings/promotion").set(admin).expect(200)).body.flags as { key: string; mode: string }[];
    expect(flags.find((f) => f.key === "spots")?.mode).toBe("all");
  });
});

describe("timeline and bookings", () => {
  const t = (en: string) => ({ en, ru: en, tj: en });
  let today: string;
  let A: { id: string };
  let B: { id: string };
  let carousel: { id: string };

  /** A booking of `spotId` by `supplierId` for `days` days from `from`, holding its places. */
  const placeBooking = async (supplierId: string, spotId: string, cities: ("dushanbe" | "khujand")[], from: string, days: number) => {
    const booking = await prisma.booking.create({
      data: { spotId, supplierId, startsOn: dateOf(from), endsOn: dateOf(addDays(from, days - 1)), unit: "day", count: days, price: 50 * days * cities.length, createdById: adminId, cities: { create: cities.map((city) => ({ city })) } },
    });
    await prisma.spotPlace.createMany({
      data: cities.flatMap((city) => Array.from({ length: days }, (_, i) => ({ spotId, city, day: dateOf(addDays(from, i)), supplierId, bookingId: booking.id }))),
    });
    return booking;
  };

  beforeEach(async () => {
    today = tajikToday();
    const supplier = (name: string) =>
      prisma.supplier.create({ data: { name, status: "verified", location: t("Town"), phones: [], languages: ["ru"], cities: ["dushanbe", "khujand"] } });
    A = await supplier("Cement Yard");
    B = await supplier("Block Yard");
    carousel = await prisma.spot.create({ data: { placement: "homeCarousel", places: 4, priceDay: 50, priceWeek: 300, priceMonth: 1000 } });
  });

  it("shows each spot's places taken per day in one city", async () => {
    await placeBooking(A.id, carousel.id, ["dushanbe", "khujand"], addDays(today, 1), 2);
    await placeBooking(B.id, carousel.id, ["dushanbe"], addDays(today, 1), 2);
    const off = await prisma.spot.create({ data: { placement: "categoryPinned", categoryId: "building", places: 2, priceDay: 1, priceWeek: 5, priceMonth: 20, active: false } });

    const body = (await http().get(`/v1/spots/timeline?city=dushanbe&from=${addDays(today, 1)}&days=3`).set(admin).expect(200)).body;
    expect(body.city).toBe("dushanbe");
    expect(body.days).toEqual([addDays(today, 1), addDays(today, 2), addDays(today, 3)]);
    expect(body.rows.map((r: { spot: { id: string } }) => r.spot.id)).toEqual([carousel.id, off.id]);
    expect(body.rows[0].taken).toEqual([2, 2, 0]);
    expect(body.rows[1]).toMatchObject({ spot: { active: false }, taken: [0, 0, 0] });

    const khujand = (await http().get(`/v1/spots/timeline?city=khujand&from=${addDays(today, 1)}&days=3`).set(admin).expect(200)).body;
    expect(khujand.rows[0].taken).toEqual([1, 1, 0]);
    const plain = (await http().get("/v1/spots/timeline").set(admin).expect(200)).body;
    expect([plain.city, plain.days.length, plain.days[0]]).toEqual(["dushanbe", 30, today]);
    await http().get("/v1/spots/timeline?days=93").set(admin).expect(422);
  });

  it("lists a cell's bookings and cancels one with a reason the supplier sees", async () => {
    const a = await placeBooking(A.id, carousel.id, ["dushanbe"], addDays(today, 1), 2);
    await placeBooking(B.id, carousel.id, ["dushanbe"], addDays(today, 1), 1);
    const cell = (await http().get(`/v1/spots/${carousel.id}/bookings?city=dushanbe&day=${addDays(today, 1)}`).set(admin).expect(200)).body;
    expect(cell.map((b: { supplier: { name: string } }) => b.supplier.name).sort()).toEqual(["Block Yard", "Cement Yard"]);
    expect(cell.find((b: { id: string }) => b.id === a.id)).toMatchObject({
      spotId: carousel.id,
      cities: ["dushanbe"],
      startsOn: addDays(today, 1),
      endsOn: addDays(today, 2),
      price: 100,
      state: "scheduled",
      shows: null,
    });
    expect((await http().get(`/v1/spots/${carousel.id}/bookings?city=dushanbe&day=${addDays(today, 2)}`).set(admin).expect(200)).body.map((b: { id: string }) => b.id)).toEqual([a.id]);

    await http().post(`/v1/bookings/${a.id}/cancel`).set(admin).send({}).expect(422);
    const cancelled = await http().post(`/v1/bookings/${a.id}/cancel`).set(admin).send({ reason: "Wrong campaign" }).expect(200);
    expect(cancelled.body).toMatchObject({ state: "cancelled", cancelReason: "Wrong campaign" });
    expect(await prisma.spotPlace.count({ where: { bookingId: a.id } })).toBe(0);
    expect(await prisma.booking.findUniqueOrThrow({ where: { id: a.id } })).toMatchObject({ cancelledById: adminId, cancelReason: "Wrong campaign" });
    expect((await http().post(`/v1/bookings/${a.id}/cancel`).set(admin).send({ reason: "Again" }).expect(409)).body.code).toBe("WRONG_STATE");
  });

  describe("a paid booking", () => {
    const paidBooking = async (from: string, days: number, amount: number) => {
      const b = await placeBooking(A.id, carousel.id, ["dushanbe"], from, days);
      await prisma.booking.update({ where: { id: b.id }, data: { price: amount, payBy: new Date() } });
      await prisma.payment.create({ data: { orderNo: b.id, kind: "booking", bookingId: b.id, supplierId: A.id, userId: "u", groupId: "g", amount, method: "korti_milli", status: "paid", paidAt: new Date() } });
      return b;
    };
    const cell = async (day: string) => (await http().get(`/v1/spots/${carousel.id}/bookings?city=dushanbe&day=${day}`).set(admin).expect(200)).body[0];
    const cancel = (id: string) => http().post(`/v1/bookings/${id}/cancel`).set(admin).send({ reason: "Misleading banner" });
    const refund = async () => {
      const p = await prisma.payment.findFirstOrThrow();
      return { status: p.status, byHand: p.refundByHand, amount: p.refundAmount?.toNumber() };
    };

    it("is refunded in full before it starts", async () => {
      const b = await paidBooking(addDays(today, 1), 10, 100);
      expect((await cell(addDays(today, 1))).refundIfCancelled).toBe(100);
      await cancel(b.id).expect(200);
      expect(await refund()).toEqual({ status: "refund_due", byHand: false, amount: 100 });
    });

    it("is refunded by hand for the days left after today when it is cancelled on day 3 of 10", async () => {
      const b = await paidBooking(addDays(today, -2), 10, 100);
      expect((await cell(today)).refundIfCancelled).toBe(70);
      await cancel(b.id).expect(200);
      expect(await refund()).toEqual({ status: "refund_due", byHand: true, amount: 70 });
    });

    it("has nothing to refund on its last day, or when it was free", async () => {
      const b = await paidBooking(addDays(today, -9), 10, 100);
      expect((await cell(today)).refundIfCancelled).toBe(0);
      await cancel(b.id).expect(200);
      expect((await refund()).status).toBe("paid");
      await placeBooking(B.id, carousel.id, ["dushanbe"], addDays(today, 3), 1);
      expect((await cell(addDays(today, 3))).refundIfCancelled).toBe(0);
    });

    it("can be cancelled while it still waits for its payment", async () => {
      const b = await placeBooking(A.id, carousel.id, ["dushanbe"], addDays(today, 1), 2);
      await prisma.booking.update({ where: { id: b.id }, data: { status: "waiting", payBy: new Date(Date.now() + 60_000) } });
      expect((await cell(addDays(today, 1))).state).toBe("waiting");
      expect((await cancel(b.id).expect(200)).body.state).toBe("cancelled");
    });
  });

  it("cancels a running booking from today on, keeping the days already shown", async () => {
    const running = await placeBooking(A.id, carousel.id, ["dushanbe"], addDays(today, -1), 3); // yesterday, today, tomorrow
    await http().post(`/v1/bookings/${running.id}/cancel`).set(admin).send({ reason: "Misleading banner" }).expect(200);
    const left = await prisma.spotPlace.findMany({ where: { bookingId: running.id } });
    expect(left.map((p) => p.day.toISOString().slice(0, 10))).toEqual([addDays(today, -1)]);
    const ended = await placeBooking(B.id, carousel.id, ["dushanbe"], addDays(today, -3), 2);
    expect((await http().post(`/v1/bookings/${ended.id}/cancel`).set(admin).send({ reason: "Late" }).expect(409)).body.code).toBe("WRONG_STATE");
  });

  it("keeps existing bookings when places go below what is booked", async () => {
    await placeBooking(A.id, carousel.id, ["dushanbe"], addDays(today, 1), 1);
    await placeBooking(B.id, carousel.id, ["dushanbe"], addDays(today, 1), 1);
    await http().patch(`/v1/spots/${carousel.id}`).set(admin).send({ places: 1 }).expect(200);
    const body = (await http().get(`/v1/spots/timeline?from=${addDays(today, 1)}&days=1`).set(admin).expect(200)).body;
    expect(body.rows[0]).toMatchObject({ spot: { places: 1 }, taken: [2] });
    expect(await prisma.booking.count({ where: { spotId: carousel.id, status: "booked" } })).toBe(2);
  });
});

