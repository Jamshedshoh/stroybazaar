import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { prisma, type LoadStatus } from "@stroybazaar/db";
import { beforeEach, describe, expect, it } from "vitest";
import { driver, order, person, resetDatabase, size, supplier } from "./helpers";

/** What the migration does to the rows there are, after its tables and columns. */
async function migrateData() {
  const file = readFileSync(resolve(import.meta.dirname, "../../../packages/db/prisma/migrations/20270103090100_supplier_drivers/migration.sql"), "utf8");
  for (const statement of file.split("-- data")[1]!.split(/;\s*$/m)) if (statement.trim()) await prisma.$executeRawUnsafe(statement);
}

beforeEach(resetDatabase);

describe("the change to suppliers' own drivers", () => {
  it("gives suppliers the new way where theirs went away", async () => {
    const cases = [
      [["buyer_driver", "pickup"], ["supplier_priced", "pickup"]],
      [["supplier", "buyer_driver"], ["supplier"]],
      [["pickup"], ["supplier_priced", "pickup"]],
      [["supplier", "pickup"], ["supplier", "pickup"]],
      [["supplier"], ["supplier"]],
    ] as const;
    const made = [];
    for (const [before] of cases) {
      const { id } = await supplier();
      await prisma.supplier.update({ where: { id }, data: { ways: [...before] } });
      made.push(id);
    }
    for (let twice = 0; twice < 2; twice++) {
      await migrateData();
      for (const [i, id] of made.entries()) expect((await prisma.supplier.findUniqueOrThrow({ where: { id } })).ways).toEqual(cases[i]![1]);
    }
  });

  it("moves orders nobody brings yet to the new way, and leaves those with a driver", async () => {
    const [yard, buyer, small] = [await supplier(), await person(), await size("Small", 1500)];
    const d = await driver(small.id);
    const load = async (orderId: string, status: LoadStatus) =>
      prisma.load.create({
        data: {
          orderId, activeOrderId: orderId, supplierId: yard.id, city: "dushanbe", sizeId: small.id, price: 150, weightKg: 100, pickupAddress: "x", pickupArea: "x", dropoffArea: "x",
          readyAt: new Date(), status, arrangedBy: "buyer", ...(status !== "open" && { driverId: d.driverId }),
          requests: { create: { driverId: d.driverId, arriveAt: new Date(), status: status === "open" ? "waiting" : "chosen" } },
        },
      });
    const way = "buyer_driver" as const;
    const placed = await order(yard.id, buyer.id, { way, status: "placed" });
    const waiting = await order(yard.id, buyer.id, { way });
    const asking = await order(yard.id, buyer.id, { way });
    const open = await load(asking.id, "open");
    const coming = await order(yard.id, buyer.id, { way });
    const assigned = await load(coming.id, "assigned");
    const received = await order(yard.id, buyer.id, { way });
    await prisma.order.update({ where: { id: received.id }, data: { status: "confirmed_receipt" } });
    const suppliers = await order(yard.id, buyer.id);
    const suppliersOpen = await load(suppliers.id, "open");

    await migrateData();
    await migrateData();

    const wayOf = async (id: string) => (await prisma.order.findUniqueOrThrow({ where: { id } })).way;
    for (const { id } of [placed, waiting, asking]) expect(await wayOf(id)).toBe("supplier_priced");
    for (const { id } of [coming, received]) expect(await wayOf(id)).toBe("buyer_driver");
    expect(await wayOf(suppliers.id)).toBe("supplier");
    for (const { id } of [open, suppliersOpen]) {
      const row = await prisma.load.findUniqueOrThrow({ where: { id }, include: { requests: true, events: true } });
      expect(row).toMatchObject({ status: "cancelled", activeOrderId: null, requests: [{ status: "not_chosen" }], events: [{ kind: "cancelled", actorId: null }] });
      expect(row.closedAt).not.toBeNull();
    }
    expect(await prisma.load.findUniqueOrThrow({ where: { id: assigned.id } })).toMatchObject({ status: "assigned", activeOrderId: coming.id });
  });

  it("writes drivers' numbers the way accounts have them, where it can read them", async () => {
    const yard = await supplier();
    const phones = ["90 111 22 33", "992901112233", "+992 (90) 111-22-33", "12345", "+7 901 234 56 78"];
    for (const [i, phone] of phones.entries()) await prisma.ownDriver.create({ data: { supplierId: yard.id, name: `${i}`, phone, vehicle: "Van", plate: "1" } });
    await migrateData();
    const after = (await prisma.ownDriver.findMany({ orderBy: { name: "asc" } })).map((d) => d.phone);
    expect(after).toEqual(["+992901112233", "+992901112233", "+992901112233", "12345", "+79012345678"]);
  });
});
