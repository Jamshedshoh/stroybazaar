// `pnpm db:demo-delivery`: the usual delivery prices, and for the first two demo suppliers pickup addresses and a driver of their own,
// for trying out delivery on a development database. The second supplier doesn't cover delivery. Running it twice adds nothing.
import { addVehicleSizes, DEMO_SUPPLIERS, prisma } from "../src/index";

if (process.env.NODE_ENV === "production") throw new Error("Demo drivers are for development only");

const DRIVERS = [
  { phone: "+992900000011", name: "Rustam", vehicle: "Porter", plate: "1234AB01" },
  { phone: "+992900000012", name: "Farhod", vehicle: "Gazelle", plate: "5678AB01" },
];

try {
  const added = await addVehicleSizes(prisma);
  for (const [i, driver] of DRIVERS.entries()) {
    await prisma.user.upsert({ where: { phone: driver.phone }, update: {}, create: { phone: driver.phone, name: driver.name, phoneVerifiedAt: new Date() } });
    const supplier = await prisma.supplier.findFirst({ where: { name: DEMO_SUPPLIERS[i]!.name }, include: { ownDrivers: true, pickups: true } });
    // Left alone once someone has set up delivery there.
    if (!supplier || supplier.ownDrivers.length > 0 || supplier.pickups.length > 0) continue;
    await prisma.supplier.update({
      where: { id: supplier.id },
      data: {
        ownDrivers: { create: driver },
        pickups: { create: supplier.cities.map((city) => ({ city, address: "Rudaki 1", area: "Centre", note: "09:00-18:00" })) },
        ...(i === 1 && { ways: ["supplier_priced"] }),
      },
    });
  }
  console.log(`demo delivery: ${added} vehicle sizes added, drivers ${DRIVERS.map((d) => d.phone).join(" and ")}`);
} finally {
  await prisma.$disconnect();
}
