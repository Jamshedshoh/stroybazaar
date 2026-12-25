// `pnpm db:demo`: adds the demo suppliers and products (src/demo-data.ts) that are not in the database
// yet, on any database. Products in subgroups that are not imported (a batch not approved yet) are
// skipped; run it again after importing those batches. Running it twice adds nothing.
import { addDemoData, prisma } from "../src/index";

try {
  const { suppliers, products, skipped } = await addDemoData(prisma);
  console.log(`demo data: added ${suppliers} suppliers and ${products} products; ${skipped} products wait for their catalog batch`);
} finally {
  await prisma.$disconnect();
}
