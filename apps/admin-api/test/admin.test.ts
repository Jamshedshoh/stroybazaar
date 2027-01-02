import SwaggerParser from "@apidevtools/swagger-parser";
import { prisma } from "@stroybazaar/db";
import { signAccessToken } from "@stroybazaar/server";
import type { OpenAPI } from "openapi-types";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";

const app = createApp();
const http = () => request(app);
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const t = (en: string) => ({ en, ru: en, tj: en });

let adminToken: string;
let buyerToken: string;
let adminId: string;

beforeEach(async () => {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((x) => `"${x.tablename}"`).join(", ")} CASCADE`);

  const admin = await prisma.user.create({ data: { phone: "+992900000009", role: "admin", phoneVerifiedAt: new Date() } });
  const buyer = await prisma.user.create({ data: { phone: "+992925550101", phoneVerifiedAt: new Date() } });
  adminId = admin.id;
  adminToken = (await signAccessToken(admin.id)).token;
  buyerToken = (await signAccessToken(buyer.id)).token;
});

describe("admin-api", () => {
  it("serves a valid OpenAPI document", async () => {
    const res = await http().get("/openapi.json").expect(200);
    await expect(SwaggerParser.validate(structuredClone(res.body) as OpenAPI.Document)).resolves.toBeTruthy();
    expect(Object.keys(res.body.paths)).toEqual(
      expect.arrayContaining([
        "/stats",
        "/suppliers",
        "/suppliers/{supplierId}/status",
        "/suppliers/{supplierId}/staff",
        "/suppliers/{supplierId}/staff/{userId}",
        "/users/{userId}",
      ]),
    );
    // The platform takes no commission on sales.
    expect(Object.keys(res.body.paths)).not.toContain("/commissions");
  });

  it("is admin-only", async () => {
    await http().get("/v1/suppliers").expect(401);
    const res = await http().get("/v1/suppliers").set(bearer(buyerToken)).expect(403);
    expect(res.body.code).toBe("FORBIDDEN");
  });

  it("onboards, verifies and staffs a supplier", async () => {
    const created = await http()
      .post("/v1/suppliers")
      .set(bearer(adminToken))
      .send({ name: "Cement Yard", location: t("Khujand"), phones: ["+992 92 555 0101"], languages: ["ru"], cities: ["khujand"] })
      .expect(201);
    expect(created.body).toMatchObject({ status: "pending", productCount: 0 });

    const verified = await http()
      .patch(`/v1/suppliers/${created.body.id}/status`)
      .set(bearer(adminToken))
      .send({ status: "verified" })
      .expect(200);
    expect(verified.body.status).toBe("verified");

    const list = await http().get("/v1/suppliers?status=verified").set(bearer(adminToken)).expect(200);
    expect(list.body).toMatchObject({ total: 1, page: 1, pageSize: 20 });

    // Roles are only buyer or moderator; staff status is the supplier link, managed on the supplier page.
    const buyer = await prisma.user.findUniqueOrThrow({ where: { phone: "+992925550101" } });
    const noSupplierRole = await http().patch(`/v1/users/${buyer.id}`).set(bearer(adminToken)).send({ role: "supplier" }).expect(422);
    expect(noSupplierRole.body.code).toBe("VALIDATION_ERROR");
    const promoted = await http().patch(`/v1/users/${buyer.id}`).set(bearer(adminToken)).send({ role: "admin" }).expect(200);
    expect(promoted.body).toMatchObject({ role: "admin", suppliers: [] });
    await http().patch(`/v1/users/${buyer.id}`).set(bearer(adminToken)).send({ role: "buyer" }).expect(200);

    await prisma.staffMembership.create({ data: { userId: buyer.id, supplierId: created.body.id } });
    // Users are multirole: staff can also be moderators.
    const staffModerator = await http().patch(`/v1/users/${buyer.id}`).set(bearer(adminToken)).send({ role: "admin" }).expect(200);
    expect(staffModerator.body).toMatchObject({ role: "admin", suppliers: [{ id: created.body.id }] });
  });

  it("sets a supplier's cities", async () => {
    const body = { name: "Pamir Build", location: t("Khorog"), phones: ["+992 92 555 0404"], languages: ["tj"] };
    await http().post("/v1/suppliers").set(bearer(adminToken)).send(body).expect(422);
    const created = await http()
      .post("/v1/suppliers")
      .set(bearer(adminToken))
      .send({ ...body, cities: ["khorog"] })
      .expect(201);
    expect(created.body.cities).toEqual(["khorog"]);

    const url = `/v1/suppliers/${created.body.id}`;
    const updated = await http().patch(url).set(bearer(adminToken)).send({ cities: ["khorog", "dushanbe"] }).expect(200);
    expect(updated.body.cities).toEqual(["khorog", "dushanbe"]);
    await http().patch(url).set(bearer(adminToken)).send({ cities: [] }).expect(422);
    const list = await http().get("/v1/suppliers").set(bearer(adminToken)).expect(200);
    expect(list.body.items[0].cities).toEqual(["khorog", "dushanbe"]);
  });

  it("manages a supplier's staff logins", async () => {
    const data = { location: t("K"), phones: [], languages: ["ru" as const] };
    const supplier = await prisma.supplier.create({ data: { ...data, name: "Mine" } });
    const other = await prisma.supplier.create({ data: { ...data, name: "Other" } });
    const staffUrl = `/v1/suppliers/${supplier.id}/staff`;

    // A number that has never logged in gets a new staff account.
    const created = await http()
      .post(staffUrl)
      .set(bearer(adminToken))
      .send({ phone: "+992900000050", name: "Rustam" })
      .expect(201);
    expect(created.body).toMatchObject({ phone: "+992900000050", name: "Rustam", role: "buyer", suppliers: [{ id: supplier.id, name: "Mine" }] });

    // An existing buyer is linked as staff and stays a buyer; adding again is a no-op.
    const converted = await http().post(staffUrl).set(bearer(adminToken)).send({ phone: "+992925550101" }).expect(201);
    expect(converted.body).toMatchObject({ role: "buyer", suppliers: [{ id: supplier.id }] });
    await http().post(staffUrl).set(bearer(adminToken)).send({ phone: "+992925550101" }).expect(201);

    const list = await http().get(staffUrl).set(bearer(adminToken)).expect(200);
    expect(list.body.map((u: { phone: string }) => u.phone).sort()).toEqual(["+992900000050", "+992925550101"]);

    // A moderator can also be staff, and stays a moderator.
    const moderator = await http().post(staffUrl).set(bearer(adminToken)).send({ phone: "+992900000009" }).expect(201);
    expect(moderator.body).toMatchObject({ role: "admin", suppliers: [{ id: supplier.id }] });
    await http().delete(`${staffUrl}/${moderator.body.id}`).set(bearer(adminToken)).expect(204);
    await http().post(staffUrl).set(bearer(adminToken)).send({ phone: "992900000050" }).expect(422);

    // Removing through the wrong supplier is not found; removing properly only drops the supplier link.
    await http().delete(`/v1/suppliers/${other.id}/staff/${created.body.id}`).set(bearer(adminToken)).expect(404);
    await http().delete(`${staffUrl}/${created.body.id}`).set(bearer(adminToken)).expect(204);
    const after = await prisma.user.findUniqueOrThrow({ where: { id: created.body.id }, include: { memberships: true } });
    expect(after).toMatchObject({ role: "buyer", memberships: [] });
    expect((await http().get(staffUrl).set(bearer(adminToken)).expect(200)).body).toHaveLength(1);

    await http().get("/v1/suppliers/nope/staff").set(bearer(adminToken)).expect(404);
  });

  it("chooses who manages a supplier's staff", async () => {
    const supplier = await prisma.supplier.create({ data: { location: t("K"), phones: [], languages: ["ru"], name: "Mine" } });
    const url = `/v1/suppliers/${supplier.id}/staff`;
    const add = async (phone: string, name?: string) => (await http().post(url).set(bearer(adminToken)).send({ phone, name }).expect(201)).body;
    const known = await prisma.user.create({ data: { phone: "+992900000072", name: "Own name" } });

    // The first one is the master; the others aren't. An account keeps its own name.
    const first = await add("+992900000071", "Owner");
    expect(first).toMatchObject({ isMaster: true, staffName: "Owner" });
    expect(await add("+992900000072", "Sales")).toMatchObject({ isMaster: false, staffName: "Sales", name: "Own name" });
    expect(await add("+992900000072", "Warehouse")).toMatchObject({ isMaster: false, staffName: "Warehouse", name: "Own name" });

    const set = (userId: string, isMaster: boolean) => http().patch(`${url}/${userId}`).set(bearer(adminToken)).send({ isMaster });
    expect((await set(known.id, true).expect(200)).body).toMatchObject({ isMaster: true });
    // Admins may take it from everyone: they can give it back.
    await set(known.id, false).expect(200);
    await set(first.id, false).expect(200);
    expect((await http().get(url).set(bearer(adminToken)).expect(200)).body.map((m: { isMaster: boolean }) => m.isMaster)).toEqual([false, false]);
    await set("nobody", true).expect(404);
  });

  it("refuses to add staff with a number outside Tajikistan", async () => {
    const supplier = await prisma.supplier.create({ data: { location: t("K"), phones: [], languages: ["ru"], name: "Mine" } });
    const res = await http().post(`/v1/suppliers/${supplier.id}/staff`).set(bearer(adminToken)).send({ phone: "+79161234567" }).expect(403);
    expect(res.body).toMatchObject({ code: "COUNTRY_NOT_ALLOWED", details: { country: "ru" } });
    expect(await prisma.user.count({ where: { phone: "+79161234567" } })).toBe(0);
  });

  it("staff can be added from an allowed country", async () => {
    await http().put("/v1/settings/auth").set(bearer(adminToken)).send({ signUpCode: true, signInCode: false, countries: ["tj", "uz"] }).expect(200);
    const supplier = await prisma.supplier.create({ data: { location: t("K"), phones: [], languages: ["ru"], name: "Mine" } });
    await http().post(`/v1/suppliers/${supplier.id}/staff`).set(bearer(adminToken)).send({ phone: "+998901234567" }).expect(201);
    expect(await prisma.user.count({ where: { phone: "+998901234567" } })).toBe(1);
  });

  it("makes one number staff of several suppliers", async () => {
    const data = { location: t("K"), phones: [], languages: ["ru" as const] };
    const mine = await prisma.supplier.create({ data: { ...data, name: "Mine" } });
    const other = await prisma.supplier.create({ data: { ...data, name: "Other" } });
    const add = (supplierId: string) =>
      http().post(`/v1/suppliers/${supplierId}/staff`).set(bearer(adminToken)).send({ phone: "+992900000060" }).expect(201);

    const first = await add(mine.id);
    const second = await add(other.id);
    expect(second.body.id).toBe(first.body.id);
    expect(second.body.suppliers).toEqual([
      { id: mine.id, name: "Mine" },
      { id: other.id, name: "Other" },
    ]);
    const userId: string = first.body.id;
    await prisma.login.create({ data: { userId, app: "supplier" } });

    const found = await http().get(`/v1/users?supplierId=${other.id}`).set(bearer(adminToken)).expect(200);
    expect(found.body.items.map((u: { id: string }) => u.id)).toEqual([userId]);
    const listed = await http().get(`/v1/suppliers/${other.id}/staff`).set(bearer(adminToken)).expect(200);
    expect(listed.body.map((u: { id: string }) => u.id)).toEqual([userId]);

    // Removing from one supplier keeps the other, the account, and its login history.
    await http().delete(`/v1/suppliers/${mine.id}/staff/${userId}`).set(bearer(adminToken)).expect(204);
    const detail = await http().get(`/v1/users/${userId}`).set(bearer(adminToken)).expect(200);
    expect(detail.body.suppliers).toEqual([{ id: other.id, name: "Other" }]);
    expect(detail.body.logins).toHaveLength(1);
    await http().delete(`/v1/suppliers/${mine.id}/staff/${userId}`).set(bearer(adminToken)).expect(404);
    expect((await http().get(`/v1/suppliers/${mine.id}/staff`).set(bearer(adminToken)).expect(200)).body).toEqual([]);
  });

  describe("users", () => {
    type Row = { id: string };
    const ids = (res: { body: { items: Row[] } }) => res.body.items.map((u) => u.id);
    const get = (url: string) => http().get(url).set(bearer(adminToken)).expect(200);
    let supplierId: string;
    let staffId: string;
    let buyerId: string;
    let neverId: string;

    beforeEach(async () => {
      const supplier = await prisma.supplier.create({
        data: { name: "Cement Yard", location: t("K"), phones: [], languages: ["ru"] },
      });
      supplierId = supplier.id;
      buyerId = (await prisma.user.findUniqueOrThrow({ where: { phone: "+992925550101" } })).id;
      const staff = await prisma.user.create({ data: { phone: "+992900000001", memberships: { create: { supplierId } } } });
      staffId = staff.id;
      neverId = (await prisma.user.create({ data: { phone: "+992925550199" } })).id;

      const at = (minutes: number) => new Date(Date.UTC(2026, 11, 1, 12, minutes));
      await prisma.login.createMany({
        data: [
          { userId: buyerId, app: "buyer", createdAt: at(1) },
          { userId: staffId, app: "buyer", createdAt: at(2) },
          { userId: staffId, app: "supplier", createdAt: at(3) },
          { userId: adminId, app: "admin", createdAt: at(0) },
        ],
      });
      await prisma.user.update({ where: { id: buyerId }, data: { lastLoginAt: at(1) } });
      await prisma.user.update({ where: { id: staffId }, data: { lastLoginAt: at(3) } });
      await prisma.user.update({ where: { id: adminId }, data: { lastLoginAt: at(0) } });
      await prisma.order.create({
        data: { buyerId: staffId, supplierId, total: 100, paymentMethod: "cod", city: "khujand", deliveryAddress: "X" },
      });
    });

    it("lists a person whose last login was the drivers' site", async () => {
      await prisma.login.create({ data: { userId: neverId, app: "driver", createdAt: new Date(Date.UTC(2026, 11, 2)) } });
      const res = await get("/v1/users");
      expect(res.status).toBe(200);
      expect(res.body.items.find((u: { id: string }) => u.id === neverId).lastLoginApp).toBe("driver");
    });

    it("lists users with buyer and staff status and their last login", async () => {
      const byLogin = await get("/v1/users?sort=lastLogin");
      expect(ids(byLogin)).toEqual([staffId, buyerId, adminId, neverId]); // never logged in sorts last
      const staff = byLogin.body.items[0];
      expect(staff).toMatchObject({
        isBuyer: true,
        suppliers: [{ id: supplierId, name: "Cement Yard" }],
        lastLoginApp: "supplier",
        lastLoginAt: "2026-12-01T12:03:00.000Z",
      });
      expect(byLogin.body.items[3]).toMatchObject({ isBuyer: false, suppliers: [], lastLoginAt: null, lastLoginApp: null });

      expect(ids(await get("/v1/users?type=staff"))).toEqual([staffId]);
      expect(ids(await get("/v1/users?type=buyer")).sort()).toEqual([buyerId, staffId].sort());
      expect(ids(await get("/v1/users?type=moderator"))).toEqual([adminId]);
      expect(ids(await get(`/v1/users?supplierId=${supplierId}`))).toEqual([staffId]);
      expect(ids(await get("/v1/users"))[0]).toBe(neverId); // newest registered first by default
    });

    it("shows an order's way, and where it is picked up", async () => {
      await prisma.order.create({
        data: { buyerId: neverId, supplierId, total: 5, paymentMethod: "cod", city: "khujand", deliveryAddress: "Home", way: "pickup", pickupAddress: "Market 5" },
      });
      const { items } = (await get("/v1/orders")).body;
      expect(items.map((o: { way: string; deliveryAddress: string }) => [o.way, o.deliveryAddress])).toEqual([["pickup", "Market 5"], ["supplier", "X"]]);
    });

    it("counts buyers by orders and RFQs as well as buyer logins", async () => {
      await prisma.rfq.create({ data: { buyerId: neverId, city: "khujand", deliveryLocation: "X", neededBy: new Date("2027-01-01") } });
      expect(ids(await get("/v1/users?type=buyer")).sort()).toEqual([buyerId, staffId, neverId].sort());
    });

    it("shows a user's login history and activity", async () => {
      const res = await get(`/v1/users/${staffId}`);
      expect(res.body).toMatchObject({ id: staffId, orderCount: 1, rfqCount: 0, isBuyer: true });
      expect(res.body.logins).toEqual([
        { app: "supplier", at: "2026-12-01T12:03:00.000Z" },
        { app: "buyer", at: "2026-12-01T12:02:00.000Z" },
      ]);
      await http().get("/v1/users/nope").set(bearer(adminToken)).expect(404);
    });

    it("keeps a removed staff member's buyer history", async () => {
      await http().delete(`/v1/suppliers/${supplierId}/staff/${staffId}`).set(bearer(adminToken)).expect(204);
      const res = await get(`/v1/users/${staffId}`);
      expect(res.body).toMatchObject({ suppliers: [], isBuyer: true, orderCount: 1 });
      expect(res.body.logins).toHaveLength(2);
    });

    it("is for moderators only", async () => {
      await http().get("/v1/users").set(bearer(buyerToken)).expect(403);
      await http().get(`/v1/users/${staffId}`).set(bearer(buyerToken)).expect(403);
    });
  });

  it("does not let an admin demote themselves", async () => {
    const res = await http().patch(`/v1/users/${adminId}`).set(bearer(adminToken)).send({ role: "buyer" }).expect(403);
    expect(res.body.code).toBe("SELF_DEMOTION");
  });

  it("has retired the flat categories: the catalog tree replaces them", async () => {
    await http().get("/v1/categories").set(bearer(adminToken)).expect(404);
    await http().post("/v1/categories").set(bearer(adminToken)).send({ id: "insulation" }).expect(404);
  });

  it("reports marketplace stats, with no commission", async () => {
    const supplier = await prisma.supplier.create({
      data: { name: "S", status: "verified", location: t("K"), phones: [], languages: ["ru"] },
    });
    const buyer = await prisma.user.findUniqueOrThrow({ where: { phone: "+992925550101" } });
    for (const [status, total] of [["confirmed_receipt", 1000], ["delivered", 500], ["placed", 200]] as const) {
      await prisma.order.create({
        data: { buyerId: buyer.id, supplierId: supplier.id, total, paymentMethod: "cod", status, city: "khujand", deliveryAddress: "X" },
      });
    }

    await http().get("/v1/commissions").set(bearer(adminToken)).expect(404);

    const stats = await http().get("/v1/stats").set(bearer(adminToken)).expect(200);
    expect(stats.body).toEqual({
      activeSuppliers: 1,
      pendingSuppliers: 0,
      rfqsPosted: 0,
      averageQuoteResponseHours: null,
      ordersCompleted: 1,
      confirmedInAppShare: 0.5,
      repeatBuyerRate: 1,
    });

    const orders = await http().get("/v1/orders?status=placed").set(bearer(adminToken)).expect(200);
    expect(orders.body.items).toHaveLength(1);
    expect(orders.body.items[0]).toMatchObject({ buyerPhone: "+992925550101", supplierName: "S" });
    expect(orders.body.items[0]).not.toHaveProperty("commission");
  });
});

describe("sign-in settings", () => {
  it("admin reads default auth settings", async () => {
    const res = await http().get("/v1/settings/auth").set(bearer(adminToken)).expect(200);
    expect(res.body).toMatchObject({ signUpCode: true, signInCode: false, updatedBy: null, unverifiedUsers: 0 });
    // Whether SMS really go out is message-api's to say now (its admin overview).
    expect(res.body).not.toHaveProperty("smsDelivery");
  });

  it("admin saves switches and is recorded", async () => {
    await http().put("/v1/settings/auth").set(bearer(adminToken)).send({ signUpCode: false, signInCode: true }).expect(200);
    const res = await http().get("/v1/settings/auth").set(bearer(adminToken)).expect(200);
    expect(res.body).toMatchObject({ signUpCode: false, signInCode: true, updatedBy: { id: adminId, phone: "+992900000009" } });
    expect(res.body.updatedAt).toEqual(expect.any(String));
  });

  it("the sign-in settings list the allowed countries, Tajikistan always", async () => {
    expect((await http().get("/v1/settings/auth").set(bearer(adminToken)).expect(200)).body.countries).toEqual(["tj"]);
    const saved = await http().put("/v1/settings/auth").set(bearer(adminToken)).send({ signUpCode: true, signInCode: false, countries: ["uz"] }).expect(200);
    expect(saved.body.countries).toEqual(["tj", "uz"]);
  });

  it("saving without countries keeps them", async () => {
    await http().put("/v1/settings/auth").set(bearer(adminToken)).send({ signUpCode: true, signInCode: false, countries: ["tj", "uz"] }).expect(200);
    await http().put("/v1/settings/auth").set(bearer(adminToken)).send({ signUpCode: false, signInCode: true }).expect(200);
    expect((await http().get("/v1/settings/auth").set(bearer(adminToken)).expect(200)).body.countries).toEqual(["tj", "uz"]);
  });

  it("unknown countries are refused", async () => {
    await http().put("/v1/settings/auth").set(bearer(adminToken)).send({ signUpCode: true, signInCode: false, countries: ["xx"] }).expect(422);
  });

  it("an admin can't turn off their own country", async () => {
    await http().put("/v1/settings/auth").set(bearer(adminToken)).send({ signUpCode: true, signInCode: false, countries: ["tj", "uz"] }).expect(200);
    const uzbek = await prisma.user.create({ data: { phone: "+998901234567", role: "admin" } });
    const token = (await signAccessToken(uzbek.id)).token;
    const res = await http().put("/v1/settings/auth").set(bearer(token)).send({ signUpCode: true, signInCode: false, countries: ["tj"] }).expect(409);
    expect(res.body).toMatchObject({ code: "OWN_COUNTRY", details: { country: "uz" } });
    expect((await http().get("/v1/settings/auth").set(bearer(adminToken)).expect(200)).body.countries).toEqual(["tj", "uz"]);
  });

  it("admin reads and changes the catalog switch for empty branches", async () => {
    // No settings row yet: empty branches are shown.
    const before = await http().get("/v1/settings/catalog").set(bearer(adminToken)).expect(200);
    expect(before.body).toEqual({ showEmptyBranches: true, updatedAt: null, updatedBy: null });
    const saved = await http().put("/v1/settings/catalog").set(bearer(adminToken)).send({ showEmptyBranches: false }).expect(200);
    expect(saved.body).toMatchObject({ showEmptyBranches: false, updatedBy: { id: adminId, phone: "+992900000009" } });
    expect((await http().get("/v1/settings/catalog").set(bearer(adminToken)).expect(200)).body).toMatchObject({
      showEmptyBranches: false,
      updatedAt: expect.any(String),
    });
    await http().get("/v1/settings/catalog").set(bearer(buyerToken)).expect(403);
    await http().put("/v1/settings/catalog").set(bearer(buyerToken)).send({ showEmptyBranches: true }).expect(403);
  });

  it("buyer can't read or change auth settings", async () => {
    await http().get("/v1/settings/auth").set(bearer(buyerToken)).expect(403);
    await http().put("/v1/settings/auth").set(bearer(buyerToken)).send({ signUpCode: false, signInCode: false }).expect(403);
  });

  it("user list shows phoneVerified and filters unverified", async () => {
    const unverified = await prisma.user.create({ data: { phone: "+992925550555" } });
    const all = await http().get("/v1/users").set(bearer(adminToken)).expect(200);
    expect(all.body.items.find((u: { id: string }) => u.id === unverified.id).phoneVerified).toBe(false);
    expect(all.body.items.find((u: { id: string }) => u.id === adminId).phoneVerified).toBe(true);
    const filtered = await http().get("/v1/users?phoneVerified=false").set(bearer(adminToken)).expect(200);
    expect(filtered.body.items.map((u: { id: string }) => u.id)).toEqual([unverified.id]);
    const settings = await http().get("/v1/settings/auth").set(bearer(adminToken)).expect(200);
    expect(settings.body.unverifiedUsers).toBe(1);
  });
});
