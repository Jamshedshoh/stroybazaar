import { prisma, type SpotPlacement } from "@stroybazaar/db";
import { addDays, dateOf, lockSpot, saveFeatureFlags, signAccessToken, tajikToday } from "@stroybazaar/server";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { seedCatalog } from "./catalog-helpers";

const app = createApp();
const http = () => request(app);
const t = (en: string) => ({ en, ru: en, tj: en });

let staff: { Authorization: string };
let otherStaff: { Authorization: string };
let mineId: string;
let otherId: string;
let adminId: string;
let cement: { id: string };
let blocks: { id: string };
let theirCement: { id: string };
let campaign: { id: string };
let theirCampaign: { id: string };
let carousel: { id: string };
let deals: { id: string };
let bannerBuilding: { id: string };
let bannerFloors: { id: string };
let pinned: { id: string };
let today: string;
let tomorrow: string;

const book = (body: object, who = staff) => http().post("/v1/bookings").set(who).send(body);
const spot = (placement: SpotPlacement, places: number, prices: [number, number, number], categoryId: string | null = null) =>
  prisma.spot.create({ data: { placement, categoryId, places, priceDay: prices[0], priceWeek: prices[1], priceMonth: prices[2] } });
/** A Tajikistan-time moment on `day`. */
const at = (day: string, time = "12:00") => new Date(`${day}T${time}:00+05:00`);

