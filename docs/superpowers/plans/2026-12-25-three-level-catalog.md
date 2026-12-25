# Three-level catalog — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The catalog becomes Category → Group → Subgroup (no departments, no product types), with fields and filters on subgroups; every source category (about 47) is written; demo data fills them in both regions.

**Architecture:** A new migration reshapes the live data (products move to their type's subgroup, type fields merge into `SubgroupLabel`, types and departments go). The catalog files lose `department` and `types`; the importer, server helpers and the four APIs speak subgroups; the supplier, admin and buyer apps follow; then content batches 1–5 and the demo data.

**Tech Stack:** Prisma 6 / Postgres 17, Express + zod-to-openapi, vitest + supertest (`test` schema), Next.js 16 (app, admin-app, supplier-app), Expo (mobile-app, supplier-mobile), YAML catalog files in `packages/db/catalog`.

**Spec:** `docs/superpowers/specs/2026-12-25-three-level-catalog-design.md` (on top of `2026-12-24-product-catalog-design.md` and `2026-12-25-catalog-empty-branches-and-demo-data-design.md`). It supersedes Tasks 4–6 of `docs/superpowers/plans/2026-12-25-catalog-empty-branches-and-demo-data.md`; its Tasks 1–3 (the empty-branches switch, empty-level wording, entry batches) stand.

## Global Constraints

- Branch `product-catalog`; commit by path; no push, merge or deploy without the owner asking.
- One new migration on top of the applied ones; apply with `prisma migrate deploy`; never `migrate dev`, `migrate reset` or editing an applied migration. Before applying it to the local dev database, dump the `public` schema to the scratchpad.
- No compatibility aliases: the branch is unreleased. `productTypeId` → `subgroupId`, `typeNote` → `classNote`, `ProductTypeLabel` → `SubgroupLabel`, `CatalogLevel` = `category | group | subgroup`.
- Every buyer-, supplier- and admin-facing text in en, ru and tj; catalog names carry `review: [tj]`.
- Catalog content rules (enforced by `apps/api/test/catalog-content.test.ts`): unique keys; names in three languages; icons from `CATALOG_ICONS`; number labels with a unit from `LABEL_UNITS`; exactly one catch-all subgroup (`fallback: true`) per category; every label and value used; every source name of the brief traced in `CHANGELOG.md`; a category's place set by `order.yaml`.
- Gates: Task 1 is green on `db`, `server`, `api`, `supplier-api`, `admin-api` (tests and typecheck); the front ends compile again as Tasks 2–4 land; from Task 4 on, `pnpm -r typecheck` and `pnpm -r --workspace-concurrency=1 test` stay green.
- Regenerate API clients with `pnpm api:types`; restore `packages/api-client/src/generated/auth.ts` if only its line endings changed.

## Review Focus

1. **The migration on the real local data:** a type under a pass-through subgroup, a shortcut that points at a type (retargeted to its subgroup), a shortcut at type level (removed), a hidden type, and a product with no type (stays unclassified) must all come out consistent, with no product lost. Test in Task 1.
2. **A supplier moving a product to another subgroup** keeps the values the new subgroup also uses, drops the rest, and recomputes `incomplete`. Test in Task 1.
3. **Subgroup search** finds a subgroup by its own or its group's or category's words, in any language and order ("цемент", "сементи портланд" → Cements), and never returns shortcuts or hidden subgroups. Test in Task 1.
4. **Filters on a group or category spanning subgroups with different fields** count and apply only the fields of the subgroups in view. Test in Task 1 (adapted from today's type tests).
5. **The catch-all subgroup** needs the supplier's `classNote` and puts the product in the catalog team's queue, as the fallback type did. Test in Task 1.

---

### Task 1: The backend speaks three levels (schema, migration, files, import, server, APIs)

**Files:**
- Modify: `packages/db/prisma/schema.prisma`; create `packages/db/prisma/migrations/20261225140000_three_level_catalog/migration.sql`
- Modify: `packages/db/src/catalog-files.ts`, `catalog-import.ts`, `catalog-legacy.ts`, `catalog-docs.ts`, `index.ts`; `packages/db/catalog-fixture/*` (rewritten to three levels; `departments.yaml` removed, `order.yaml` added); `packages/db/catalog/*` (batch 1 converted mechanically, `departments.yaml` → `order.yaml`); `packages/db/prisma/seed.ts`
- Modify: `packages/server/src/catalog/{nodes,products,writes,index}.ts`; rename `types.ts` → `subgroups.ts`
- Modify: `apps/api/src/routes/{catalog,catalog-tree}.ts`, `apps/api/src/{schemas,serializers}.ts`; `apps/supplier-api/src/routes/{catalog,products}.ts`, `apps/supplier-api/src/schemas.ts`; `apps/admin-api/src/routes/{catalog-nodes,catalog-labels}.ts`, `apps/admin-api/src/catalog-schemas.ts`; `packages/shared/src/catalog.ts` (level names, `LABEL_UNITS` gains `kW`, `m³/h`, `dB`, `lm`)
- Test: every catalog test in `apps/api/test`, `apps/supplier-api/test`, `apps/admin-api/test`, `packages/shared/src/catalog.test.ts`; regenerate `packages/api-client/src/generated/*` and `docs/catalog`

**Interfaces:**
- Produces (db): `model SubgroupLabel` (columns of `ProductTypeLabel`, `subgroupId` for `productTypeId`); `Product.subgroupId String?`, `Product.classNote String?`; `enum CatalogLevel { category group subgroup }`; `CatalogNode.parentId` null for categories.
- Produces (files): category file `{ batch, review?, category: { key, n, icon? }, labels?, groups: [ { key, n, icon?, pass?, labels?, batch?, subgroups: [ { key, n, icon?, pass?, labels?, fallback?, batch? } | shortcut ] } | shortcut ] }`; `order.yaml` `{ categories: [key, …] }` gives each category's `sortOrder`; rows `CatalogRows = { nodes, labels, values, units, subgroupLabels }`.
- Produces (server): `subgroupIdsUnder(nodeId, opts)`, `subgroupIdsOf(products)`, `searchSubgroups(text): Promise<{ node, path }[]>`, `loadSubgroupLabels(ids, opts)`, `subgroupLabels(id, opts)`; `CatalogInput`/`CatalogBody` take `subgroupId` and `classNote`.
- Produces (HTTP): api `GET /catalog/subgroups?search=` (was `/catalog/types`), product bodies carry `subgroupId`; supplier-api `GET /catalog/subgroups?search=`, `GET /catalog/subgroups/{subgroupId}` (its merged fields), product create/update take `subgroupId`, `classNote`; admin-api `/catalog/subgroups/{subgroupId}/labels[/{labelId}]` (was `/catalog/types/{typeId}/labels…`), suggestions, incomplete and `/catalog/products/{productId}/move` by subgroup; node routes accept the three levels.

- [ ] **Step 1: Rewrite the fixture and the tests first.** Fixture: categories `building` (Cement › Cements, with a pass-through subgroup), `floors` (Tile › Ceramic & porcelain, catch-all), `hardware` (a shortcut to `cements`), `paint` (batch 2). Adapt every catalog test to subgroups, keeping each test's intent, and add the Review Focus tests: `migration moves products to their type's subgroup and merges the types' fields` (runs the migration SQL's merge on rows seeded in the old shape — builder's call on harness: a SQL function or a script the test calls), `moving a product to another subgroup keeps shared values and recomputes incomplete`, `subgroup search matches the subgroup's, group's or category's words in any language and order`, `facets count only the fields of the subgroups in view`, `the catch-all subgroup needs classNote and lands in the incomplete queue`.
- [ ] **Step 2: Run** `pnpm --filter @stroybazaar/api --filter @stroybazaar/supplier-api --filter @stroybazaar/admin-api test`. Expected: FAIL (old shapes).
- [ ] **Step 3: Implement** schema and migration (merge rule from the spec: required only if every type required it, conditional only if every type had the same condition, optional only if every type had it optional, otherwise recommended; values the union, empty if any type allowed all; filter and page flags OR-ed; shortcuts at a type retargeted to its subgroup, type-level shortcuts removed; departments removed and `ancestorIds` trimmed; enum rebuilt), then files, import, legacy (`LEGACY_SUBGROUP`: cement → `cements`, rebar → `rebar`), docs (`subgroups/<category>.md` replaces `types/<category>.md`), server, routes, schemas. Convert the 7 real files mechanically with the same merge rule (a scratch script; content refined in Task 5).
- [ ] **Step 4: Run** the three API test suites, `pnpm --filter @stroybazaar/db --filter @stroybazaar/server --filter @stroybazaar/api --filter @stroybazaar/supplier-api --filter @stroybazaar/admin-api typecheck`, `pnpm api:types`, `pnpm catalog:docs`. Expected: PASS. Then back up the local `public` schema and run `pnpm --filter @stroybazaar/db db:deploy` on the dev database; check that every product that had a type now has a subgroup, and `pnpm db:catalog` adds nothing it shouldn't.
- [ ] **Step 5: Commit** `Catalog: three levels (categories, groups, subgroups); fields on subgroups; no departments or product types`.

### Task 2: Suppliers pick a subgroup (supplier-app, supplier-mobile)

**Files:** `apps/supplier-app/src/components/{type-picker → subgroup-picker,product-form,spec-fields}.tsx`, `src/lib/actions.ts`, `src/lib/dictionaries.ts`, `src/app/(dashboard)/products/page.tsx`, `src/app/(dashboard)/products/[productId]/page.tsx`; `apps/supplier-mobile/src/components/{TypeSearch → SubgroupSearch,SpecFields}.tsx`, `src/lib/productForm.ts` (+ test), `src/screens/{ProductFormScreen,ProductsScreen}.tsx`, `src/api/client.ts`, `src/i18n/dictionaries.ts`.

**Interfaces:** Consumes Task 1's supplier-api `GET /catalog/subgroups?search=`, `GET /catalog/subgroups/{subgroupId}`, product bodies with `subgroupId`/`classNote`.

- [ ] **Step 1:** Update `apps/supplier-mobile/src/lib/productForm.test.ts` to subgroups (body carries `subgroupId`, a catch-all subgroup requires `classNote`). Run `pnpm --filter @stroybazaar/supplier-mobile test`. Expected: FAIL.
- [ ] **Step 2: Implement**: the picker searches subgroups (results show Category › Group › Subgroup) and can browse category › group › subgroup; the form shows the subgroup's fields; on the catch-all it asks what the product is. Texts en/ru/tj.
- [ ] **Step 3: Run** `pnpm --filter @stroybazaar/supplier-mobile test && pnpm --filter @stroybazaar/supplier-mobile typecheck && pnpm --filter @stroybazaar/supplier-app typecheck && pnpm --filter @stroybazaar/supplier-app build`. Expected: PASS.
- [ ] **Step 4: Commit** `Suppliers classify a product by subgroup`.

### Task 3: Admins manage three levels (admin-app)

**Files:** `apps/admin-app/src/app/admin/catalog/{page.tsx,[nodeId]/page.tsx,labels/*,suggestions/page.tsx,incomplete/page.tsx,review/*}`, `src/lib/{catalog,actions}.ts`, `src/lib/dictionaries.ts`.

**Interfaces:** Consumes Task 1's admin-api routes (node levels, `/catalog/subgroups/{subgroupId}/labels…`, suggestions/incomplete/move by subgroup).

- [ ] **Step 1:** Change the dictionaries' level and type keys in English first; run `pnpm --filter @stroybazaar/admin-app typecheck`. Expected: FAIL in ru/tj and in pages still naming types.
- [ ] **Step 2: Implement**: the tree editor offers category, group, subgroup; a subgroup's page shows and edits its fields (where product types' fields were); suggestions, incomplete products and "move product" work by subgroup. Texts en/ru/tj.
- [ ] **Step 3: Run** `pnpm --filter @stroybazaar/admin-app typecheck && pnpm --filter @stroybazaar/admin-app build`. Expected: PASS.
- [ ] **Step 4: Commit** `Admin catalog pages for three levels`.

### Task 4: Buyers browse three levels (app, mobile-app)

**Files:** `apps/app/src/app/catalog/**`, `src/app/products/[productId]/page.tsx`, `src/components/rfq-builder.tsx`, `src/lib/catalog.ts`; `apps/mobile-app/src/hooks/useCatalog.ts`, `src/screens/{CatalogScreen,ProductDetailScreen,HomeScreen}.tsx`.

**Interfaces:** Consumes Task 1's api (`/catalog/nodes` lists categories, `/catalog/subgroups`, `subgroupId` on products).

- [ ] **Step 1:** Run `pnpm -r typecheck`. Expected: FAIL in app and mobile-app only.
- [ ] **Step 2: Implement**: the catalog root lists categories; breadcrumbs end at the subgroup; the product page's specs come from the subgroup; search suggestions name subgroups.
- [ ] **Step 3: Run** `pnpm -r typecheck && pnpm -r --workspace-concurrency=1 test && pnpm --filter @stroybazaar/app build`; curl the local API for `/v1/catalog/nodes` (categories at the top). Expected: PASS.
- [ ] **Step 4: Commit** `Buyer website and app browse three levels`.

### Task 5: Batch 1 by hand, and the live seven's missing subcategories

**Files:** `packages/db/catalog/{building-materials,electrical,floors,lumber,paint,plumbing,tools}.yaml`, `labels.yaml`, `CHANGELOG.md`, `order.yaml`; `packages/db/src/catalog-docs.ts` (`EXAMPLES` point at subgroups); regenerate `docs/catalog`.

- [ ] **Step 1:** Refine the mechanical conversion: where a subgroup's former types were kinds buyers choose between, add or extend a choice field (as `cable-type` does); merge subgroups the conversion left too thin; keep every legacy id. Add the missing subcategories from the owner's list as `batch: 2` entries (scaffolding, millwork and mouldings, wall panels, ceilings, fencing and gates, plastic sheets, ventilation shortcut; shims, engineered timber, pressure-treated value; stair parts, rubber and garage flooring, hybrid flooring, underfloor-heating shortcut; solar power, fire safety, security systems, batteries, home electronics, electrical tools; irrigation, repair parts, plumbing tools, bidet; decorative finishes; woodworking, wet/dry vacuums, automotive; shortcuts where another category owns the thing).
- [ ] **Step 2: Run** `cd apps/api && npx vitest run test/catalog-content.test.ts test/catalog-docs.test.ts test/catalog-search.test.ts test/catalog-legacy.test.ts` after `pnpm catalog:docs`. Expected: PASS.
- [ ] **Step 3: Commit** `Catalog batch 1 in three levels, with the live categories' missing subcategories (batch 2)`.

### Task 6: Batch 2 — Bath, Kitchen, Doors & Windows, Hardware, Heating & Cooling, Lighting & Ceiling Fans

**Files:** create `packages/db/catalog/{bath,kitchen,doors-windows,hardware,heating-cooling,lighting}.yaml`; modify `labels.yaml`, `order.yaml`, `CHANGELOG.md`; regenerate `docs/catalog`.

Placement follows `CHANGELOG.md`'s plan and the spec: Bath and Kitchen point at Plumbing's fixtures, sinks, mixers and filters; Hardware points at Fastening & Joining (batch 3) with `batch: 3` shortcut entries; Heating & Cooling owns air conditioning, boilers, radiators, underfloor heating, ventilation, heaters, air quality; Lighting owns lamps, fixtures, LED strips, ceiling fans, smart bulbs. Store-navigation entries (Shop All, promotions, gift cards, services, "by room") are dropped and noted in the change log.

- [ ] **Step 1:** Write the six files (and their labels), two or three at a time.
- [ ] **Step 2: Run** the content, docs and search tests after `pnpm catalog:docs`. Expected: PASS.
- [ ] **Step 3: Commit** in two parts: Bath, Kitchen, Doors & Windows; Hardware, Heating & Cooling, Lighting.

### Task 7: Batch 3 — industrial core

Same files, rules and checks as Task 6, for Fastening & Joining; Pipe, Tubing, Hose & Fittings; Electrical Power & Control; Flow & Level Control; Pressure & Temperature Control; Power Transmission; Raw Materials; Sealing; Lubricating; Abrading & Polishing; Sawing & Cutting; Measuring & Inspecting; Fabricating. Hand Tools, Hardware, Heating & Cooling and Lighting's industrial halves fold into Tools, Hardware, Heating & Cooling and Lighting & Ceiling Fans as `batch: 3` entries. Commit in three parts.

### Task 8: Batch 4 — industrial supplies

Same, for Safety Supplies, Material Handling, Pulling & Lifting, Suspending, Filtering, Shipping, Office Supplies & Signs, Furniture & Storage, Facility & Grounds; Janitorial folds into Cleaning (batch 5) and Plumbing as entries of the right batch. Commit in two parts.

### Task 9: Batch 5 — home and outdoor living

Same, for Appliances, Blinds & Window Coverings, New Year & Holidays (source "Christmas"), Cleaning, Décor & Furniture, Lawn & Garden, Outdoor Living & Patio, Outdoor Power Equipment, Sheds & Outdoor Structures, Storage & Organization, Smart Home, Snow & Ice Removal. Commit in three parts.

### Task 10: Demo data across the catalog

**Files:** create `packages/db/src/demo-data.ts` (exported), `packages/db/prisma/demo.ts`; modify `packages/db/prisma/seed.ts`, `packages/db/package.json` and root `package.json` (`db:demo`), `docs/development.md`. Test: `apps/api/test/demo-data.test.ts`.

**Interfaces:** `addDemoData(prisma): Promise<{ suppliers: number; products: number; skipped: number }>`: adds each demo supplier missing by name, and each of its products missing by (supplier, English name); a product whose subgroup is not imported is skipped and counted.

- [ ] **Step 1: Write the failing test**: with every batch imported, every category has a listed, complete product (`missingFor` empty, specs valid for its subgroup) from a supplier serving `dushanbe` and one serving `khujand`; with only batch 1, the batch-1 categories are covered and `skipped` counts the rest; a second run adds nothing.
- [ ] **Step 2: Run** `cd apps/api && npx vitest run test/demo-data.test.ts`. Expected: FAIL (`addDemoData` missing).
- [ ] **Step 3: Implement** about 2 products per category from 8–10 demo suppliers (some serving both regions); the seed calls it only for an empty database; `pnpm db:demo` adds it on purpose.
- [ ] **Step 4: Run** the test, `pnpm -r typecheck`, `pnpm -r --workspace-concurrency=1 test`; then `pnpm db:demo` twice on the local database (second run adds nothing). Expected: PASS.
- [ ] **Step 5: Commit** `Demo data in every catalog category, for both regions`.
