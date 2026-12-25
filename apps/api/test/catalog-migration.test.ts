// The three-level migration (20261225140000_three_level_catalog), run by `prisma migrate deploy` alone
// on a database in the old five-level shape (Department → … → Product Type), as the local database
// was: no product is lost, each keeps its place (its type's subgroup), specs and note, and the
// subgroups' fields are the merge of their types' fields.
import { execSync } from "node:child_process";
import { cpSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { PrismaClient } from "@stroybazaar/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testDatabaseUrl } from "./database-url";

const DB = resolve(import.meta.dirname, "../../../packages/db");
const MIGRATION = "20261225140000_three_level_catalog";
const SCHEMA = "migration_test";
const url = (() => {
  const u = new URL(testDatabaseUrl());
  u.searchParams.set("schema", SCHEMA);
  return u.toString();
})();

let client: PrismaClient;
let dir: string;
const sql = (query: string) => client.$executeRawUnsafe(query);
const text = (id: string) => `'{"en":"${id}","ru":"${id}","tj":"${id}"}'`;
const list = (items: string[]) => `ARRAY[${items.map((i) => `'${i}'`).join(", ")}]::TEXT[]`;
const prisma = (args: string) =>
  execSync(`pnpm exec prisma ${args}`, { cwd: DB, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" }).toString();

type NodeExtra = { sortOrder?: number; hidden?: boolean; passThrough?: boolean; fallback?: boolean; linkToId?: string };
function node(id: string, level: string, ancestors: string[], extra: NodeExtra = {}) {
  const parent = ancestors.at(-1);
  return sql(`INSERT INTO "CatalogNode" ("id", "level", "parentId", "ancestorIds", "name", "sortOrder", "hidden", "passThrough", "fallback", "linkToId", "needsReview", "updatedAt")
    VALUES ('${id}', '${level}', ${parent ? `'${parent}'` : "NULL"}, ${list(ancestors)}, ${text(id)}, ${extra.sortOrder ?? 0}, ${!!extra.hidden},
      ${!!extra.passThrough}, ${!!extra.fallback}, ${extra.linkToId ? `'${extra.linkToId}'` : "NULL"}, '{}', now())`);
}
type Rule = { req: string; values?: string[]; when?: [string, string]; filter?: boolean; page?: boolean };
function rules(typeId: string, labels: [string, Rule][]) {
  return Promise.all(
    labels.map(([labelId, r], i) =>
      sql(`INSERT INTO "ProductTypeLabel" ("productTypeId", "labelId", "requirement", "conditionLabel", "conditionValue", "values", "filter", "shownOnPage", "sortOrder")
        VALUES ('${typeId}', '${labelId}', '${r.req}', ${r.when ? `'${r.when[0]}'` : "NULL"}, ${r.when ? `'${r.when[1]}'` : "NULL"},
          ${list(r.values ?? [])}, ${!!r.filter}, ${r.page ?? true}, ${i})`),
    ),
  );
}
async function product(id: string, supplierId: string, typeId: string | null, specs: object, extra: { incomplete?: boolean; typeNote?: string; legacy?: string } = {}) {
  await sql(`INSERT INTO "Product" ("id", "supplierId", "productTypeId", "specs", "incomplete", "typeNote", "legacyCategoryId", "name", "attributes", "price", "updatedAt")
    VALUES ('${id}', '${supplierId}', ${typeId ? `'${typeId}'` : "NULL"}, '${JSON.stringify(specs)}', ${!!extra.incomplete},
      ${extra.typeNote ? `'${extra.typeNote}'` : "NULL"}, ${extra.legacy ? `'${extra.legacy}'` : "NULL"}, ${text(id)}, ${text("")}, 10, now())`);
}

beforeAll(async () => {
  client = new PrismaClient({ datasourceUrl: url });
  await sql(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
  // Every migration before this one, as the local database had them.
  dir = mkdtempSync(join(tmpdir(), "migration-"));
  cpSync(join(DB, "prisma/schema.prisma"), join(dir, "schema.prisma"));
  for (const entry of readdirSync(join(DB, "prisma/migrations"))) {
    if (entry !== MIGRATION) cpSync(join(DB, "prisma/migrations", entry), join(dir, "migrations", entry), { recursive: true });
  }
  prisma(`migrate deploy --schema "${join(dir, "schema.prisma")}"`);

  for (const [id, type] of [["grade", "single"], ["cement-type", "single"], ["series", "text"], ["packaging", "single"], ["weight", "number"], ["finish", "single"]]) {
    await sql(`INSERT INTO "Label" ("id", "name", "family", "fieldType", "unit", "updatedAt") VALUES ('${id}', ${text(id!)}, 'P1', '${type}', ${type === "number" ? "'kg'" : "NULL"}, now())`);
  }
  await node("home", "department", [], { sortOrder: 0 });
  await node("industrial", "department", [], { sortOrder: 1 });
  await node("tools", "category", ["industrial"], { sortOrder: 0 });
  await node("build", "category", ["home"], { sortOrder: 0 });
  await node("paint", "category", ["home"], { sortOrder: 1 });
  // A pass-through subgroup with two types, one of them hidden.
  await node("cement", "group", ["home", "build"]);
  await node("cements", "subgroup", ["home", "build", "cement"], { passThrough: true });
  await node("portland", "productType", ["home", "build", "cement", "cements"], { sortOrder: 0 });
  await node("white", "productType", ["home", "build", "cement", "cements"], { sortOrder: 1, hidden: true });
  // A pass-through subgroup with a sibling, holding a shortcut among its types; a subgroup whose only type is hidden.
  await node("tile", "group", ["home", "build"], { sortOrder: 1 });
  await node("tiles", "subgroup", ["home", "build", "tile"], { passThrough: true, sortOrder: 0 });
  await node("stone", "subgroup", ["home", "build", "tile"], { sortOrder: 1 });
  await node("floor-tile", "productType", ["home", "build", "tile", "tiles"], { sortOrder: 0 });
  await node("wall-tile", "productType", ["home", "build", "tile", "tiles"], { sortOrder: 1 });
  await node("marble", "productType", ["home", "build", "tile", "stone"], { hidden: true });
  // The category's fallback type, alone in its subgroup.
  await node("build-other", "group", ["home", "build"], { sortOrder: 2 });
  await node("build-other-all", "subgroup", ["home", "build", "build-other"], { passThrough: true });
  await node("other-build", "productType", ["home", "build", "build-other", "build-other-all"], { fallback: true });
  // Shortcuts point anywhere in the tree, so they are linked once their targets exist.
  await node("sc-white", "productType", ["home", "build", "tile", "tiles"], { sortOrder: 2, linkToId: "white" });
  await node("sc-portland", "group", ["industrial", "tools"], { linkToId: "portland" });

  await rules("portland", [
    ["grade", { req: "required", filter: true }],
    ["cement-type", { req: "recommended", values: ["portland"], filter: true }],
    ["packaging", { req: "required", values: ["bag"] }],
    ["weight", { req: "conditional", when: ["packaging", "bag"], filter: true }],
  ]);
  await rules("white", [
    ["grade", { req: "required", values: ["m500"] }],
    ["packaging", { req: "required", values: ["bag", "bulk"] }],
    ["weight", { req: "conditional", when: ["packaging", "bag"], page: false }],
    ["series", { req: "optional", page: false }],
  ]);
  await rules("floor-tile", [
    ["finish", { req: "required", values: ["matte"], filter: true }],
    ["weight", { req: "conditional", when: ["finish", "matte"] }],
  ]);
  await rules("wall-tile", [
    ["finish", { req: "optional" }],
    ["weight", { req: "optional" }],
  ]);
  await rules("marble", [["finish", { req: "optional", values: ["matte"] }]]);

  const supplier = await client.supplier.create({ data: { name: "Yard", status: "verified", location: { en: "Town", ru: "Town", tj: "Town" }, phones: [], languages: ["ru"] } });
  await product("p-portland", supplier.id, "portland", { grade: "m400", packaging: "bag", weight: 50 });
  await product("p-white", supplier.id, "white", {}, { incomplete: true });
  await product("p-floor", supplier.id, "floor-tile", {}, { incomplete: true });
  await product("p-no-weight", supplier.id, "portland", { grade: "m500", packaging: "bag" }, { incomplete: true });
  await product("p-other", supplier.id, "other-build", {}, { typeNote: "Rebar 12 mm" });
  await product("p-marble", supplier.id, "marble", { finish: "matte" });
  await product("p-old", supplier.id, null, {}, { legacy: "cement" });

  // The migration, as `prisma migrate deploy` applies it to the local database.
  cpSync(join(DB, "prisma/migrations", MIGRATION), join(dir, "migrations", MIGRATION), { recursive: true });
  prisma(`migrate deploy --schema "${join(dir, "schema.prisma")}"`);
}, 120_000);

afterAll(async () => {
  await sql(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
  await client.$disconnect();
  rmSync(dir, { recursive: true, force: true });
});

describe("the three-level migration on a five-level database", () => {
  it("leaves the tables exactly as the Prisma schema describes them", () => {
    const diff = prisma(`migrate diff --from-url "${url}" --to-schema-datamodel prisma/schema.prisma --script`);
    // The GIN index on specs is raw SQL the schema can't describe (20261224130000_product_catalog).
    const statements = diff.split("\n").filter((line) => line.trim() && !line.startsWith("--"));
    expect(statements).toEqual(['DROP INDEX "Product_specs_gin";']);
  });

  it("moves every product to its type's subgroup with its specs and note; an unclassified one stays so", async () => {
    const products = await client.product.findMany({ orderBy: { id: "asc" } });
    expect(products.map((p) => [p.id, p.subgroupId, p.specs, p.classNote])).toEqual([
      ["p-floor", "tiles", {}, null],
      ["p-marble", "stone", { finish: "matte" }, null],
      ["p-no-weight", "cements", { grade: "m500", packaging: "bag" }, null],
      ["p-old", null, {}, null],
      ["p-other", "build-other-all", {}, "Rebar 12 mm"],
      ["p-portland", "cements", { grade: "m400", packaging: "bag", weight: 50 }, null],
      ["p-white", "cements", {}, null],
    ]);
  });

  it("merges each subgroup's fields from its types", async () => {
    const rows = await client.subgroupLabel.findMany({ orderBy: [{ subgroupId: "asc" }, { sortOrder: "asc" }, { labelId: "asc" }] });
    const rule = (r: (typeof rows)[number]) => [
      r.subgroupId,
      r.labelId,
      r.requirement,
      r.conditionLabel && `${r.conditionLabel}=${r.conditionValue}`,
      r.values,
      r.filter,
      r.shownOnPage,
      r.sortOrder,
    ];
    expect(rows.map(rule)).toEqual([
      // Required by both types; one allowed every grade, so every grade is allowed.
      ["cements", "grade", "required", null, [], true, true, 0],
      ["cements", "cement-type", "recommended", null, ["portland"], true, true, 1],
      ["cements", "packaging", "required", null, ["bag", "bulk"], false, true, 1],
      // Conditional on the same value in both types.
      ["cements", "weight", "conditional", "packaging=bag", [], true, true, 2],
      // Only one type has it, as an optional field.
      ["cements", "series", "optional", null, [], false, false, 3],
      ["stone", "finish", "optional", null, ["matte"], false, true, 0],
      // Required in one type, optional in the other; conditional in one type only.
      ["tiles", "finish", "recommended", null, [], true, true, 0],
      ["tiles", "weight", "recommended", null, [], false, true, 1],
    ]);
  });

  it("recomputes incomplete under the merged fields", async () => {
    const incomplete = Object.fromEntries((await client.product.findMany()).map((p) => [p.id, p.incomplete]));
    // Grade is still required; the bag's weight is still conditional on it; the floor tile's finish is only recommended now.
    expect(incomplete).toMatchObject({ "p-white": true, "p-no-weight": true, "p-floor": false, "p-portland": false });
  });

  it("makes categories the top of the tree, drops the departments and types, and keeps the subgroups' flags", async () => {
    const nodes = await client.catalogNode.findMany({ orderBy: { id: "asc" } });
    const byId = new Map(nodes.map((n) => [n.id, n]));
    expect(nodes.map((n) => n.id)).toEqual(["build", "build-other", "build-other-all", "cement", "cements", "paint", "sc-portland", "stone", "tile", "tiles", "tools"]);
    // Home's categories first, in their order, then Industrial's.
    expect(["build", "paint", "tools"].map((id) => [id, byId.get(id)!.parentId, byId.get(id)!.ancestorIds, byId.get(id)!.sortOrder])).toEqual([
      ["build", null, [], 0],
      ["paint", null, [], 1],
      ["tools", null, [], 2],
    ]);
    expect(byId.get("cements")).toMatchObject({ level: "subgroup", parentId: "cement", ancestorIds: ["build", "cement"], passThrough: true, hidden: false, fallback: false });
    // A pass-through subgroup with a sibling would hide; one whose only type was hidden is hidden.
    expect(byId.get("tiles")).toMatchObject({ passThrough: false, hidden: false });
    expect(byId.get("stone")).toMatchObject({ hidden: true });
    expect(byId.get("build-other-all")).toMatchObject({ fallback: true, passThrough: true });
    // A shortcut to a type points at its subgroup.
    expect(byId.get("sc-portland")).toMatchObject({ level: "group", ancestorIds: ["tools"], linkToId: "cements" });
  });
});
