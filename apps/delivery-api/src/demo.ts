// `pnpm --filter @stroybazaar/delivery-api demo`: vehicle sizes with prices and two approved drivers, for trying out delivery on a
// development database. Running it twice adds nothing. Then turn Delivery on in admin-app's Settings.
import { prisma, type City } from "@stroybazaar/db";
import { stroyporter } from "@stroybazaar/delivery-db";

if (process.env.NODE_ENV === "production") throw new Error("Demo drivers are for development only");

const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const CITIES: City[] = ["dushanbe", "khujand"];
const SIZES = [
  { id: "demo-van", name: { en: "Van", ru: "Фургон", tj: "Фургон" }, maxKg: 800, amount: 80 },
  { id: "demo-small-truck", name: { en: "Small truck", ru: "Газель", tj: "Газел" }, maxKg: 1500, amount: 150 },
  { id: "demo-truck", name: { en: "Truck", ru: "Грузовик", tj: "Мошини боркаш" }, maxKg: 5000, amount: 400 },
];
const DRIVERS = [
  { phone: "+992900000011", name: "Rustam", plate: "1234AB01" },
  { phone: "+992900000012", name: "Farhod", plate: "5678AB01" },
];

try {
  for (const [position, { amount, ...size }] of SIZES.entries()) {
    await stroyporter.vehicleSize.upsert({
      where: { id: size.id },
      update: {},
      create: { ...size, position, prices: { create: CITIES.map((city) => ({ city, amount })) } },
    });
  }
  for (const { phone, name, plate } of DRIVERS) {
    const user = await prisma.user.upsert({ where: { phone }, update: {}, create: { phone, name, phoneVerifiedAt: new Date() } });
    if (await stroyporter.driver.findUnique({ where: { userId: user.id } })) continue;
    const photo = await stroyporter.driverPhoto.create({ data: { userId: user.id, mime: "image/png", bytes: new Uint8Array(PIXEL) } });
    await stroyporter.driver.create({
      data: { userId: user.id, status: "approved", name, sizeId: "demo-small-truck", capacityKg: 1500, plate, cities: CITIES, licencePhotoId: photo.id, vehiclePhotoId: photo.id },
    });
  }
  console.log(`demo delivery: ${SIZES.length} vehicle sizes, drivers ${DRIVERS.map((d) => d.phone).join(" and ")}`);
} finally {
  await Promise.all([prisma.$disconnect(), stroyporter.$disconnect()]);
}
