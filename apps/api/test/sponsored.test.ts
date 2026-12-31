import { prisma, type City, type SpotPlacement } from "@stroybazaar/db";
import { addDays, dateOf, saveFeatureFlags, tajikToday } from "@stroybazaar/server";
import { beforeEach, describe, expect, it } from "vitest";
import { http, resetDatabase, seedMarketplace } from "./helpers";

type Seed = Awaited<ReturnType<typeof seedMarketplace>>;
let seed: Seed;
let today: string;
let campaign: { id: string };
const t = (en: string) => ({ en, ru: en, tj: en });

const spot = (placement: SpotPlacement, categoryId: string | null = null) =>
  prisma.spot.create({ data: { placement, categoryId, places: 4, priceDay: 10, priceWeek: 60, priceMonth: 200 } });
const bookingOf = (
  spotId: string,
  shows: { campaignId?: string; productId?: string },
  { cities = ["dushanbe"] as City[], startsOn = today, endsOn = today, supplierId = seed.supplierA.id } = {},
) =>
  prisma.booking.create({
    data: { spotId, supplierId, ...shows, startsOn: dateOf(startsOn), endsOn: dateOf(endsOn), unit: "day", count: 1, price: 10, createdById: seed.adminId, cities: { create: cities.map((city) => ({ city })) } },
  });
const campaignOn = (supplierId: string, productIds: string[], endsOn: string) =>
  prisma.campaign.create({
    data: { supplierId, title: t("Winter sale"), kind: "percent", percent: 10, startsOn: dateOf(today), endsOn: dateOf(endsOn), status: "active", products: { create: productIds.map((productId) => ({ productId })) } },
  });
const flagsOn = (spots: { mode: "all" | "chosen" | "off"; supplierIds: string[] } = { mode: "all", supplierIds: [] }, percent: "all" | "off" = "all") =>
  saveFeatureFlags(
    [
      { key: "campaigns", mode: "all", supplierIds: [] },
      { key: "deal.percent", mode: percent, supplierIds: [] },
      { key: "spots", ...spots },
    ],
    seed.adminId,
  );
const home = async (city: City = "dushanbe") => (await http().get(`/v1/sponsored/home?city=${city}`).expect(200)).body;
const catalog = async (nodeId: string, city: City = "dushanbe") => (await http().get(`/v1/sponsored/catalog/${nodeId}?city=${city}`).expect(200)).body;

beforeEach(async () => {
  await resetDatabase();
  seed = await seedMarketplace();
  today = tajikToday();
  await prisma.supplier.update({ where: { id: seed.supplierA.id }, data: { cities: ["dushanbe", "khujand"] } });
  campaign = await campaignOn(seed.supplierA.id, [seed.cement.id], addDays(today, 10));
  await flagsOn();
});

