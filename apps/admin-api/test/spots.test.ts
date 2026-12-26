import { prisma } from "@stroybazaar/db";
import { signAccessToken } from "@stroybazaar/server";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { seedCatalog } from "./catalog-helpers";

const app = createApp();
const http = () => request(app);

let admin: { Authorization: string };
const post = (body: object) => http().post("/v1/spots").set(admin).send(body);

beforeEach(async () => {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((x) => `"${x.tablename}"`).join(", ")} CASCADE`);
  await seedCatalog();
  const a = await prisma.user.create({ data: { phone: "+992900000009", role: "admin", phoneVerifiedAt: new Date() } });
  admin = { Authorization: `Bearer ${(await signAccessToken(a.id)).token}` };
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
    const body = { flags: [{ key: "spots", mode: "all", supplierIds: [] }], maxDiscountPercent: 50, campaignsNeedApproval: true };
    await http().put("/v1/settings/promotion").set(admin).send(body).expect(200);
    const flags = (await http().get("/v1/settings/promotion").set(admin).expect(200)).body.flags as { key: string; mode: string }[];
    expect(flags.find((f) => f.key === "spots")?.mode).toBe("all");
  });
});
