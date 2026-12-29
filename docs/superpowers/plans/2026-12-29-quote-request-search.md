# Quote Request Search Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Buyers find products for a quote request by typing, can ask for items not in the catalog, and moderators can watch all requests.

**Architecture:** A pure matcher in `packages/shared` ranks listed products for a new public api endpoint both buyer apps call. `RfqItem` gains typed-item columns next to an optional product. admin-api gets a read-only `/rfqs` list behind a new admin page.

**Tech Stack:** Prisma/PostgreSQL, Express + Zod OpenAPI (`api.route`), Next.js, Expo, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-29-quote-request-search-design.md`

## Global Constraints

- Installed apps keep working: every returned item has string `productId`, and `productName` and `unit` as LocalizedText. Typed item: `productId: ""`, name and unit the same text in en/ru/tj. Old create bodies stay valid.
- Limits for typed items, trimmed: name 1–200, unit 1–30, description up to 1000 characters.
- Every string in the three languages (en, ru, tj) in each app's dictionary.
- Admin page is view-only. No new dependencies or Postgres extensions.
- Don't reset or delete local dev data; the migration must be additive.
- After any API schema change run `pnpm api:types` and commit the result.

## Review Focus

- Grade typo: "М500" must not match "М400"; words holding a digit are never typo-matched (Task 1).
- Latin "M400" typed for Cyrillic "М400" finds it (Task 1).
- Two typed items with the same name in one request: both are kept and shown (Task 2).
- A slow older search answer arriving after a newer one must not replace it (Tasks 4 and 5).
- Search failing or offline: the buyer can still add a typed item (Tasks 4 and 5).

---

### Task 1: Matcher and search endpoint

**Files:**
- Create: `packages/shared/src/product-search.ts`, `packages/shared/src/product-search.test.ts` (export from `index.ts`)
- Create: `packages/server/src/catalog/suggest.ts` (export from `catalog/index.ts`)
- Modify: `apps/api/src/routes/catalog-tree.ts`, `apps/api/src/schemas.ts`
- Test: `apps/api/test/product-suggestions.test.ts`

**Interfaces:**
- Produces: `foldText(s: string): string`; `type SearchDoc = { id: string; name: string[]; other: string[] }`; `rankProducts(query: string, docs: SearchDoc[], limit?: number): string[]` (ids, best first).
- Produces: `suggestProducts(q: string, opts: { city: City; limit: number })` in packages/server.
- Produces: `GET /v1/catalog/product-suggestions?search&city&limit` (public; `search` 1–100 chars, `limit` 1–20, default 8) → `ProductSuggestion[]` = `{ id, name, unit, supplierName, category: LocalizedText | null }`.

Matching: fold = lowercase, ғ→г ҳ→х қ→к ӯ→у ӣ→и ҷ→ч ё→е, split on anything but letters and digits. In words holding a digit, Latin lookalikes (a b c e h k m o p t x) become Cyrillic. Every query word must match some word of the doc: whole word > prefix > contained > typo; name beats other fields. Typo = edit distance with adjacent swaps, compared with the word and its same-length prefix: at most 1 for words of 4–7 letters, 2 for 8 or more, 0 for shorter words or words with a digit. Ties: shorter name, then id.

- [ ] **Step 1: Failing unit tests** for `rankProducts`, with docs c400 (name "Portland cement M400", "Портландцемент М400", "Сементи М400"), c500 (same with М500), brick ("Brick", "Кирпич", "Хишт"; other "Wall materials"):
  - `"цемент м400"` → `["c400"]`; `"M400 cement"` → `["c400"]`; `"м500"` → `["c500"]`
  - `"кирпчи"`, `"кирпыч"`, `"brik"`, `"хишт"` → `["brick"]`
  - `"wall"` → `["brick"]`; `"цемент болт"`, `"%"`, `""` → `[]`
  - a doc matching by name ranks before one matching by `other`; `limit` is respected
  - `foldText("ҒҲҚӮӢҶЁ")` → `"гхкуиче"`
- [ ] **Step 2:** `pnpm --filter @stroybazaar/shared test` → fails, module missing.
- [ ] **Step 3:** Implement `product-search.ts`; tests pass.
- [ ] **Step 4: Failing API tests** using `seedMarketplace`: a typo in "Portland" finds the cement with its supplier name and unit; inactive products, suspended suppliers' products and other cities' products are absent; empty search → 400 as other invalid queries answer.
- [ ] **Step 5:** Implement `suggestProducts`: load `listedProductWhere(city)` rows, `other` = attributes, category path and spec value names from `catalogDisplay`; unit from `unitNameOf`. Register the route next to `/catalog/subgroups`. Tests pass.
- [ ] **Step 6:** `pnpm api:types`, `pnpm typecheck`, commit.

### Task 2: Typed items in requests (database, api, supplier-api)

**Files:**
- Modify: `packages/db/prisma/schema.prisma`; create migration `20261229120000_rfq_custom_items`
- Modify: `apps/api/src/{schemas,serializers}.ts`, `apps/api/src/routes/rfqs.ts`, `apps/supplier-api/src/{schemas,serializers}.ts`
- Test: `apps/api/test/rfq-orders.test.ts`, `apps/supplier-api/test/supplier.test.ts`

**Interfaces:**
- `RfqItem`: `productId String?`, `product Product?`, `customName String?`, `customUnit String?`, `description String?`.
- `CreateRFQRequest.items[]`: `{ productId, quantity }` or `{ name, unit, description?, quantity }`; both kinds of fields together, or neither, is a validation error.
- `RFQItem` in both APIs adds `custom: boolean`, `description: string | null`.

- [ ] **Step 1: Failing api tests:** a mixed request returns the typed item as `{ productId: "", custom: true, productName: {en,ru,tj all "Лист ОСБ-3"}, unit: {… "лист"}, description: "12 мм", quantity: 20 }` and the product item with `custom: false, description: null`; two typed items of the same name are both kept; name + productId, neither, blank name, missing unit, 201-character name → the validation status the suite already expects; blank description is stored as null; simulate and award work for a request of typed items only (demo totals must be positive: use 100 when the catalog total is 0).
- [ ] **Step 2: Failing supplier-api test:** a supplier serving the city sees the typed item's fields and can quote.
- [ ] **Step 3:** Schema and additive migration, with
  ```sql
  ALTER TABLE "RfqItem" ADD CONSTRAINT "RfqItem_product_or_custom" CHECK (
    ("productId" IS NOT NULL AND "customName" IS NULL AND "customUnit" IS NULL)
    OR ("productId" IS NULL AND "customName" IS NOT NULL AND "customUnit" IS NOT NULL));
  ```
  and the product foreign key kept as RESTRICT on delete.
- [ ] **Step 4:** Implement both APIs; run both suites → pass. `pnpm api:types`, commit.

### Task 3: Admin list and page

**Files:**
- Create: `apps/admin-api/src/routes/rfqs.ts`, `apps/admin-app/src/app/admin/rfqs/page.tsx`
- Modify: `apps/admin-api/src/{app,schemas}.ts`, `apps/admin-app/src/components/{shell,console-ui}.tsx`, `apps/admin-app/src/lib/dictionaries.ts`
- Test: `apps/admin-api/test/rfqs.test.ts`

**Interfaces:**
- Produces: `GET /v1/rfqs?status&custom=true&page&pageSize` (admin only) → `AdminRfqPage` of `{ id, buyerId, buyerPhone, buyerName, city, deliveryLocation, neededBy, status, createdAt, items: [{ productId, name, unit, quantity, custom, description }], quotes: [{ id, supplierId, supplierName, total, deliveryDays, awarded }] }`, newest first. `buyerName` is null when the user has none.

- [ ] **Step 1: Failing tests:** 401 signed out, 403 buyer; newest first; `custom=true` returns only requests holding a typed item, with all their items; status filter; `total` counts the filtered set; the accepted quote has `awarded: true`.
- [ ] **Step 2:** Implement the route following `routes/orders.ts`; tests pass; `pnpm api:types`.
- [ ] **Step 3:** Page following `admin/orders/page.tsx`: filters for status and "Not in catalog"; columns created, buyer (link to `/admin/users/{id}`), city and site, needed by, items (badge and description on typed ones), quotes (supplier, total, days, accepted mark), status. Nav entry "Quote requests" after Orders.
- [ ] **Step 4:** `pnpm typecheck`, commit.

### Task 4: Buyer and supplier websites

**Files:**
- Create: `apps/app/src/components/rfq-product-search.tsx`
- Modify: `apps/app/src/components/rfq-builder.tsx`, `apps/app/src/app/rfqs/{new/page,page,[rfqId]/page}.tsx`, `apps/app/src/lib/{actions,dictionaries}.ts`
- Modify: `apps/supplier-app/src/app/(dashboard)/rfqs/{page,[rfqId]/page}.tsx`, its `lib/dictionaries.ts`

**Interfaces:**
- Produces: server action `searchProducts(search: string): Promise<{ items: Api["ProductSuggestion"][]; failed: boolean }>` using the chosen city.
- Produces: `RfqProductSearch({ excludeIds, onPick(product), onCustom(name) })`.

- [ ] **Step 1:** Search field as an ARIA combobox: 250 ms debounce, arrow keys, Enter picks (never submits the form), Escape closes, answers to older queries ignored. The last option is always "Can't find it? Add «…»", also while loading or after a failure.
- [ ] **Step 2:** Builder: lines are product or typed, each with its own key. Choosing the typed option opens name (filled in), unit and optional description fields. Page no longer loads all products; `?product=` loads that one via `GET /products/{productId}` and ignores it when missing or outside the city.
- [ ] **Step 3:** Request pages on both websites: "Not in catalog" badge and description on typed items; list keys by index.
- [ ] **Step 4:** `pnpm typecheck`; run the site and check by hand: search with a typo, add a product and a typed item, submit, open it as buyer, supplier and moderator; repeat with api stopped to see the typed option still offered. Commit.

### Task 5: Buyer and supplier mobile apps, docs

**Files:**
- Modify: `apps/mobile-app/src/screens/{CreateRFQScreen,RFQDetailScreen}.tsx`, `src/api/client.ts`, `src/i18n/translations.ts`, `docs/openapi.yaml`
- Modify: `apps/supplier-mobile/src/screens/RfqDetailScreen.tsx`, `src/i18n/dictionaries.ts`
- Modify: `docs/api-integration.md`, `README.md`

**Interfaces:**
- Produces: `searchProducts(search: string, city: City): Promise<ProductSuggestion[]>` in the mobile client.

- [ ] **Step 1:** The product modal gets a search input (250 ms debounce, `useQuery` keyed by city and text, so older answers can't show) with the typed option last, and works when the search fails. A typed item shows name, unit and optional description inputs. Remove the full product load and the "no suppliers" screen that depended on it.
- [ ] **Step 2:** Detail screens in both apps show the "Not in catalog" mark and description; list keys by index.
- [ ] **Step 3:** Docs: the new endpoint, typed items, `productId: ""`; release note: run the migration first, and an api rolled back to before this release can't read requests with typed items.
- [ ] **Step 4:** `pnpm typecheck`, `pnpm validate:api`, `pnpm --filter @stroybazaar/mobile-app validate:api`, `pnpm test` → all pass. Check the create screen with `expo start --web`. Commit.
