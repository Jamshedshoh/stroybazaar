import { addVehicleSizes, prisma, VEHICLE_SIZES } from "@stroybazaar/db";
import { CITIES } from "@stroybazaar/shared";
import { beforeEach, expect, it } from "vitest";
import { VehicleSizeInput } from "../src/schemas";

beforeEach(async () => {
  await prisma.driver.deleteMany();
  await prisma.load.deleteMany();
  await prisma.vehicleSize.deleteMany();
});

const all = () => prisma.vehicleSize.findMany({ include: { prices: true }, orderBy: { position: "asc" } });

it("adds every starting size, with a price in every city", async () => {
  expect(await addVehicleSizes(prisma)).toBe(VEHICLE_SIZES.length);
  const sizes = await all();
  expect(sizes.map((size) => size.id)).toEqual(VEHICLE_SIZES.map((size) => size.id));
  for (const size of sizes) {
    expect(VehicleSizeInput.safeParse({ name: size.name, maxKg: size.maxKg, position: size.position, active: size.active }).success).toBe(true);
    expect(size.prices.map((price) => price.city).sort()).toEqual([...CITIES].sort());
  }
});

it("costs more to carry more", () => {
  const byWeight = [...VEHICLE_SIZES].sort((a, b) => a.maxKg - b.maxKg || a.amount - b.amount);
  expect(byWeight.map((size) => size.amount)).toEqual([...VEHICLE_SIZES.map((size) => size.amount)].sort((a, b) => a - b));
});

it("leaves what admins changed alone when it runs again", async () => {
  await addVehicleSizes(prisma);
  const [first, second] = await all();
  await prisma.vehicleSize.update({ where: { id: first!.id }, data: { active: false, maxKg: 123, name: { en: "Mine", ru: "Mine", tj: "Mine" } } });
  await prisma.deliveryPrice.deleteMany({ where: { sizeId: second!.id, city: "khorog" } });
  await prisma.deliveryPrice.updateMany({ where: { sizeId: second!.id }, data: { amount: 777 } });
  const before = await all();
  expect(await addVehicleSizes(prisma)).toBe(0);
  expect(await all()).toEqual(before);
});

it("doesn't add a second size with a name an admin already used", async () => {
  await prisma.vehicleSize.create({ data: { name: { en: " porter", ru: "Портер", tj: "Портер" }, maxKg: 2000, position: 1 } });
  expect(await addVehicleSizes(prisma)).toBe(VEHICLE_SIZES.length - 1);
  expect((await all()).filter((size) => (size.name as { ru: string }).ru === "Портер")).toHaveLength(1);
});
