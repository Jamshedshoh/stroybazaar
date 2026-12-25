import { prisma } from "@stroybazaar/db";
import { signAccessToken } from "@stroybazaar/server";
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
    expect(start.body).toMatchObject({ maxDiscountPercent: 50, campaignsNeedApproval: true });
    expect(start.body.flags.map((f: { key: string; mode: string }) => [f.key, f.mode])).toEqual([
      ["campaigns", "off"],
      ["deal.percent", "off"],
      ["deal.fixedPrice", "off"],
    ]);

    const body = {
      flags: [
        { key: "campaigns", mode: "chosen", supplierIds: [A.id, P.id] },
        { key: "deal.percent", mode: "all", supplierIds: [] },
        { key: "deal.fixedPrice", mode: "off", supplierIds: [] },
      ],
      maxDiscountPercent: 30,
      campaignsNeedApproval: false,
    };
    const saved = await http().put("/v1/settings/promotion").set(admin).send(body).expect(200);
    expect(saved.body).toMatchObject({ maxDiscountPercent: 30, campaignsNeedApproval: false });
    expect(saved.body.flags[0].suppliers.map((s: { id: string }) => s.id).sort()).toEqual([A.id, P.id].sort());
    expect((await http().get("/v1/settings/promotion").set(admin).expect(200)).body).toEqual(saved.body);

    const unknown = { ...body, flags: [{ key: "campaigns", mode: "chosen", supplierIds: ["nobody"] }] };
    expect((await http().put("/v1/settings/promotion").set(admin).send(unknown).expect(422)).body.code).toBe("UNKNOWN_SUPPLIER");
    for (const maxDiscountPercent of [0, 95]) await http().put("/v1/settings/promotion").set(admin).send({ ...body, maxDiscountPercent }).expect(422);
    await http().get("/v1/settings/promotion").set(buyer).expect(403);
  });
});
