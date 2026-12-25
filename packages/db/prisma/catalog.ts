// `pnpm db:catalog`: adds what is new in packages/db/catalog to the database and changes nothing
// that is already there, then gives products from before the catalog a type and a unit. Runs on
// deploy after migrations.
//   --dir <path>     another catalog folder, relative to packages/db (e.g. catalog-fixture)
//   --all-batches    every batch, not only the approved ones
import { resolve } from "node:path";
import { importCatalog, prisma } from "../src/index";

const args = process.argv.slice(2);
const dirFlag = args.indexOf("--dir");
const dir = resolve(import.meta.dirname, "..", dirFlag >= 0 ? args[dirFlag + 1]! : "catalog");

try {
  const { added, legacy } = await importCatalog(prisma, { dir, batches: args.includes("--all-batches") ? "all" : undefined });
  console.log(`catalog import from ${dir}: added`, added, "moved in from before the catalog", legacy);
} finally {
  await prisma.$disconnect();
}
