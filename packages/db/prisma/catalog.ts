// `pnpm db:catalog`: adds what is new in packages/db/catalog to the database and changes nothing
// that is already there. Runs on deploy after migrations.
//   --dir <path>     another catalog folder, relative to packages/db (e.g. catalog-fixture)
//   --all-batches    every batch, not only the approved ones
import { resolve } from "node:path";
import { importCatalog, prisma } from "../src/index";

const args = process.argv.slice(2);
const dirFlag = args.indexOf("--dir");
const dir = resolve(import.meta.dirname, "..", dirFlag >= 0 ? args[dirFlag + 1]! : "catalog");

try {
  const { added } = await importCatalog(prisma, { dir, batches: args.includes("--all-batches") ? "all" : undefined });
  console.log(`catalog import from ${dir}: added`, added);
} finally {
  await prisma.$disconnect();
}
