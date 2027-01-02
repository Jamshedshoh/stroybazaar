import { prisma } from "@stroybazaar/db";
import { signAccessToken } from "@stroybazaar/server";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";

const app = createApp();
const t = (en: string) => ({ en, ru: en, tj: en });
const NEW = "+992900000077";

let supplierId: string;
let otherId: string;
let master: { id: string; token: string };
let worker: { id: string; token: string };
let stranger: { id: string; token: string };

const person = async (phone: string, memberships: { supplierId: string; isMaster?: boolean; name?: string }[], name?: string) => {
  const { id } = await prisma.user.create({ data: { phone, name, memberships: { create: memberships } } });
  return { id, token: (await signAccessToken(id)).token };
};
const as = (who: { token: string }) => {
  const send = (method: "get" | "post" | "patch" | "delete") => (path: string, body?: object) =>
    request(app)[method](`/v1${path}`).set({ Authorization: `Bearer ${who.token}` }).send(body);
  return { get: send("get"), post: send("post"), patch: send("patch"), delete: send("delete") };
};
const link = (userId: string, id = supplierId) => prisma.staffMembership.findUnique({ where: { userId_supplierId: { userId, supplierId: id } } });

beforeEach(async () => {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((x) => `"${x.tablename}"`).join(", ")} CASCADE`);
  const data = { location: t("K"), phones: [], languages: ["ru" as const], status: "verified" as const };
  supplierId = (await prisma.supplier.create({ data: { ...data, name: "Mine" } })).id;
  otherId = (await prisma.supplier.create({ data: { ...data, name: "Other" } })).id;
  master = await person("+992900000001", [{ supplierId, isMaster: true, name: "Owner" }]);
  worker = await person("+992900000002", [{ supplierId, name: "Worker" }]);
  stranger = await person("+992900000003", [{ supplierId: otherId, isMaster: true }]);
});

describe("a supplier's masters", () => {
  it("are told they are one, and staff that they aren't", async () => {
    expect((await as(master).get("/me").expect(200)).body.supplier.isMaster).toBe(true);
    expect((await as(worker).get("/me").expect(200)).body.supplier.isMaster).toBe(false);
  });

  it("see their staff, and only theirs", async () => {
    const { body } = await as(master).get("/staff").expect(200);
    expect(body).toMatchObject([
      { userId: master.id, phone: "+992900000001", name: "Owner", isMaster: true, isYou: true },
      { userId: worker.id, phone: "+992900000002", name: "Worker", isMaster: false, isYou: false },
    ]);
  });

  it("add a colleague, who can work at once but can't manage staff", async () => {
    const { body } = await as(master).post("/staff", { phone: NEW, name: " Rustam " }).expect(201);
    expect(body).toMatchObject({ phone: NEW, name: "Rustam", isMaster: false, unconfirmed: false });
    const added = { token: (await signAccessToken(body.userId)).token };
    await as(added).get("/dashboard").expect(200);
    await as(added).get("/staff").expect(403);
    expect((await as(master).post("/staff", { phone: NEW, name: "Again" }).expect(409)).body.code).toBe("ALREADY_STAFF");
  });

  it("neither see nor change the name of an account that exists", async () => {
    const buyer = await person(NEW, [], "Private Name");
    const { body } = await as(master).post("/staff", { phone: NEW, name: "Driver Ali" }).expect(201);
    expect(JSON.stringify(body)).not.toContain("Private Name");
    expect(await prisma.user.findUniqueOrThrow({ where: { id: buyer.id } })).toMatchObject({ name: "Private Name" });
    await prisma.staffMembership.updateMany({ where: { userId: buyer.id }, data: { name: null } });
    expect(JSON.stringify((await as(master).get("/staff").expect(200)).body)).not.toContain("Private Name");
  });

  it("are warned about an account whose number was never confirmed", async () => {
    const buyer = await person(NEW, []);
    await prisma.user.update({ where: { id: buyer.id }, data: { passwordHash: "x" } });
    expect((await as(master).post("/staff", { phone: NEW, name: "Ali" }).expect(201)).body.unconfirmed).toBe(true);
    await prisma.user.update({ where: { id: buyer.id }, data: { phoneVerifiedAt: new Date() } });
    expect((await as(master).get("/staff").expect(200)).body.at(-1).unconfirmed).toBe(false);
  });

  it("can't add a number that can't sign in, or nobody's name", async () => {
    expect((await as(master).post("/staff", { phone: "+79161234567", name: "Ivan" }).expect(403)).body.code).toBe("COUNTRY_NOT_ALLOWED");
    await as(master).post("/staff", { phone: NEW, name: " " }).expect(422);
    expect(await prisma.user.count({ where: { phone: { in: ["+79161234567", NEW] } } })).toBe(0);
  });

  it("remove a colleague, who loses access at once", async () => {
    await as(master).delete(`/staff/${worker.id}`).expect(204);
    expect((await as(worker).get("/dashboard").expect(403)).body.code).toBe("NO_SUPPLIER");
    expect(await prisma.user.count({ where: { id: worker.id } })).toBe(1);
  });

  it("make another master, and can then leave", async () => {
    expect((await as(master).patch(`/staff/${worker.id}`, { isMaster: true }).expect(200)).body.isMaster).toBe(true);
    await as(master).delete(`/staff/${master.id}`).expect(204);
    await as(worker).get("/staff").expect(200);
  });

  it("are never all gone", async () => {
    expect((await as(master).delete(`/staff/${master.id}`).expect(409)).body.code).toBe("LAST_MASTER");
    expect((await as(master).patch(`/staff/${master.id}`, { isMaster: false }).expect(409)).body.code).toBe("LAST_MASTER");
    await as(master).patch(`/staff/${worker.id}`, { isMaster: true }).expect(200);
    // Both step down at the same moment, a few times over.
    for (let i = 0; i < 5; i++) {
      const results = await Promise.all([as(master).patch(`/staff/${master.id}`, { isMaster: false }), as(worker).patch(`/staff/${worker.id}`, { isMaster: false })]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      await prisma.staffMembership.updateMany({ where: { supplierId }, data: { isMaster: true } });
    }
    // Each removes the other: the one removed first can't remove any more.
    await Promise.all([as(master).delete(`/staff/${worker.id}`), as(worker).delete(`/staff/${master.id}`)]);
    expect(await prisma.staffMembership.count({ where: { supplierId, isMaster: true } })).toBe(1);
  });
});

describe("everyone else", () => {
  it("can't manage staff", async () => {
    for (const call of [
      as(worker).get("/staff"),
      as(worker).post("/staff", { phone: NEW, name: "Ali" }),
      as(worker).patch(`/staff/${worker.id}`, { isMaster: true }),
      as(worker).delete(`/staff/${master.id}`),
    ])
      expect((await call.expect(403)).body.code).toBe("NOT_MASTER");
    expect(await prisma.user.count({ where: { phone: NEW } })).toBe(0);
    expect(await link(worker.id)).toMatchObject({ isMaster: false });
  });

  it("can't touch another supplier's staff, as its master either", async () => {
    await as(stranger).delete(`/staff/${worker.id}`).expect(404);
    await as(stranger).patch(`/staff/${worker.id}`, { isMaster: true }).expect(404);
    // Master of one supplier, plain staff of the other.
    await prisma.staffMembership.create({ data: { userId: stranger.id, supplierId } });
    await request(app).get("/v1/staff").set({ Authorization: `Bearer ${stranger.token}`, "X-Supplier-Id": supplierId }).expect(403);
    await request(app).get("/v1/staff").set({ Authorization: `Bearer ${stranger.token}`, "X-Supplier-Id": otherId }).expect(200);
  });
});
