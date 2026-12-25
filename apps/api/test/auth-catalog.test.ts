import { prisma } from "@stroybazaar/db";
import { signAccessToken, signSetupToken } from "@stroybazaar/server";
import { SignJWT } from "jose";
import { beforeEach, describe, expect, it } from "vitest";
import { seedCatalog } from "./catalog-helpers";
import { bearer, http, resetDatabase, seedMarketplace } from "./helpers";

let world: Awaited<ReturnType<typeof seedMarketplace>>;

beforeEach(async () => {
  await resetDatabase();
  world = await seedMarketplace();
  await seedCatalog();
});

describe("me", () => {
  it("shows the signed-in user", async () => {
    const me = await http().get("/v1/me").set(bearer(world.tokens.buyer)).expect(200);
    expect(me.body).toMatchObject({ phone: "+992925550101", email: null, role: "buyer", language: "ru", name: null, supplierIds: [] });
  });

  it("no longer signs in: that is auth-api", async () => {
    await http().post("/v1/auth/otp/request").send({ phone: "+992925559999" }).expect(404);
  });

  it("requires a valid token", async () => {
    await http().get("/v1/me").expect(401);
    const res = await http().get("/v1/me").set(bearer("not-a-jwt")).expect(401);
    expect(res.body).toEqual({ code: "UNAUTHORIZED", message: "Missing or invalid token." });
  });

  it("updates the profile", async () => {
    const res = await http()
      .patch("/v1/me")
      .set(bearer(world.tokens.buyer))
      .send({ name: "A. Rahimov", language: "tj" })
      .expect(200);
    expect(res.body).toMatchObject({ name: "A. Rahimov", language: "tj" });
  });
});

describe("token versions", () => {
  const buyerId = async () => (await prisma.user.findUniqueOrThrow({ where: { phone: "+992925550101" } })).id;

  it("old tokens without tv keep working while the version is 0", async () => {
    const secret = new TextEncoder().encode(process.env.JWT_SECRET ?? "dev-only-insecure-jwt-secret-change-me");
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(await buyerId())
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(secret);
    await http().get("/v1/me").set(bearer(token)).expect(200);
  });

  it("a bumped version refuses old tokens", async () => {
    const id = await buyerId();
    const { token: old } = await signAccessToken(id, 0);
    await prisma.user.update({ where: { id }, data: { tokenVersion: 1 } });
    await http().get("/v1/me").set(bearer(old)).expect(401);
    const { token: fresh } = await signAccessToken(id, 1);
    await http().get("/v1/me").set(bearer(fresh)).expect(200);
  });

  it("a setup token is not a session", async () => {
    const { token } = await signSetupToken(await buyerId(), "buyer");
    await http().get("/v1/me").set(bearer(token)).expect(401);
  });
});

describe("catalog", () => {
  it("lists categories in order", async () => {
    const res = await http().get("/v1/categories").expect(200);
    expect(res.body.map((c: { id: string }) => c.id)).toEqual(["cement", "rebar"]);
    expect(res.body[0]).toEqual({ id: "cement", name: expect.objectContaining({ en: "Cement" }), icon: "layers" });
  });

  it("filters and searches products across languages, case-insensitively", async () => {
    const byCategory = await http().get("/v1/products?categoryId=rebar").expect(200);
    expect(byCategory.body).toHaveLength(1);

    const cyrillic = await http().get(`/v1/products?search=${encodeURIComponent("портланд")}`).expect(200);
    expect(cyrillic.body.map((p: { id: string }) => p.id)).toEqual([world.cement.id]);

    const product = cyrillic.body[0];
    expect(product.wholesaleTiers).toEqual([
      { minQty: 100, pricePerUnit: 72 },
      { minQty: 500, pricePerUnit: 68 },
    ]);
    expect(product).toMatchObject({ price: 78, stock: 1000, image: null });
  });

  it("hides products of suspended suppliers", async () => {
    await prisma.supplier.update({ where: { id: world.supplierA.id }, data: { status: "suspended" } });
    const list = await http().get("/v1/products").expect(200);
    expect(list.body.map((p: { id: string }) => p.id)).toEqual([world.rebar.id]);
    await http().get(`/v1/products/${world.cement.id}`).expect(404);
  });

  it("lists suppliers verified first", async () => {
    const res = await http().get("/v1/suppliers").expect(200);
    expect(res.body.map((s: { verified: boolean }) => s.verified)).toEqual([true, true, false]);
    expect(res.body[0].joinedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("lets suppliers manage only their own products", async () => {
    const product = {
      productTypeId: "hex-bolt",
      unitId: "piece",
      specs: { material: "steel", thickness: 10 },
      name: { en: "Bolt M10", ru: "Болт M10", tj: "Болт M10" },
      attributes: { en: "10 mm", ru: "10 мм", tj: "10 мм" },
      price: 9900,
      stock: 12,
      wholesaleTiers: [{ minQty: 5, pricePerUnit: 9600 }],
    };
    const created = await http().post("/v1/products").set(bearer(world.tokens.supplierB)).send(product).expect(201);
    expect(created.body).toMatchObject({ supplierId: world.supplierB.id, price: 9900 });

    await http()
      .patch(`/v1/products/${created.body.id}`)
      .set(bearer(world.tokens.supplierA))
      .send({ price: 1 })
      .expect(403);
    const notStaff = await http().post("/v1/products").set(bearer(world.tokens.buyer)).send(product).expect(403);
    expect(notStaff.body.code).toBe("NO_SUPPLIER");

    const updated = await http()
      .patch(`/v1/products/${created.body.id}`)
      .set(bearer(world.tokens.supplierB))
      .send({ stock: 3, wholesaleTiers: [] })
      .expect(200);
    expect(updated.body).toMatchObject({ stock: 3, wholesaleTiers: [] });

    await http().patch(`/v1/products/${created.body.id}`).set(bearer(world.tokens.supplierB)).send({ active: false }).expect(200);
    const mine = await http().get("/v1/me/products").set(bearer(world.tokens.supplierB)).expect(200);
    expect(mine.body.map((p: { id: string; active: boolean }) => [p.id, p.active])).toEqual([
      [created.body.id, false],
      [world.rebar.id, true],
    ]);
    const catalog = await http().get("/v1/products?categoryId=rebar").expect(200);
    expect(catalog.body.map((p: { id: string }) => p.id)).toEqual([world.rebar.id]);
  });

  it("rejects unknown product types", async () => {
    const res = await http()
      .patch(`/v1/products/${world.cement.id}`)
      .set(bearer(world.tokens.supplierA))
      .send({ productTypeId: "nope", unitId: "bag" })
      .expect(422);
    expect(res.body.code).toBe("UNKNOWN_PRODUCT_TYPE");
  });
});
