import { prisma } from "@stroybazaar/db";
import { saveFeatureFlags, signAccessToken } from "@stroybazaar/server";
import { addDays, tajikToday } from "@stroybazaar/shared";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";

const app = createApp();
const http = () => request(app);
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const t = (en: string) => ({ en, ru: `${en} ru`, tj: `${en} tj` });

let admin: { Authorization: string };
let buyer: { Authorization: string };
let A: { id: string };
let P: { id: string };

beforeEach(async () => {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((x) => `"${x.tablename}"`).join(", ")} CASCADE`);
  const a = await prisma.user.create({ data: { phone: "+992900000009", role: "admin", phoneVerifiedAt: new Date() } });
  const b = await prisma.user.create({ data: { phone: "+992925550101", phoneVerifiedAt: new Date() } });
  admin = bearer((await signAccessToken(a.id)).token);
  buyer = bearer((await signAccessToken(b.id)).token);
  const supplier = (name: string, status: "verified" | "pending") =>
    prisma.supplier.create({ data: { name, status, location: t("Town"), phones: [], languages: ["ru"] } });
  A = await supplier("Verified Yard", "verified");
  P = await supplier("New Yard", "pending");
});

describe("promotion settings", () => {
  it("promotion switches start off, and admins save modes, chosen suppliers and limits", async () => {
    const start = await http().get("/v1/settings/promotion").set(admin).expect(200);
    expect(start.body).toMatchObject({ maxDiscountPercent: 50 });
    expect(start.body).not.toHaveProperty("campaignsNeedApproval");
    expect(start.body.flags.map((f: { key: string; mode: string }) => [f.key, f.mode])).toEqual([
      ["campaigns", "off"],
      ["deal.percent", "off"],
      ["deal.fixedPrice", "off"],
      ["spots", "off"],
      ["delivery", "off"],
    ]);

    const body = {
      flags: [
        { key: "campaigns", mode: "chosen", supplierIds: [A.id, P.id] },
        { key: "deal.percent", mode: "all", supplierIds: [] },
        { key: "deal.fixedPrice", mode: "off", supplierIds: [] },
      ],
      maxDiscountPercent: 30,
    };
    const saved = await http().put("/v1/settings/promotion").set(admin).send(body).expect(200);
    expect(saved.body).toMatchObject({ maxDiscountPercent: 30 });
    expect(saved.body.flags[0].suppliers.map((s: { id: string }) => s.id).sort()).toEqual([A.id, P.id].sort());
    expect((await http().get("/v1/settings/promotion").set(admin).expect(200)).body).toEqual(saved.body);

    const unknown = { ...body, flags: [{ key: "campaigns", mode: "chosen", supplierIds: ["nobody"] }] };
    expect((await http().put("/v1/settings/promotion").set(admin).send(unknown).expect(422)).body.code).toBe("UNKNOWN_SUPPLIER");
    for (const maxDiscountPercent of [0, 95]) await http().put("/v1/settings/promotion").set(admin).send({ ...body, maxDiscountPercent }).expect(422);
    await http().get("/v1/settings/promotion").set(buyer).expect(403);
  });

  it("a switch saved without the discount limit leaves the limit, who changed it and the other switches alone", async () => {
    const before = await http().put("/v1/settings/promotion").set(admin).send({ flags: [{ key: "spots", mode: "all", supplierIds: [] }], maxDiscountPercent: 30 }).expect(200);
    const saved = await http().put("/v1/settings/promotion").set(admin).send({ flags: [{ key: "delivery", mode: "chosen", supplierIds: [A.id] }] }).expect(200);
    const { maxDiscountPercent, updatedAt, updatedBy } = before.body;
    expect(saved.body).toMatchObject({ maxDiscountPercent, updatedAt, updatedBy });
    const mode = (key: string) => saved.body.flags.find((f: { key: string }) => f.key === key).mode;
    expect([mode("delivery"), mode("spots")]).toEqual(["chosen", "all"]);
  });
});

describe("campaigns", () => {
  const today = tajikToday();
  /** A percent campaign of the verified supplier A, which has every feature. */
  async function seedCampaign(data: { startsOn: string; endsOn: string }) {
    const product = await prisma.product.create({
      data: { supplierId: A.id, name: t("Cement"), attributes: t(""), price: 78, specs: {} },
    });
    return prisma.campaign.create({
      data: {
        supplierId: A.id,
        title: t("Winter sale"),
        kind: "percent",
        percent: 15,
        status: "active",
        startsOn: new Date(data.startsOn),
        endsOn: new Date(data.endsOn),
        products: { create: [{ productId: product.id }] },
      },
    });
  }

  beforeEach(async () => {
    const adminUser = await prisma.user.findFirstOrThrow({ where: { role: "admin" } });
    await saveFeatureFlags(
      [
        { key: "campaigns", mode: "all", supplierIds: [] },
        { key: "deal.percent", mode: "all", supplierIds: [] },
      ],
      adminUser.id,
    );
  });

  it("lists each campaign's state; there is nothing to approve or reject", async () => {
    const running = await seedCampaign({ startsOn: today, endsOn: today });
    const scheduled = await seedCampaign({ startsOn: addDays(today, 2), endsOn: addDays(today, 3) });
    const ended = await seedCampaign({ startsOn: addDays(today, -3), endsOn: addDays(today, -1) });
    const all = await http().get("/v1/campaigns").set(admin).expect(200);
    expect(all.body.map((c: { id: string; state: string }) => [c.id, c.state]).sort()).toEqual(
      [[running.id, "running"], [scheduled.id, "scheduled"], [ended.id, "ended"]].sort(),
    );
    expect(all.body[0]).toMatchObject({ supplier: { id: A.id, name: "Verified Yard" } });
    expect(all.body[0]).not.toHaveProperty("reviewNote");
    expect((await http().get("/v1/campaigns?status=scheduled").set(admin).expect(200)).body.map((c: { id: string }) => c.id)).toEqual([scheduled.id]);
    await http().get("/v1/campaigns?status=pending").set(admin).expect(422);

    for (const action of ["approve", "reject"]) {
      await http().post(`/v1/campaigns/${scheduled.id}/${action}`).set(admin).send({ note: "Prices look raised" }).expect(404);
    }
    await http().get("/v1/campaigns").set(buyer).expect(403);
  });
});
