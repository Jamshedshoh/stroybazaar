# Empty catalog branches setting and demo data — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An admin switch decides whether buyers see empty catalog branches (on by default); the catalog gains the owner's 18 missing Home Improvement categories (batches 2 and 5) and the missing subcategories of the live 7; demo data fills every category in both regions.

**Architecture:** A one-row `CatalogSettings` table read by the single buyer visibility filter in `@stroybazaar/server` (`childrenOf`) and by `/catalog/home`; admin-api writes it, admin-app shows it beside the sign-in switches. Demo data is an idempotent `addDemoData(prisma)` in `@stroybazaar/db`, called by the seed's empty-database branch and by `pnpm db:demo`.

**Tech Stack:** Prisma 6 / Postgres 17, Express + zod-to-openapi, vitest + supertest against the `test` schema, Next.js 16 (app, admin-app), Expo (mobile-app).

**Spec:** `docs/superpowers/specs/2026-12-25-catalog-empty-branches-and-demo-data-design.md` (on top of `docs/superpowers/specs/2026-12-24-product-catalog-design.md`).

## Global Constraints

- Branch `product-catalog` (already pushed; its pull request is not open). Commit by path; never commit `.env`.
- Migrations: write the SQL and apply with `prisma migrate deploy`; never `migrate dev` or `migrate reset` (the raw-SQL index `Product_specs_gin` would be dropped; Prisma refuses resets from an agent).
- Every buyer-facing text in en, ru and tj.
- `showEmptyBranches` defaults to **true**; a missing settings row reads as true.
- `hidden` nodes never show to buyers, whatever the switch says.
- Demo data never runs on deploy and never duplicates: suppliers are matched by name.
- Regenerate API types with `pnpm api:types`; restore `packages/api-client/src/generated/auth.ts` if only its line endings changed.

## Review Focus

1. **An admin-hidden node, or one under a hidden branch, with the switch on** must stay hidden from buyers (nodes, home, children). Test in Task 1.
2. **No `CatalogSettings` row** (fresh or production database before any admin edit) must behave as "show everything". Test in Task 1.
3. **An empty level opened by a buyer** — `GET /catalog/nodes/{id}`, `/products?nodeId=` and `/catalog/facets?nodeId=` — must answer 200 with empty lists, never 404 or 500. Test in Task 1.
4. **The home screen with the switch on:** marked `showOnHome` nodes show even when empty (count 0); with it off, empty ones are left out as before. Test in Task 1.
5. **`pnpm db:demo` run twice, or the seed run on a database that already has suppliers,** adds nothing the second time. Test in Task 3.

---

### Task 1: The setting and the buyer filter (db, server, admin-api, api)

**Files:**
- Modify: `packages/db/prisma/schema.prisma` (model `CatalogSettings`)
- Create: `packages/db/prisma/migrations/20261225120000_catalog_settings/migration.sql`
- Create: `packages/server/src/catalog/settings.ts`; modify `packages/server/src/catalog/index.ts`, `packages/server/src/catalog/nodes.ts` (`childrenOf`)
- Modify: `apps/api/src/routes/catalog-tree.ts` (`/catalog/home`, route descriptions)
- Modify: `apps/admin-api/src/routes/settings.ts`, `apps/admin-api/src/schemas.ts`
- Test: `apps/api/test/catalog.test.ts`, `apps/admin-api/test/admin.test.ts`

**Interfaces:**
- Produces: `model CatalogSettings { id Int @id @default(1); showEmptyBranches Boolean @default(true); updatedAt DateTime @updatedAt; updatedById String? }`
- Produces: `catalogSettings(): Promise<{ showEmptyBranches: boolean }>` in `@stroybazaar/server` (no row → `{ showEmptyBranches: true }`).
- Produces: `childrenOf(parentId, { buyer, city?, tree?, counts?, showEmpty? })` — for buyers, empty children are dropped only when `showEmpty` is false; `showEmpty` defaults to the stored setting.
- Produces: admin-api `GET /settings/catalog` → `{ showEmptyBranches, updatedAt | null }`; `PUT /settings/catalog` body `{ showEmptyBranches: boolean }` → same shape; admin only (403 otherwise), records `updatedById`.

- [ ] **Step 1: Write the failing tests** in `apps/api/test/catalog.test.ts`:
  - `shows empty branches with a count of 0 by default, and hides them once the switch is off` — with no settings row, `GET /v1/catalog/nodes/floors` children include the fixture's empty siblings with `count: 0`; after `prisma.catalogSettings.create({ data: { showEmptyBranches: false } })` they are gone (`["tiles"]`).
  - `never shows an admin-hidden node, even with empty branches shown` (Review Focus 1) — set a node `hidden: true`; it is absent from its parent's children and from `/catalog/home`, and `GET /v1/catalog/nodes/<it>` is 404.
  - `an empty level answers with empty lists` (Review Focus 3) — pick an empty fixture node: `GET /catalog/nodes/{id}` 200 with `count: 0`, `/products?nodeId=` → `[]`, `/catalog/facets?nodeId=` → `{ facets: [], more: [], price: null }`.
  - `GET /catalog/home shows marked nodes even when empty while the switch is on` (Review Focus 4).
  - Keep the existing hiding tests (`buyers don't see hidden or empty branches…`, `a shortcut child takes its target's count`, `GET /catalog/home returns only non-empty showOnHome nodes`) and make them create the row with `showEmptyBranches: false` first, so they still pin the "off" behaviour.
  - In `apps/admin-api/test/admin.test.ts`: `reads and changes the catalog switch` — GET answers `{ showEmptyBranches: true, updatedAt: null }` with no row (Review Focus 2); PUT `false` as admin answers it and stores `updatedById`; a buyer token gets 403.