describe("sponsored spots for buyers", () => {
  it("shows a carousel booking only in its cities and while it runs, to its last day", async () => {
    const carousel = await spot("homeCarousel");
    const booking = await bookingOf(carousel.id, { campaignId: campaign.id });
    expect((await home()).carousel).toEqual([
      { bookingId: booking.id, campaign: { id: campaign.id, title: t("Winter sale"), kind: "percent", percent: 10, endsOn: addDays(today, 10), supplier: { id: seed.supplierA.id, name: "Cement Yard" } } },
    ]);
    expect((await home("khujand")).carousel).toEqual([]);
    await prisma.booking.update({ where: { id: booking.id }, data: { startsOn: dateOf(addDays(today, -1)), endsOn: dateOf(addDays(today, -1)) } });
    expect((await home()).carousel).toEqual([]); // its last day was yesterday
    await prisma.booking.update({ where: { id: booking.id }, data: { startsOn: dateOf(addDays(today, 1)), endsOn: dateOf(addDays(today, 1)) } });
    expect((await home()).carousel).toEqual([]); // starts tomorrow
  });

  it("hides a booking when things change after booking, and keeps it booked", async () => {
    const carousel = await spot("homeCarousel");
    const booking = await bookingOf(carousel.id, { campaignId: campaign.id });
    const hiddenWhile = async (change: () => Promise<unknown>, undo: () => Promise<unknown>) => {
      await change();
      expect((await home()).carousel).toEqual([]);
      await undo();
      expect((await home()).carousel).toHaveLength(1);
    };
    await hiddenWhile(
      () => prisma.supplier.update({ where: { id: seed.supplierA.id }, data: { cities: ["khujand"] } }),
      () => prisma.supplier.update({ where: { id: seed.supplierA.id }, data: { cities: ["dushanbe", "khujand"] } }),
    );
    await hiddenWhile(() => flagsOn({ mode: "chosen", supplierIds: [seed.supplierB.id] }), () => flagsOn());
    await hiddenWhile(() => flagsOn(undefined, "off"), () => flagsOn());
    await hiddenWhile(
      () => prisma.campaign.update({ where: { id: campaign.id }, data: { status: "ended" } }),
      () => prisma.campaign.update({ where: { id: campaign.id }, data: { status: "active" } }),
    );
    await hiddenWhile(
      () => prisma.spot.update({ where: { id: carousel.id }, data: { active: false } }),
      () => prisma.spot.update({ where: { id: carousel.id }, data: { active: true } }),
    );
    await hiddenWhile(
      () => prisma.product.update({ where: { id: seed.cement.id }, data: { active: false } }),
      () => prisma.product.update({ where: { id: seed.cement.id }, data: { active: true } }),
    );
    await hiddenWhile(
      () => prisma.supplier.update({ where: { id: seed.supplierA.id }, data: { status: "suspended" } }),
      () => prisma.supplier.update({ where: { id: seed.supplierA.id }, data: { status: "verified" } }),
    );
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).status).toBe("booked");
  });

  it("pins first-place products of a category on its pages, its groups' and subgroups'", async () => {
    const pinned = await spot("categoryPinned", "building");
    const banner = await spot("categoryBanner", "building");
    const pin = await bookingOf(pinned.id, { productId: seed.cement.id });
    const ad = await bookingOf(banner.id, { campaignId: campaign.id });
    for (const nodeId of ["building", "cement", "cements"]) {
      const body = await catalog(nodeId);
      expect([nodeId, body.pinned]).toEqual([nodeId, [{ bookingId: pin.id, productId: seed.cement.id }]]);
      expect(body.banners.map((b: { bookingId: string }) => b.bookingId)).toEqual([ad.id]);
    }
    expect(await catalog("floors")).toEqual({ banners: [], pinned: [] });
    await http().get("/v1/sponsored/catalog/nope?city=dushanbe").expect(404);
    await prisma.product.update({ where: { id: seed.cement.id }, data: { active: false } });
    expect(await catalog("cements")).toEqual({ banners: [], pinned: [] });
  });

  it("lists deals this week with booked products first, each once", async () => {
    const blocks = await prisma.product.create({
      data: { supplierId: seed.supplierA.id, subgroupId: "cements", unitId: "bag", specs: {}, name: t("Gas block"), attributes: t(""), price: 11, stock: 100 },
    });
    await campaignOn(seed.supplierA.id, [blocks.id], addDays(today, 5));
    await campaignOn(seed.supplierB.id, [seed.rebar.id], addDays(today, 3));
    const deals = await spot("homeDeals");
    const booked = await bookingOf(deals.id, { productId: seed.cement.id });
    const body = await home();
    expect(body.deals.map((d: { bookingId: string | null; product: { id: string } }) => [d.bookingId, d.product.id])).toEqual([
      [booked.id, seed.cement.id],
      [null, seed.rebar.id],
      [null, blocks.id],
    ]);
    expect(body.deals[0].product.deal).toMatchObject({ campaignId: campaign.id, percent: 10 });
    expect((await home("kulob")).deals).toEqual([]);
  });

  it("never shows or counts a booking that waits for its payment or wasn't paid", async () => {
    const carousel = await spot("homeCarousel");
    const booking = await bookingOf(carousel.id, { campaignId: campaign.id });
    for (const status of ["waiting", "unpaid"] as const) {
      await prisma.booking.update({ where: { id: booking.id }, data: { status } });
      expect((await home()).carousel).toEqual([]);
      await http().post(`/v1/sponsored/${booking.id}/click`).expect(204);
    }
    expect(await prisma.bookingStat.count()).toBe(0);
  });

  it("counts views and clicks per booking per day, ignoring bookings not showing", async () => {
    const carousel = await spot("homeCarousel");
    const shown = await bookingOf(carousel.id, { campaignId: campaign.id });
    const cancelled = await bookingOf(carousel.id, { campaignId: campaign.id });
    await prisma.booking.update({ where: { id: cancelled.id }, data: { status: "cancelled" } });
    for (let i = 0; i < 2; i++) await http().post("/v1/sponsored/views").send({ bookingIds: [shown.id, shown.id, cancelled.id, "nope"] }).expect(204);
    await http().post(`/v1/sponsored/${shown.id}/click`).expect(204);
    await http().post("/v1/sponsored/nope/click").expect(204);
    expect(await prisma.bookingStat.findMany({ select: { bookingId: true, day: true, views: true, clicks: true } })).toEqual([
      { bookingId: shown.id, day: dateOf(today), views: 2, clicks: 1 },
    ]);
    await http().post("/v1/sponsored/views").send({ bookingIds: [] }).expect(422);
  });
});
