import { resolve } from "node:path";
import { PrismaClient, type Prisma } from "@prisma/client";
import { importCatalog } from "../src/catalog-import";
import { addDemoData } from "../src/demo-data";
import { addVehicleSizes } from "../src/vehicle-sizes";

const prisma = new PrismaClient();

const t = (en: string, ru: string, tj: string) => ({ en, ru, tj });

const dushanbeTileHouse = {
  name: "Dushanbe Tile House",
  // Verified, so the default city can run the whole quote-request demo.
  status: "verified",
  location: t("Korvon market, Dushanbe", "Рынок Корвон, Душанбе", "Бозори Корвон, Душанбе"),
  cities: ["dushanbe", "tursunzade"],
} satisfies Prisma.SupplierUpdateInput;

async function main() {
  // The catalog first: products sit in its subgroups and are sold in its units. On a database seeded
  // before the catalog, this also gives the old demo products their subgroups and units.
  const { added, legacy } = await importCatalog(prisma, { dir: resolve(import.meta.dirname, "../catalog") });
  console.log("catalog: added", added, "moved in from before the catalog", legacy);
  console.log("vehicle sizes: added", await addVehicleSizes(prisma));

  if ((await prisma.supplier.count()) === 0) {
    await prisma.supplier.create({
      data: {
        name: "Ghafurov Cement Yard",
        status: "verified",
        location: t("Ghafurov district, Khujand", "Гафуровский район, Худжанд", "Ноҳияи Ғафуров, Хуҷанд"),
        phones: ["+992 92 555 0101"],
        languages: ["ru", "tj"],
        cities: ["khujand", "istaravshan", "isfara"],
        products: {
          create: [
            {
              subgroupId: "cements",
              unitId: "bag",
              specs: { "cement-grade": "m400", "packaging-type": "bag", "package-weight": 50, standard: ["gost-10178"] },
              name: t("Portland cement M400, 50 kg", "Портландцемент М400, 50 кг", "Семент М400, 50 кг"),
              attributes: t("Grade M400", "Марка М400", "Навъи М400"),
              price: 78,
              stock: 2400,
              wholesaleTiers: { create: [{ minQty: 100, pricePerUnit: 72 }, { minQty: 500, pricePerUnit: 68 }] },
            },
            {
              subgroupId: "cements",
              unitId: "bag",
              specs: { "cement-grade": "m500", "packaging-type": "bag", "package-weight": 50, standard: ["gost-10178"] },
              name: t("Portland cement M500, 50 kg", "Портландцемент М500, 50 кг", "Семент М500, 50 кг"),
              attributes: t("Grade M500", "Марка М500", "Навъи М500"),
              price: 88,
              stock: 1200,
              wholesaleTiers: { create: [{ minQty: 100, pricePerUnit: 82 }] },
            },
          ],
        },
      },
    });

    await prisma.supplier.create({
      data: {
        name: "Sughd Metal",
        status: "verified",
        location: t("Panjshanbe market, Khujand", "Рынок Панчшанбе, Худжанд", "Бозори Панҷшанбе, Хуҷанд"),
        phones: ["+992 92 555 0202"],
        languages: ["ru", "tj", "en"],
        cities: ["khujand"],
        products: {
          create: [
            {
              subgroupId: "rebar",
              unitId: "t",
              specs: { "rebar-class": "a500c", diameter: 12, standard: ["gost-34028"] },
              name: t("Rebar A500C, 12 mm", "Арматура А500С, 12 мм", "Арматура А500С, 12 мм"),
              attributes: t("Diameter 12 mm", "Диаметр 12 мм", "Қутр 12 мм"),
              price: 9800,
              stock: 40,
              wholesaleTiers: { create: [{ minQty: 5, pricePerUnit: 9500 }] },
            },
            {
              subgroupId: "grinders-sanders",
              unitId: "piece",
              specs: { "power-source": "corded", "disc-diameter": 125, power: 900 },
              name: t("Angle grinder 125 mm", "Болгарка 125 мм", "Болгарка 125 мм"),
              attributes: t("900 W", "900 Вт", "900 Вт"),
              price: 650,
              stock: 25,
            },
          ],
        },
      },
    });

    await prisma.supplier.create({
      data: {
        ...dushanbeTileHouse,
        phones: ["+992 92 555 0303"],
        languages: ["ru"],
        products: {
          create: [
            {
              subgroupId: "ceramic-porcelain",
              unitId: "m2",
              // A box of four 60 × 60 cm tiles covers 1.44 m².
              specs: { length: 600, width: 600, finish: "matte", application: ["floor"], "slip-resistance": "r10", "coverage-per-package": 1.44 },
              name: t("Ceramic floor tile 60x60", "Керамогранит 60x60", "Сафоли фарш 60x60"),
              attributes: t("60 × 60 cm, matte", "60 × 60 см, матовая", "60 × 60 см, ғубор"),
              price: 95,
              stock: 800,
            },
          ],
        },
      },
    });

    // Two products in every imported category, for buyers in Dushanbe and in Khujand.
    const demo = await addDemoData(prisma);
    console.log("demo data: suppliers", demo.suppliers, "products", demo.products, "waiting for their batch", demo.skipped);
  }

  // Databases seeded before cities existed: move the demo suppliers to their cities.
  await prisma.supplier.updateMany({
    where: { name: "Ghafurov Cement Yard" },
    data: { cities: ["khujand", "istaravshan", "isfara"] },
  });
  await prisma.supplier.updateMany({
    where: { name: { in: ["Khujand Tile House", dushanbeTileHouse.name] } },
    data: dushanbeTileHouse,
  });

  const adminPhone = process.env.ADMIN_PHONE;
  if (adminPhone) {
    await prisma.user.upsert({
      where: { phone: adminPhone },
      update: { role: "admin" },
      create: { phone: adminPhone, role: "admin", name: "Admin", phoneVerifiedAt: new Date() },
    });
  }

  // Staff login for the first demo supplier, for trying out supplier-app. Staff can also buy.
  const supplierPhone = process.env.SUPPLIER_PHONE;
  if (supplierPhone) {
    const supplier = await prisma.supplier.findFirst({ orderBy: { createdAt: "asc" } });
    if (supplier) {
      const staff = await prisma.user.upsert({
        where: { phone: supplierPhone },
        update: {},
        create: { phone: supplierPhone, name: "Supplier staff", phoneVerifiedAt: new Date() },
      });
      await prisma.staffMembership.upsert({
        where: { userId_supplierId: { userId: staff.id, supplierId: supplier.id } },
        update: {},
        create: { userId: staff.id, supplierId: supplier.id, name: "Supplier staff", isMaster: true },
      });
    }
  }
}

main()
  .then(() => console.log("Seed complete"))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