- [ ] **Step 2: Run** `cd apps/api && npx vitest run test/catalog.test.ts` and `cd apps/admin-api && npx vitest run test/admin.test.ts`. Expected: the new tests FAIL (no `catalogSettings` model / route).
- [ ] **Step 3: Implement** the model and migration (create table with the defaults; no data row), `catalogSettings()`, the `showEmpty` option in `childrenOf` (one settings read per request: routes that call it more than once pass it in), `/catalog/home` (`count > 0` only when the switch is off), the admin routes and schemas; update the `/catalog/*` descriptions that say empty nodes are left out. Apply locally with `pnpm --filter @stroybazaar/db db:deploy`; run `pnpm api:types`.
- [ ] **Step 4: Run** both test files, then `pnpm test`. Expected: PASS.
- [ ] **Step 5: Commit** `Catalog: an admin switch for showing empty branches (on by default)`.

### Task 2: The switch in admin-app; empty levels on the website and in the buyer app

**Files:**
- Modify: `apps/admin-app/src/app/admin/settings/page.tsx`, `apps/admin-app/src/lib/actions.ts`, `apps/admin-app/src/lib/dictionaries.ts`
- Modify: `apps/app/src/app/catalog/[nodeId]/page.tsx`, `apps/app/src/components/node-cards.tsx`, `apps/app/src/lib/dictionaries.ts`
- Modify: `apps/mobile-app/src/screens/CatalogScreen.tsx` (and the node card component it uses), `apps/mobile-app` i18n files

**Interfaces:**
- Consumes: Task 1's admin-api `GET/PUT /settings/catalog` (generated `AdminApi` types).
- Produces: dictionary key `catalog.emptyNode` = "No offers in your city yet." / "В вашем городе пока нет предложений." / "Дар шаҳри шумо ҳоло пешниҳод нест." in the buyer website and buyer app; admin keys `settings.catalog.title`, `settings.catalog.showEmpty`, `settings.catalog.showEmptyHint` in en/ru/tj.

- [ ] **Step 1: Watch the language check fail**: add the new keys to the English dictionaries of the website and admin-app only and run `pnpm --filter @stroybazaar/app typecheck` and `pnpm --filter @stroybazaar/admin-app typecheck`. Expected: FAIL in `ru` and `tj` (both are typed against `en`). The buyer app's translations (`apps/mobile-app/src/i18n/translations.ts`) are untyped and it has no test runner: after adding its keys, compare the three languages' key sets with a one-off script and record the result in the ledger.
- [ ] **Step 2: Implement**: a Catalog section on the admin Settings page with the switch (same form and action pattern as the sign-in switches, `saveCatalogSettings`), its hint saying what buyers see in each state; on the website and in the app, an unfiltered, unsearched level with no products shows `catalog.emptyNode`, and a node card with `count: 0` shows that text instead of "0 results".
- [ ] **Step 3: Run** `pnpm typecheck && pnpm test`, then `pnpm --filter @stroybazaar/app build && pnpm --filter @stroybazaar/admin-app build`. Expected: PASS.
- [ ] **Step 4: Commit** `Catalog switch in admin-app; empty levels say there are no offers yet`.

### Task 3: Entries that join a live category in a later batch

**Files:**
- Modify: `packages/db/src/catalog-files.ts` (format comment, `GroupEntry`/`SubgroupEntry`/`TypeEntry`/`Shortcut`, `walk`, shortcut check), `packages/db/src/catalog-docs.ts` (show an entry's batch where it differs from its category's)
- Test: `apps/api/test/catalog-files.test.ts` (or the file that tests `readCatalog` today), `apps/api/test/catalog-content.test.ts`

**Interfaces:**
- Produces: optional `batch: <n>` on any group, subgroup, type or shortcut entry; default its parent's; must be ≥ the parent's. An entry whose batch is not approved is left out with everything under it.
- Produces: a shortcut whose target is left out because its batch is not approved fails with `shortcut "<key>" points at "<target>" in batch <n>, which is not approved`; a shortcut into a later batch than its own fails in every read.

