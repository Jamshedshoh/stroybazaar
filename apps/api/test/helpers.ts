import { prisma } from "@stroybazaar/db";
import { signAccessToken } from "@stroybazaar/server";
import request from "supertest";
import { createApp } from "../src/app";
import { seedCatalog } from "./catalog-helpers";
export const app = createApp({ demoEndpoints: true, commissionRate: 0.02 });
export const http = () => request(app);

export async function resetDatabase() {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(
    `TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`,
  );
}

const t = (en: string) => ({ en, ru: `${en} (ru)`, tj: `${en} (tj)` });

/**
 * The fixture catalog, two verified suppliers with staff accounts (users linked to a supplier), one
 * pending supplier, and a buyer. Supplier A sells cement by the bag; supplier B sells rebar, by the
 * tonne, in the building materials' catch-all subgroup.
 */
export async function seedMarketplace() {
  await seedCatalog();

  const supplierA = await prisma.supplier.create({
    data: { name: "Cement Yard", status: "verified", location: t("Khujand"), phones: ["+992 1"], languages: ["ru"] },
  });
  const supplierB = await prisma.supplier.create({
    data: {
      name: "Metal Base",
      status: "verified",
      location: t("Khujand"),
      phones: ["+992 2"],
      languages: ["tj"],
      cities: ["dushanbe", "khujand"],
    },
  });
  const pending = await prisma.supplier.create({
    data: { name: "New Shop", status: "pending", location: t("Khujand"), phones: ["+992 3"], languages: ["ru"] },
  });

  const cement = await prisma.product.create({
    data: {
      supplierId: supplierA.id,
      subgroupId: "cements",
      unitId: "bag",
      specs: { grade: "m400" },
      name: { en: "Portland cement M400", ru: "Портландцемент М400", tj: "Семент М400" },
      attributes: t("M400"),
      price: 78,
      stock: 1000,
      wholesaleTiers: { create: [{ minQty: 100, pricePerUnit: 72 }, { minQty: 500, pricePerUnit: 68 }] },
    },
  });
  const rebar = await prisma.product.create({
    data: {
      supplierId: supplierB.id,
      subgroupId: "other-building",
      classNote: "Rebar 12 mm",
      unitId: "t",
      name: t("Rebar 12 mm"),
      attributes: t("12 mm"),
      price: 9800,
      stock: 5,
    },
  });

  const staffA = await prisma.user.create({ data: { phone: "+992900000001", memberships: { create: { supplierId: supplierA.id } } } });
  const staffB = await prisma.user.create({ data: { phone: "+992900000002", memberships: { create: { supplierId: supplierB.id } } } });
  const staffPending = await prisma.user.create({
    data: { phone: "+992900000003", memberships: { create: { supplierId: pending.id } } },
  });
  const admin = await prisma.user.create({ data: { phone: "+992900000009", role: "admin" } });
  // Staff of both A and B; A was joined first.
  const staffAB = await prisma.user.create({ data: { phone: "+992900000004" } });
  await prisma.staffMembership.create({ data: { userId: staffAB.id, supplierId: supplierA.id, createdAt: new Date("2026-01-01") } });
  await prisma.staffMembership.create({ data: { userId: staffAB.id, supplierId: supplierB.id, createdAt: new Date("2026-02-01") } });

  return {
    supplierA,
    supplierB,
    pending,
    cement,
    rebar,
    adminId: admin.id,
    tokens: {
      supplierA: await tokenFor(staffA.id),
      supplierB: await tokenFor(staffB.id),
      pending: await tokenFor(staffPending.id),
      supplierAB: await tokenFor(staffAB.id),
      admin: await tokenFor(admin.id),
      buyer: await buyerToken("+992925550101"),
      otherBuyer: await buyerToken("+992925550102"),
    },
  };
}

export async function tokenFor(userId: string) {
  return (await signAccessToken(userId)).token;
}

/** A buyer account and its token, as auth-api would create on first sign-in. */
export async function buyerToken(phone: string) {
  const user = await prisma.user.upsert({ where: { phone }, update: {}, create: { phone } });
  return tokenFor(user.id);
}

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

export const nextWeek = () => new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