beforeEach(async () => {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((x) => `"${x.tablename}"`).join(", ")} CASCADE`);
  await seedCatalog();
  today = tajikToday();
  tomorrow = addDays(today, 1);

  const supplierData = { location: t("Dushanbe"), phones: [], languages: ["ru" as const], status: "verified" as const };
  const mine = await prisma.supplier.create({ data: { ...supplierData, name: "Mine", cities: ["dushanbe", "khujand"] } });
  const other = await prisma.supplier.create({ data: { ...supplierData, name: "Other", cities: ["dushanbe"] } });
  mineId = mine.id;
  otherId = other.id;
  const user = await prisma.user.create({ data: { phone: "+992900000001", memberships: { create: { supplierId: mine.id } } } });
  const otherUser = await prisma.user.create({ data: { phone: "+992900000002", memberships: { create: { supplierId: other.id } } } });
  staff = { Authorization: `Bearer ${(await signAccessToken(user.id)).token}` };
  otherStaff = { Authorization: `Bearer ${(await signAccessToken(otherUser.id)).token}` };
  adminId = (await prisma.user.create({ data: { phone: "+992900000009", role: "admin" } })).id;

  const product = (supplierId: string, name: string, price: number) =>
    prisma.product.create({ data: { supplierId, name: t(name), attributes: t(""), price, stock: 1000, subgroupId: "cements", unitId: "bag", specs: { grade: "m400" } } });
  cement = await product(mine.id, "Cement M400", 78);
  blocks = await product(mine.id, "Gas block", 11);
  theirCement = await product(other.id, "Their cement", 80);
  const approved = (supplierId: string, productId: string) =>
    prisma.campaign.create({
      data: { supplierId, title: t("Winter sale"), kind: "percent", percent: 10, startsOn: dateOf(tomorrow), endsOn: dateOf(addDays(today, 40)), status: "active", products: { create: [{ productId }] } },
    });
  campaign = await approved(mine.id, cement.id);
  theirCampaign = await approved(other.id, theirCement.id);

  carousel = await spot("homeCarousel", 1, [50, 300, 1000]);
  deals = await spot("homeDeals", 2, [20, 120, 400]);
  bannerBuilding = await spot("categoryBanner", 2, [40, 250, 900], "building");
  bannerFloors = await spot("categoryBanner", 2, [30, 200, 700], "floors");
  pinned = await spot("categoryPinned", 2, [30, 200, 700], "building");

  await saveFeatureFlags(
    [
      { key: "campaigns", mode: "all", supplierIds: [] },
      { key: "deal.percent", mode: "all", supplierIds: [] },
      { key: "spots", mode: "all", supplierIds: [] },
    ],
    adminId,
  );
});

describe("booking spots", () => {
  it("books a spot from tomorrow for weeks, in the ticked cities, and records its price", async () => {
    const res = await book({ spotId: carousel.id, cities: ["dushanbe", "khujand"], unit: "week", count: 2, startsOn: tomorrow, campaignId: campaign.id }).expect(201);
    expect(res.body).toMatchObject({
      startsOn: tomorrow,
      endsOn: addDays(today, 14),
      unit: "week",
      count: 2,
      cities: ["dushanbe", "khujand"],
      price: 1200, // 300 a week × 2 weeks × 2 cities
      state: "scheduled",
      cancelReason: null,
      shows: { kind: "campaign", id: campaign.id },
      spot: { id: carousel.id, placement: "homeCarousel" },
      results: { views: 0, clicks: 0, orders: 0 },
    });
    expect(await prisma.spotPlace.count({ where: { bookingId: res.body.id } })).toBe(28);
    expect((await http().get("/v1/bookings").set(staff).expect(200)).body.map((b: { id: string }) => b.id)).toEqual([res.body.id]);
    expect((await http().get("/v1/bookings").set(otherStaff).expect(200)).body).toEqual([]);
  });

  it("refuses a start today or more than 90 days ahead, a booking over 90 days, and a city the supplier doesn't serve", async () => {
    const base = { spotId: pinned.id, cities: ["dushanbe"], unit: "day", count: 1, startsOn: tomorrow, productId: cement.id };
    expect((await book({ ...base, startsOn: today }).expect(422)).body.code).toBe("BAD_START");
    expect((await book({ ...base, startsOn: addDays(today, 91) }).expect(422)).body.code).toBe("BAD_START");
    expect((await book({ ...base, unit: "month", count: 4 }).expect(422)).body.code).toBe("TOO_LONG");
    expect((await book({ ...base, cities: ["kulob"] }).expect(422)).body.code).toBe("BAD_CITY");
    await book({ ...base, startsOn: addDays(today, 90) }).expect(201);
    await book({ ...base, spotId: "nope" }).expect(404);
  });

  it("only shows what the placement allows", async () => {
    const day = { cities: ["dushanbe"], unit: "day", count: 1, startsOn: tomorrow };
    const code = async (body: object) => (await book({ ...day, ...body }).expect(422)).body.code;
    const cancelled = await prisma.campaign.create({
      data: { supplierId: mineId, title: t("Spring"), kind: "percent", percent: 5, startsOn: dateOf(tomorrow), endsOn: dateOf(addDays(today, 40)), status: "cancelled", products: { create: [{ productId: blocks.id }] } },
    });

    expect(await code({ spotId: carousel.id, productId: cement.id })).toBe("BAD_CHOICE");
    expect(await code({ spotId: carousel.id, campaignId: campaign.id, unit: "month", count: 2 })).toBe("BAD_CHOICE"); // ends after the campaign
    expect(await code({ spotId: carousel.id, campaignId: cancelled.id })).toBe("BAD_CHOICE");
    expect(await code({ spotId: carousel.id, campaignId: theirCampaign.id })).toBe("BAD_CHOICE");
    expect(await code({ spotId: bannerFloors.id, campaignId: campaign.id })).toBe("BAD_CHOICE"); // no product in that category
    expect(await code({ spotId: deals.id, productId: blocks.id })).toBe("BAD_CHOICE"); // not in a campaign
    expect(await code({ spotId: pinned.id, productId: theirCement.id })).toBe("BAD_CHOICE");
    await book({ ...day, spotId: pinned.id, productId: blocks.id }).expect(201);
    await book({ ...day, spotId: deals.id, productId: cement.id }).expect(201);
    await book({ ...day, spotId: bannerBuilding.id, campaignId: campaign.id }).expect(201);

    const choices = (spotId: string) => http().get(`/v1/spots/${spotId}/choices?startsOn=${tomorrow}&endsOn=${addDays(today, 7)}`).set(staff).expect(200);
    expect((await choices(deals.id)).body).toEqual({ campaigns: [], products: [{ id: cement.id, name: t("Cement M400") }] });
    expect((await choices(carousel.id)).body).toEqual({
      campaigns: [{ id: campaign.id, title: t("Winter sale"), kind: "percent", percent: 10, startsOn: tomorrow, endsOn: addDays(today, 40) }],
      products: [],
    });
    expect((await choices(bannerFloors.id)).body).toEqual({ campaigns: [], products: [] });
    expect((await choices(pinned.id)).body.products.map((p: { id: string }) => p.id).sort()).toEqual([cement.id, blocks.id].sort());
  });

  it("refuses a full day in any ticked city and a second place for the same supplier", async () => {
    await book({ spotId: carousel.id, cities: ["dushanbe"], unit: "day", count: 1, startsOn: tomorrow, campaignId: theirCampaign.id }, otherStaff).expect(201);
    const full = await book({ spotId: carousel.id, cities: ["dushanbe", "khujand"], unit: "day", count: 1, startsOn: tomorrow, campaignId: campaign.id }).expect(409);
    expect(full.body).toMatchObject({ code: "SPOT_FULL", details: { full: [{ city: "dushanbe", day: tomorrow }] } });
    await book({ spotId: carousel.id, cities: ["khujand"], unit: "day", count: 1, startsOn: tomorrow, campaignId: campaign.id }).expect(201);

    const pin = { spotId: pinned.id, cities: ["dushanbe"], unit: "day", count: 1, startsOn: tomorrow, productId: cement.id };
    await book(pin).expect(201);
    const again = await book({ ...pin, productId: blocks.id }).expect(409);
    expect(again.body).toMatchObject({ code: "ALREADY_BOOKED", details: { days: [tomorrow] } });
  });

  it("refuses a new booking while the places taken are at or over a lowered number of places", async () => {
    const pin = { spotId: pinned.id, cities: ["dushanbe"], unit: "day", count: 1, startsOn: tomorrow };
    await book({ ...pin, productId: theirCement.id }, otherStaff).expect(201);
    await prisma.spot.update({ where: { id: pinned.id }, data: { places: 1 } });
    expect((await book({ ...pin, productId: cement.id }).expect(409)).body.code).toBe("SPOT_FULL");
  });

  it("a booking sent while another holds the spot lock waits for it, then finds the day full", async () => {
    let sent: Promise<request.Response> | undefined;
    let answered = false;
    await prisma.$transaction(
      async (tx) => {
        await lockSpot(tx, carousel.id);
        const held = await tx.booking.create({
          data: { spotId: carousel.id, supplierId: otherId, campaignId: theirCampaign.id, startsOn: dateOf(tomorrow), endsOn: dateOf(tomorrow), unit: "day", count: 1, price: 50, createdById: adminId, cities: { create: [{ city: "dushanbe" }] } },
        });
        await tx.spotPlace.create({ data: { spotId: carousel.id, city: "dushanbe", day: dateOf(tomorrow), supplierId: otherId, bookingId: held.id } });
        sent = book({ spotId: carousel.id, cities: ["dushanbe"], unit: "day", count: 1, startsOn: tomorrow, campaignId: campaign.id }).then((r) => r);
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
    const response = await sent!;
    expect([response.status, response.body.code]).toEqual([409, "SPOT_FULL"]);
  });

  it("needs the spots switch to book, not to list or cancel", async () => {
    const pin = { spotId: pinned.id, cities: ["dushanbe"], unit: "day", count: 1, startsOn: tomorrow, productId: cement.id };
    const booking = (await book(pin).expect(201)).body;
    await saveFeatureFlags([{ key: "spots", mode: "off", supplierIds: [] }], adminId);
    expect((await book({ ...pin, startsOn: addDays(today, 2) }).expect(403)).body.code).toBe("FEATURE_OFF");
    expect((await http().get("/v1/bookings").set(staff).expect(200)).body.map((b: { id: string }) => b.id)).toEqual([booking.id]);
    const cancelled = await http().post(`/v1/bookings/${booking.id}/cancel`).set(staff).expect(200);
    expect(cancelled.body).toMatchObject({ state: "cancelled", cancelReason: null });
    expect(await prisma.spotPlace.count({ where: { bookingId: booking.id } })).toBe(0);
  });

  it("books first places with spots on and campaigns off", async () => {
    await saveFeatureFlags([{ key: "campaigns", mode: "off", supplierIds: [] }], adminId);
    await book({ spotId: pinned.id, cities: ["dushanbe"], unit: "day", count: 1, startsOn: tomorrow, productId: cement.id }).expect(201);
  });

  it("with spots switched off, /me still reports open bookings so the supplier can see and cancel them", async () => {
    const me = async () => (await http().get("/v1/me").set(staff).expect(200)).body.supplier;
    expect((await me()).hasOpenBookings).toBe(false);
    const booking = (await book({ spotId: pinned.id, cities: ["dushanbe"], unit: "day", count: 1, startsOn: tomorrow, productId: cement.id }).expect(201)).body;
    await saveFeatureFlags([{ key: "spots", mode: "off", supplierIds: [] }], adminId);
    expect(await me()).toMatchObject({ hasOpenBookings: true });
    expect((await me()).features).not.toContain("spots");
    await http().post(`/v1/bookings/${booking.id}/cancel`).set(staff).expect(200);
    expect((await me()).hasOpenBookings).toBe(false);
  });

  it("cancels only its own bookings, and only before the start", async () => {
    const booking = (await book({ spotId: pinned.id, cities: ["dushanbe"], unit: "day", count: 3, startsOn: tomorrow, productId: cement.id }).expect(201)).body;
    await http().post(`/v1/bookings/${booking.id}/cancel`).set(otherStaff).expect(404);
    await prisma.booking.update({ where: { id: booking.id }, data: { startsOn: dateOf(today) } });
    expect((await http().post(`/v1/bookings/${booking.id}/cancel`).set(staff).expect(409)).body.code).toBe("WRONG_STATE");
    expect((await http().get(`/v1/bookings/${booking.id}`).set(staff).expect(200)).body.state).toBe("running");
  });

  it("reports views, clicks and orders of the promoted products while it ran", async () => {
    const booking = await prisma.booking.create({
      data: { spotId: pinned.id, supplierId: mineId, productId: cement.id, startsOn: dateOf(today), endsOn: dateOf(addDays(today, 6)), unit: "week", count: 1, price: 200, createdById: adminId, cities: { create: [{ city: "dushanbe" }] } },
    });
    await prisma.bookingStat.createMany({
      data: [
        { bookingId: booking.id, day: dateOf(today), views: 5, clicks: 2 },
        { bookingId: booking.id, day: dateOf(addDays(today, -1)), views: 1 },
      ],
    });
    const buyerId = (await prisma.user.create({ data: { phone: "+992925550101" } })).id;
    const order = (city: "dushanbe" | "khujand", productId: string, createdAt = new Date()) =>
      prisma.order.create({
        data: { buyerId, supplierId: mineId, city, total: 78, paymentMethod: "cod", deliveryAddress: "X", createdAt, lines: { create: [{ productId, quantity: 1, unitPrice: 78, regularUnitPrice: 78 }] } },
      });
    await order("dushanbe", cement.id); // counts
    await order("khujand", cement.id); // not a booked city
    await order("dushanbe", blocks.id); // not the promoted product
    await order("dushanbe", cement.id, at(addDays(today, -1))); // before the start
    expect((await http().get(`/v1/bookings/${booking.id}`).set(staff).expect(200)).body.results).toEqual({ views: 6, clicks: 2, orders: 1 });
  });

  it("lists active spots with prices and how busy the next 30 days are, and a spot's days", async () => {
    await book({ spotId: carousel.id, cities: ["dushanbe"], unit: "day", count: 3, startsOn: tomorrow, campaignId: theirCampaign.id }, otherStaff).expect(201);
    await book({ spotId: pinned.id, cities: ["dushanbe"], unit: "day", count: 1, startsOn: tomorrow, productId: theirCement.id }, otherStaff).expect(201);
    await prisma.spot.update({ where: { id: bannerFloors.id }, data: { active: false } });
    const spots = (await http().get("/v1/spots").set(staff).expect(200)).body as { id: string; priceWeek: number; next30: object }[];
    expect(spots.map((s) => s.id).sort()).toEqual([carousel.id, deals.id, bannerBuilding.id, pinned.id].sort());
    expect(spots.find((s) => s.id === carousel.id)).toMatchObject({ priceWeek: 300, next30: { full: 3, partly: 0 } });
    expect(spots.find((s) => s.id === pinned.id)).toMatchObject({ next30: { full: 0, partly: 1 } });

    await book({ spotId: pinned.id, cities: ["khujand"], unit: "day", count: 1, startsOn: addDays(today, 2), productId: cement.id }).expect(201);
    const days = await http().get(`/v1/spots/${pinned.id}/availability?cities=dushanbe,khujand&from=${tomorrow}&to=${addDays(today, 3)}`).set(staff).expect(200);
    expect(days.body).toEqual([
      { day: tomorrow, taken: 1, places: 2, mine: false },
      { day: addDays(today, 2), taken: 1, places: 2, mine: true },
      { day: addDays(today, 3), taken: 0, places: 2, mine: false },
    ]);
  });
});