- [ ] **Step 1: Write the failing tests**: `holds back an entry from a later batch until that batch is approved` (fixture dir with a batch-1 category whose group has `batch: 2`: absent with `[1]`, present with `[1, 2]` and `"all"`); `refuses an entry whose batch is earlier than its parent's`; `refuses a shortcut into a later batch`; in catalog-content: `loads the approved batches on their own` (`readCatalog(dir)` with the manifest's list).
- [ ] **Step 2: Run** them. Expected: FAIL (`batch` is an unknown key).
- [ ] **Step 3: Implement**; document the field in the format comment and in `docs/development.md` (the product catalog section).
- [ ] **Step 4: Run** the api tests. Expected: PASS.
- [ ] **Step 5: Commit** `Catalog files: entries can join a live category in a later batch`.

### Task 4: Batch 2 (six categories, and the additions to the live seven)

**Files:** Create `packages/db/catalog/{bath,kitchen,doors-windows,hardware,heating-cooling,lighting}.yaml`; modify `labels.yaml`, `units.yaml` (only if a new selling unit is needed), the seven batch-1 files (entries with `batch: 2`), `CHANGELOG.md`; regenerate `docs/catalog` with `pnpm catalog:docs`.

**Interfaces:** Consumes Task 3's entry `batch`. Content rules (enforced by `catalog-content.test.ts`): names in en, ru, tj with `review: [tj]`; icons from `CATALOG_ICONS`; number labels with a unit from `LABEL_UNITS`; exactly one fallback type per category (an `<category>-other` group, as in batch 1); every label and value used; every source name traced in the change log.

- [ ] **Step 1:** Write the categories from the owner's list (spec, "Added during the build"), market-normal for Tajikistan as batch 1 is (GOST where a standard applies, Russian trade names); shared subcategories become shortcuts to batch-1 owners (Bath → Plumbing's fixtures; Kitchen → sinks, mixers, filters; Heating & Cooling → water heaters, pumps).
- [ ] **Step 2: Run** `cd apps/api && npx vitest run test/catalog-content.test.ts test/catalog-docs.test.ts test/catalog-search.test.ts` after each category. Expected: PASS once the docs are regenerated.
- [ ] **Step 3: Commit** in three parts: Bath, Kitchen, Doors & Windows; Hardware, Heating & Cooling, Lighting; the additions to the seven.

### Task 5: Batch 5 (twelve categories)

Same files, rules and checks as Task 4, for Appliances, Blinds & Window Coverings, Christmas, Cleaning, Décor & Furniture, Lawn & Garden, Outdoor Living & Patio, Outdoor Power Equipment, Sheds & Outdoor Structures, Storage & Organization, Smart Home, Snow & Ice Removal. Commit in three parts of four categories.

### Task 6: Demo data across the catalog

**Files:**
- Create: `packages/db/src/demo-data.ts` (exported from `packages/db/src/index.ts`), `packages/db/prisma/demo.ts` (CLI)
- Modify: `packages/db/prisma/seed.ts`, `packages/db/package.json` (`"db:demo": "dotenv -e ../../.env -- tsx prisma/demo.ts"`), root `package.json` (`"db:demo": "pnpm --filter @stroybazaar/db db:demo"`), `docs/development.md`
- Test: `apps/api/test/demo-data.test.ts`

**Interfaces:**
- Produces: `addDemoData(prisma: PrismaClient): Promise<{ suppliers: number; products: number; skipped: number }>` — adds each demo supplier (name, status `verified`, cities, location, phones, languages) when none of that name exists, and each of its products that it lacks; returns what it added and how many products wait for their batch.
- Consumes: the real catalog's product types, units and labels, all batches (`packages/db/catalog`, see `docs/catalog/types/*.md` for each type's required labels).
- Idempotent per product (a supplier's product of the same name is not added twice), and a product whose type is not imported is skipped and counted, so a later run adds it once its batch is approved.

- [ ] **Step 1: Write the failing test** `apps/api/test/demo-data.test.ts` (beforeAll: `resetDatabase()`, `importCatalog(prisma, { dir: <real catalog> })`):
  - `adds demo products with complete, valid specs in every category, in both regions` — after `addDemoData(prisma)`: at least 30 products; every one has a product type and unit that exist, `active: true`, `incomplete: false`, `missingFor(product)` empty and specs that pass `checkSpecs` against the type's labels; with every batch imported, for each of `dushanbe` and `khujand` every category has a listed product from a supplier serving that city; with only batch 1 imported, the batch-1 categories are covered and `skipped` counts the rest.
  - `adds nothing the second time` (Review Focus 5) — a second `addDemoData` returns `{ suppliers: 0, products: 0, skipped: 0 }` with all batches imported, and the counts are unchanged.
- [ ] **Step 2: Run** `cd apps/api && npx vitest run test/demo-data.test.ts`. Expected: FAIL (`addDemoData` is not exported).
- [ ] **Step 3: Implement** about 2 products per category from 6–8 new demo suppliers (some serving both regions), so that each city covers every category; names in en/ru/tj, realistic prices, stock and wholesale tiers; real spec values (no invented standards: use only values the catalog lists). The seed calls `addDemoData` inside its empty-database branch only; `prisma/demo.ts` runs it and prints the result. Document `pnpm db:demo` in `docs/development.md` (section 6).
- [ ] **Step 4: Run** the test, then `pnpm test && pnpm typecheck`. Expected: PASS. Then `pnpm db:demo` on the local database twice: the first run adds the suppliers and products, the second adds nothing.
- [ ] **Step 5: Commit** `Demo data in every catalog category, for both regions`.
