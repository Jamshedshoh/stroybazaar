// `pnpm catalog:docs`: writes the catalog documents the owner reviews to docs/catalog, from
// packages/db/catalog. Needs no database. Rewrites the whole folder; don't edit the files in it.
//   --batches 1,2    these batches (to review one before it goes into manifest.yaml)
//   --all-batches    every batch, approved or not
//   (neither)        the approved batches in manifest.yaml: what the import puts live
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { renderCatalogDocs } from "../src/catalog-docs";

const args = process.argv.slice(2);
const batchFlag = args.indexOf("--batches");
const batches = args.includes("--all-batches")
  ? "all"
  : batchFlag >= 0
    ? args[batchFlag + 1]!.split(",").map((n) => {
        const batch = Number(n);
        if (!Number.isInteger(batch) || batch < 1) throw new Error(`--batches takes numbers like 1,2; got "${n}"`);
        return batch;
      })
    : undefined;

const docs = renderCatalogDocs(resolve(import.meta.dirname, "../catalog"), batches);
const out = resolve(import.meta.dirname, "../../../docs/catalog");
rmSync(out, { recursive: true, force: true });
for (const [name, text] of Object.entries(docs)) {
  mkdirSync(dirname(join(out, name)), { recursive: true });
  writeFileSync(join(out, name), text);
}
console.log(`wrote ${Object.keys(docs).length} files to ${out}`);
