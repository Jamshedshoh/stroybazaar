import type { PrismaClient } from "@prisma/client";
import { CITIES } from "@stroybazaar/shared";

/**
 * The vehicle sizes delivery starts with, and what a delivery inside one city costs (TJS), the same in every city.
 * Admins change both in admin-app (Delivery → Vehicles and prices). An id never changes: it says the size was added.
 */
export const VEHICLE_SIZES = [
  { id: "minivan", name: { en: "Minivan", ru: "Минивэн", tj: "Минивэн" }, maxKg: 700, amount: 60 },
  { id: "porter", name: { en: "Porter", ru: "Портер", tj: "Портер" }, maxKg: 2000, amount: 100 },
  { id: "truck-5t", name: { en: "Truck, 5 t", ru: "Грузовик, 5 т", tj: "Мошини боркаш, 5 т" }, maxKg: 5000, amount: 250 },
  { id: "truck-10t", name: { en: "Truck, 10 t", ru: "Грузовик, 10 т", tj: "Мошини боркаш, 10 т" }, maxKg: 10000, amount: 400 },
  { id: "dump-truck-20t", name: { en: "Dump truck, 20 t", ru: "Самосвал, 20 т", tj: "Самосвал, 20 т" }, maxKg: 20000, amount: 600 },
  { id: "long-truck-20t", name: { en: "Long truck, 20 t", ru: "Длинномер, 20 т", tj: "Мошини дарозбор, 20 т" }, maxKg: 20000, amount: 700 },
];

const key = (name: unknown) => String((name as { en?: string } | null)?.en ?? "").trim().toLowerCase();

/**
 * Adds the sizes the database lacks, each with its prices, and says how many. A size that is there, by id or by its
 * English name, is left as it is with its prices, so it can run on every deploy.
 */
export async function addVehicleSizes(prisma: PrismaClient): Promise<number> {
  const existing = await prisma.vehicleSize.findMany({ select: { id: true, name: true } });
  const ids = new Set(existing.map((size) => size.id));
  const names = new Set(existing.map((size) => key(size.name)));
  let added = 0;
  for (const [position, { amount, ...size }] of VEHICLE_SIZES.entries()) {
    if (ids.has(size.id) || names.has(key(size.name))) continue;
    await prisma.vehicleSize.create({ data: { ...size, position, prices: { create: CITIES.map((city) => ({ city, amount })) } } });
    added++;
  }
  return added;
}
