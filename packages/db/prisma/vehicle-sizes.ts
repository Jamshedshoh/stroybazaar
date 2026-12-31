// `pnpm db:vehicle-sizes`: adds the vehicle sizes delivery starts with, and their prices, where the database lacks
// them; changes nothing that is already there. Runs on deploy after the catalog import.
import { addVehicleSizes, prisma } from "../src/index";

try {
  console.log("vehicle sizes: added", await addVehicleSizes(prisma));
} finally {
  await prisma.$disconnect();
}
