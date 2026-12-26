# Campaigns Part 1 (Switches, Product Deals, Honest Checkout) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Suppliers the admin allows run percent-off and fixed-price campaigns on their products; buyers see the deals; the web and mobile carts show exactly what checkout charges; checkout refuses silent price changes.

**Architecture:** A generic feature-flag store and a `PromotionSettings` row (packages/db, packages/server). Campaign rules shared in packages/server, used by supplier-api (create, cancel, end), admin-api (approve, reject, switches) and the buyer API (deal lookup, pricing). One pricing function in apps/api prices product payloads, a new `POST /cart/price`, and `POST /orders`. The websites and the buyer mobile app only display what the APIs return.

**Tech Stack:** pnpm + turbo, Prisma 6 / Postgres 17, Express + zod (`@stroybazaar/server` router), vitest + supertest, Next.js 16, Expo (React Native), openapi-typescript (`pnpm api:types`).

**Spec:** `docs/superpowers/specs/2026-12-25-campaigns-and-sponsored-spots-design.md` (this plan is its delivery part 1).

## Global Constraints

- Feature keys in part 1: `campaigns`, `deal.percent`, `deal.fixedPrice`. Modes `off | chosen | all`, default `off`. `all` = verified suppliers only; `chosen` = picked suppliers that aren't suspended; a suspended supplier never has a feature; a `deal.*` key also needs `campaigns`. No access → `403 FEATURE_OFF`.
- `PromotionSettings` defaults: `maxDiscountPercent` 50 (admin may set 1–90), `campaignsNeedApproval` true. (`spotsFree` arrives with part 3.)
- Turning a feature off pauses its campaigns at once (no deal applied, state `paused`); nothing is deleted.
- Campaign: title localized like product names; kind `percent` (one `percent`, 1–max) or `fixedPrice` (a `salePrice` per product, > 0, < the product's retail price, discount ≤ max %); `startsOn` ≥ today, `endsOn` ≥ `startsOn`, at most 90 days inclusive; only the supplier's own active products, 1–200.
- A product is in at most one pending or approved campaign on any day (overlap → `409 PRODUCT_IN_CAMPAIGN` with `details.productIds`). Overlap checks run under a per-supplier transaction lock.
- Creating submits the campaign (no separate draft; the supplier-app form is the draft): status `pending` when approval is on, else `approved`. States shown: `pending`, `scheduled`, `running`, `paused`, `ended`, `rejected`, `cancelled`. A supplier cancels `pending`/`scheduled`; ends `running`/`paused` early (status `ended`, applies at once). An admin approves `pending` (refused with `409 TOO_LATE` once `endsOn` < today) or rejects it with a note.
- Dates are Tajikistan time (UTC+5, no daylight saving); `startsOn`/`endsOn` are whole days, inclusive.
- Price lock: while a product is in a pending or approved campaign whose `endsOn` ≥ today, a PATCH that **changes** its retail price or wholesale tiers is refused with `409 IN_CAMPAIGN`, in supplier-api and in apps/api `PATCH /products/{productId}`. Unchanged values in a full-form save pass.
- Pricing per line: base = `unitPriceFor(product, quantity)`; percent → `roundMoney(base × (100 − p) / 100)`; fixed → the lower of base and `salePrice`. A deal that doesn't lower the base leaves `campaignId` null. Order total = `roundMoney(Σ unitPrice × quantity)` as today; commission unchanged (total × rate).
- `POST /cart/price` takes no city: in part 1 a price doesn't depend on the city (the spec lists one; the cart already knows which suppliers serve the buyer's city).
- `POST /orders` takes an optional `expectedTotal`; when sent and the computed total differs, `409 PRICES_CHANGED` with `details: { total, lines }`. Both our clients send it; omitting it keeps today's behaviour.
- Buyer-facing copy in en / ru / tj (Russian default); the "Deal" wording is reviewed by the owner later.
- Migrations: hand-written `migration.sql`, applied with `migrate deploy` (never `migrate dev`, it drops `Product_specs_gin`; tests apply migrations themselves). Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; commit by path.

## Review Focus

1. **Midnight in Tajikistan:** a campaign ending 14 Feb applies until 23:59 on 14 Feb UTC+5 (18:59 UTC) and not after. Pinned in Task 2 (`tajikToday`) and Task 4 (`activeDeals` on its first and last day).
2. **Two campaigns created at once with the same product** (two tabs, double click): only one is created. Pinned in Task 2 (parallel creates).
3. **Kill switch mid-cart:** the admin turns `deal.percent` off between cart and checkout; the order is refused with the new total, not charged silently. Pinned in Task 4.
4. **Full-form saves:** supplier-app and supplier-mobile send price and tiers on every save; an unchanged price must not trip the lock. Pinned in Task 3.
5. **A tier cheaper than the sale price:** a fixed price of 69 doesn't raise a 68 tier; the line carries no campaign. Pinned in Task 4's pricing unit test.

---

### Task 1: Feature switches and promotion settings

**Files:**
- Modify: `packages/db/prisma/schema.prisma`; create `packages/db/prisma/migrations/20261225160000_feature_flags/migration.sql`
- Create: `packages/server/src/features.ts`, `packages/server/src/promotion-settings.ts`; modify `packages/server/src/index.ts`
- Create: `apps/admin-api/src/routes/promotion.ts`; modify `apps/admin-api/src/schemas.ts`, `apps/admin-api/src/app.ts` (register)
- Modify: `apps/supplier-api/src/schemas.ts` (`Me.supplier.features`), `apps/supplier-api/src/routes/account.ts`
- Test: `apps/admin-api/test/promotion.test.ts`, `apps/supplier-api/test/supplier.test.ts`

**Interfaces:**
- Produces (packages/server):
  - `FEATURE_KEYS = ["campaigns", "deal.percent", "deal.fixedPrice"] as const`, `type FeatureKey`, `type FeatureMode = "off" | "chosen" | "all"`
  - `type FeatureFlagValue = { key: FeatureKey; mode: FeatureMode; supplierIds: string[]; updatedAt: Date | null; updatedById: string | null }`
  - `loadFeatureFlags(db?: Prisma.TransactionClient): Promise<FeatureFlagValue[]>` (every key, defaults filled in)
  - `saveFeatureFlags(flags: { key: FeatureKey; mode: FeatureMode; supplierIds: string[] }[], adminId: string): Promise<FeatureFlagValue[]>`
  - `hasFeature(flags: FeatureFlagValue[], supplier: { id: string; status: SupplierStatus }, key: FeatureKey): boolean` (pure)
  - `featuresOf(supplier: { id: string; status: SupplierStatus }, db?): Promise<FeatureKey[]>`
  - `assertFeature(supplier: { id: string; status: SupplierStatus }, key: FeatureKey, db?): Promise<void>` → `403 FEATURE_OFF`
  - `loadPromotionSettings(db?)`, `savePromotionSettings(values: { maxDiscountPercent: number; campaignsNeedApproval: boolean }, adminId: string)` returning `{ maxDiscountPercent; campaignsNeedApproval; updatedAt: Date | null; updatedById: string | null }`
- Produces (admin-api): `GET /settings/promotion`, `PUT /settings/promotion` with body `{ flags: [{ key, mode, supplierIds }], maxDiscountPercent, campaignsNeedApproval }`; response adds `suppliers: [{ id, name, status }]` per flag and `updatedBy`.
- Produces (supplier-api): `GET /me` → `supplier.features: FeatureKey[]`.

- [ ] **Step 1: Write the failing tests.** In `apps/admin-api/test/promotion.test.ts` (reset tables like catalog-nodes.test.ts; an admin and a buyer token; suppliers A verified, P pending):

```ts
it("promotion switches start off, and admins save modes, chosen suppliers and limits", async () => {
  const start = await http().get("/v1/settings/promotion").set(admin).expect(200);
  expect(start.body).toMatchObject({ maxDiscountPercent: 50, campaignsNeedApproval: true });
  expect(start.body.flags.map((f: { key: string; mode: string }) => [f.key, f.mode])).toEqual([["campaigns", "off"], ["deal.percent", "off"], ["deal.fixedPrice", "off"]]);

  const body = { flags: [{ key: "campaigns", mode: "chosen", supplierIds: [A.id, P.id] }, { key: "deal.percent", mode: "all", supplierIds: [] }, { key: "deal.fixedPrice", mode: "off", supplierIds: [] }], maxDiscountPercent: 30, campaignsNeedApproval: false };
  const saved = await http().put("/v1/settings/promotion").set(admin).send(body).expect(200);
  expect(saved.body).toMatchObject({ maxDiscountPercent: 30, campaignsNeedApproval: false });
  expect(saved.body.flags[0].suppliers.map((s: { id: string }) => s.id).sort()).toEqual([A.id, P.id].sort());
  expect((await http().get("/v1/settings/promotion").set(admin).expect(200)).body).toEqual(saved.body);

  expect((await http().put("/v1/settings/promotion").set(admin).send({ ...body, flags: [{ key: "campaigns", mode: "chosen", supplierIds: ["nobody"] }] }).expect(422)).body.code).toBe("UNKNOWN_SUPPLIER");
  for (const maxDiscountPercent of [0, 95]) await http().put("/v1/settings/promotion").set(admin).send({ ...body, maxDiscountPercent }).expect(422);
  await http().get("/v1/settings/promotion").set(buyer).expect(403);
});
```

In `apps/supplier-api/test/supplier.test.ts`:

```ts
it("GET /me lists the supplier's features: all means verified, chosen means picked and not suspended, deals need campaigns", async () => {
  const features = async (token: string) => (await http().get("/v1/me").set(bearer(token)).expect(200)).body.supplier.features;
  expect(await features(staffToken)).toEqual([]);
  await saveFeatureFlags([{ key: "campaigns", mode: "all", supplierIds: [] }, { key: "deal.percent", mode: "chosen", supplierIds: [supplierId] }], adminId);
  expect(await features(staffToken)).toEqual(["campaigns", "deal.percent"]);
  // A pending supplier: not in "all", but in "chosen" when picked.
  await prisma.supplier.update({ where: { id: supplierId }, data: { status: "pending" } });
  expect(await features(staffToken)).toEqual([]);
  await saveFeatureFlags([{ key: "campaigns", mode: "chosen", supplierIds: [supplierId] }, { key: "deal.percent", mode: "chosen", supplierIds: [supplierId] }], adminId);
  expect(await features(staffToken)).toEqual(["campaigns", "deal.percent"]);
  // Deals without campaigns count for nothing.
  await saveFeatureFlags([{ key: "campaigns", mode: "off", supplierIds: [] }], adminId);
  expect(await features(staffToken)).toEqual([]);
});
```

(`saveFeatureFlags` saves only the keys it is given; `adminId` is any user id the test creates.)

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm --filter @stroybazaar/admin-api test -- promotion` and `pnpm --filter @stroybazaar/supplier-api test -- supplier`
Expected: FAIL: 404 on `/v1/settings/promotion`; `saveFeatureFlags` is not exported.

- [ ] **Step 3: Schema and migration.** `enum FeatureMode { off chosen all }`; `FeatureFlag { key String @id; mode FeatureMode @default(off); updatedAt DateTime @updatedAt; updatedById String?; suppliers FeatureFlagSupplier[] }`; `FeatureFlagSupplier { key; flag (onDelete Cascade); supplierId; supplier (onDelete Cascade); @@id([key, supplierId]); @@index([supplierId]) }`; `PromotionSettings { id Int @id @default(1); maxDiscountPercent Int @default(50); campaignsNeedApproval Boolean @default(true); updatedAt DateTime @updatedAt; updatedById String? }`. Write the SQL by hand in the migration folder (CREATE TYPE, CREATE TABLE, foreign keys, index); it must not touch `Product_specs_gin`. Run `pnpm --filter @stroybazaar/db db:generate`.

- [ ] **Step 4: Implement** `features.ts` and `promotion-settings.ts` (pattern: `packages/server/src/catalog/settings.ts`), the two admin routes (log the change like `/settings/catalog`), and `features` on supplier-api `/me` (via `featuresOf`).

- [ ] **Step 5: Run the tests to verify they pass**

Run: `pnpm --filter @stroybazaar/admin-api test` and `pnpm --filter @stroybazaar/supplier-api test`
Expected: PASS, every test in both suites.

- [ ] **Step 6: Commit**

```bash
git add packages/db/prisma/schema.prisma packages/db/prisma/migrations/20261225160000_feature_flags packages/server/src/features.ts packages/server/src/promotion-settings.ts packages/server/src/index.ts apps/admin-api/src apps/admin-api/test/promotion.test.ts apps/supplier-api/src/schemas.ts apps/supplier-api/src/routes/account.ts apps/supplier-api/test/supplier.test.ts
git commit -m "Feature switches and promotion settings for suppliers"
```

### Task 2: Campaigns: create, cancel, end, approve, reject

**Files:**
- Modify: `packages/db/prisma/schema.prisma`; create `packages/db/prisma/migrations/20261225170000_campaigns/migration.sql`
- Create: `packages/shared/src/dates.ts` (+ export from `packages/shared/src/index.ts`), test `packages/shared/src/dates.test.ts`
- Create: `packages/server/src/campaigns.ts`; modify `packages/server/src/index.ts`
- Create: `apps/supplier-api/src/routes/campaigns.ts`; modify `apps/supplier-api/src/schemas.ts`, `apps/supplier-api/src/app.ts`
- Modify: `apps/admin-api/src/routes/promotion.ts`, `apps/admin-api/src/schemas.ts`
- Test: `apps/supplier-api/test/campaigns.test.ts`, `apps/admin-api/test/promotion.test.ts`

**Interfaces:**
- Consumes: Task 1's `assertFeature`, `loadFeatureFlags`, `hasFeature`, `loadPromotionSettings`.
- Produces (packages/shared): `tajikToday(now?: Date): string` (YYYY-MM-DD at UTC+5), `addDays(day: string, n: number): string`, `daysInclusive(from: string, to: string): number`.
- Produces (packages/server):
  - `type CampaignState = "pending" | "scheduled" | "running" | "paused" | "ended" | "rejected" | "cancelled"`
  - `campaignState(c: { status: CampaignStatus; startsOn: Date; endsOn: Date; kind: CampaignKind }, today: string, live: boolean): CampaignState` (`live` = the supplier has `campaigns` and the kind's key now)
  - `dealKey(kind: CampaignKind): FeatureKey` (`percent` → `deal.percent`, `fixedPrice` → `deal.fixedPrice`)
  - `lockingCampaignIds(productId: string, today: string, db?): Promise<string[]>` (pending or approved, `endsOn` ≥ today)
- Produces (supplier-api): `GET /campaigns`, `GET /campaigns/{campaignId}`, `POST /campaigns` (body `{ title, kind, percent?, startsOn, endsOn, products: [{ productId, salePrice? }] }`), `POST /campaigns/{campaignId}/cancel`, `POST /campaigns/{campaignId}/end`. A campaign payload: `{ id, title, kind, percent, startsOn, endsOn, state, reviewNote, products: [{ productId, name, price, salePrice }] }`.
- Produces (admin-api): `GET /campaigns?status=&supplierId=` (payload + `supplier: { id, name }`), `POST /campaigns/{campaignId}/approve`, `POST /campaigns/{campaignId}/reject` (body `{ note }`, 1–500 chars).

- [ ] **Step 1: Write the failing tests.**

`packages/shared/src/dates.test.ts`:

```ts
it("tajikToday turns over at 19:00 UTC", () => {
  expect(tajikToday(new Date("2026-02-14T18:59:59Z"))).toBe("2026-02-14");
  expect(tajikToday(new Date("2026-02-14T19:00:00Z"))).toBe("2026-02-15");
  expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
  expect(daysInclusive("2026-02-01", "2026-02-14")).toBe(14);
});
```

`apps/supplier-api/test/campaigns.test.ts` (setup like supplier.test.ts: a verified supplier with staff (`staff` headers), another supplier with `othersProduct`, an admin user `adminId`, the fixture catalog, products `cement` 78 TJS with tier 100→72 and `blocks` 11 TJS; all three features `all`; `today = tajikToday()`; `create(body)` posts `{ title: t("Winter sale"), ...body }` to `/v1/campaigns` as staff; `list()` returns `GET /v1/campaigns`'s body):

```ts
it("a supplier with the features creates a percent campaign that waits for approval", async () => {
  const res = await create({ kind: "percent", percent: 15, startsOn: today, endsOn: addDays(today, 13), products: [{ productId: cement.id }] }).expect(201);
  expect(res.body).toMatchObject({ kind: "percent", percent: 15, state: "pending", products: [{ productId: cement.id, price: 78, salePrice: null }] });
  expect((await list()).map((c: { id: string }) => c.id)).toEqual([res.body.id]);
});

it("refuses a campaign without the feature, outside the limits, with others' products or overlapping products", async () => {
  await saveFeatureFlags([{ key: "deal.fixedPrice", mode: "off", supplierIds: [] }], adminId);
  expect((await create({ kind: "fixedPrice", startsOn: today, endsOn: today, products: [{ productId: cement.id, salePrice: 69 }] }).expect(403)).body.code).toBe("FEATURE_OFF");
  await saveFeatureFlags([{ key: "deal.fixedPrice", mode: "all", supplierIds: [] }], adminId);
  const cases: [object, string][] = [
    [{ kind: "percent", percent: 51, products: [{ productId: cement.id }] }, "BAD_PERCENT"],
    [{ kind: "fixedPrice", products: [{ productId: cement.id, salePrice: 78 }] }, "BAD_SALE_PRICE"],
    [{ kind: "fixedPrice", products: [{ productId: cement.id, salePrice: 38 }] }, "BAD_SALE_PRICE"], // −51%
    [{ kind: "percent", percent: 10, startsOn: addDays(today, -1), products: [{ productId: cement.id }] }, "BAD_DATES"],
    [{ kind: "percent", percent: 10, endsOn: addDays(today, 90), products: [{ productId: cement.id }] }, "TOO_LONG"],
    [{ kind: "percent", percent: 10, products: [{ productId: othersProduct.id }] }, "UNKNOWN_PRODUCT"],
  ];
  for (const [body, code] of cases) expect((await create({ startsOn: today, endsOn: today, ...body }).expect(422)).body.code, code).toBe(code);

  await create({ kind: "percent", percent: 10, startsOn: today, endsOn: addDays(today, 6), products: [{ productId: cement.id }] }).expect(201);
  const overlap = await create({ kind: "fixedPrice", startsOn: addDays(today, 6), endsOn: addDays(today, 8), products: [{ productId: cement.id, salePrice: 70 }] }).expect(409);
  expect(overlap.body).toMatchObject({ code: "PRODUCT_IN_CAMPAIGN", details: { productIds: [cement.id] } });
  await create({ kind: "fixedPrice", startsOn: addDays(today, 7), endsOn: addDays(today, 8), products: [{ productId: cement.id, salePrice: 70 }] }).expect(201);
});

it("creates only one of two campaigns sent at once for the same product", async () => {
  const body = { kind: "percent", percent: 10, startsOn: today, endsOn: today, products: [{ productId: blocks.id }] };
  const codes = (await Promise.all([create(body), create(body)])).map((r) => r.status).sort();
  expect(codes).toEqual([201, 409]);
});

it("cancels before the start and ends early while running", async () => {
  await savePromotionSettings({ maxDiscountPercent: 50, campaignsNeedApproval: false }, adminId);
  const later = (await create({ kind: "percent", percent: 10, startsOn: addDays(today, 3), endsOn: addDays(today, 5), products: [{ productId: blocks.id }] }).expect(201)).body;
  expect(later.state).toBe("scheduled");
  expect((await http().post(`/v1/campaigns/${later.id}/cancel`).set(staff).expect(200)).body.state).toBe("cancelled");
  const now = (await create({ kind: "percent", percent: 10, startsOn: today, endsOn: addDays(today, 5), products: [{ productId: blocks.id }] }).expect(201)).body;
  expect(now.state).toBe("running");
  expect((await http().post(`/v1/campaigns/${now.id}/cancel`).set(staff).expect(409)).body.code).toBe("WRONG_STATE");
  expect((await http().post(`/v1/campaigns/${now.id}/end`).set(staff).expect(200)).body.state).toBe("ended");
  // Turning the kind off pauses a running campaign.
  const again = (await create({ kind: "percent", percent: 10, startsOn: today, endsOn: today, products: [{ productId: cement.id }] }).expect(201)).body;
  await saveFeatureFlags([{ key: "deal.percent", mode: "off", supplierIds: [] }], adminId);
  expect((await http().get(`/v1/campaigns/${again.id}`).set(staff).expect(200)).body.state).toBe("paused");
});
```

In `apps/admin-api/test/promotion.test.ts`:

```ts
it("approves or rejects pending campaigns, and lists each campaign's state", async () => {
  const pending = await seedCampaign({ status: "pending", startsOn: today, endsOn: today });
  const other = await seedCampaign({ status: "pending", startsOn: addDays(today, 2), endsOn: addDays(today, 3) });
  const queue = await http().get("/v1/campaigns?status=pending").set(admin).expect(200);
  expect(queue.body.map((c: { id: string }) => c.id).sort()).toEqual([pending.id, other.id].sort());
  expect((await http().post(`/v1/campaigns/${pending.id}/approve`).set(admin).expect(200)).body.state).toBe("running");
  const rejected = await http().post(`/v1/campaigns/${other.id}/reject`).set(admin).send({ note: "Prices look raised before the sale" }).expect(200);
  expect(rejected.body).toMatchObject({ state: "rejected", reviewNote: "Prices look raised before the sale" });
  expect((await http().post(`/v1/campaigns/${other.id}/approve`).set(admin).expect(409)).body.code).toBe("WRONG_STATE");
  const stale = await seedCampaign({ status: "pending", startsOn: addDays(today, -3), endsOn: addDays(today, -1) });
  expect((await http().post(`/v1/campaigns/${stale.id}/approve`).set(admin).expect(409)).body.code).toBe("TOO_LATE");
});
```

(`seedCampaign` creates a percent campaign with `prisma.campaign.create` for a verified supplier whose features are all `all`.)

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm --filter @stroybazaar/shared test -- dates`, `pnpm --filter @stroybazaar/supplier-api test -- campaigns`, `pnpm --filter @stroybazaar/admin-api test -- promotion`
Expected: FAIL: `tajikToday` not exported; 404 on `/v1/campaigns`.

- [ ] **Step 3: Schema and migration.** `enum CampaignKind { percent fixedPrice }`; `enum CampaignStatus { pending approved rejected cancelled ended }`; `Campaign { id cuid; supplierId → Supplier; title Json; kind; percent Int?; startsOn DateTime @db.Date; endsOn DateTime @db.Date; status; reviewNote String?; reviewedById String?; reviewedAt DateTime?; endedAt DateTime?; createdAt; updatedAt; products CampaignProduct[]; @@index([supplierId, endsOn]); @@index([status, endsOn]) }`; `CampaignProduct { campaignId (onDelete Cascade); productId → Product; salePrice Decimal? @db.Decimal(12, 2); @@id([campaignId, productId]); @@index([productId]) }`. Hand-written SQL as in Task 1.

- [ ] **Step 4: Implement** the dates helpers, `campaigns.ts` and the routes. `POST /campaigns` runs in `prisma.$transaction` that first takes `SELECT pg_advisory_xact_lock(hashtext(<supplierId>))`, then checks overlap (pending or approved campaigns of these products whose date ranges intersect) and creates. Lists are newest first.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `pnpm --filter @stroybazaar/shared test`, `pnpm --filter @stroybazaar/supplier-api test`, `pnpm --filter @stroybazaar/admin-api test`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add packages/db/prisma packages/shared/src/dates.ts packages/shared/src/dates.test.ts packages/shared/src/index.ts packages/server/src/campaigns.ts packages/server/src/index.ts apps/supplier-api/src apps/supplier-api/test/campaigns.test.ts apps/admin-api/src apps/admin-api/test/promotion.test.ts
git commit -m "Suppliers create percent and fixed-price campaigns; admins approve them"
```

### Task 3: Prices are locked while a campaign counts on them

**Files:**
- Modify: `packages/server/src/campaigns.ts` (add `assertPricesUnlocked`)
- Modify: `apps/supplier-api/src/routes/products.ts` (PATCH), `apps/api/src/routes/catalog.ts` (PATCH `/products/{productId}`)
- Test: `apps/supplier-api/test/campaigns.test.ts`, `apps/api/test/rfq-orders.test.ts` (or a new `apps/api/test/deals.test.ts` if Task 4 creates it first — builder's call)

**Interfaces:**
- Consumes: Task 2's `lockingCampaignIds`, `tajikToday`.
- Produces: `assertPricesUnlocked(product: { id: string; price: Prisma.Decimal; wholesaleTiers: { minQty: number; pricePerUnit: Prisma.Decimal }[] }, change: { price?: number; wholesaleTiers?: { minQty: number; pricePerUnit: number }[] }, db?): Promise<void>` → `409 IN_CAMPAIGN` with `details.campaignIds` when the price or the tier set (compared by minQty and price, order-insensitive) changes.

- [ ] **Step 1: Write the failing test** in `apps/supplier-api/test/campaigns.test.ts`:

```ts
it("a product in a pending, scheduled or running campaign keeps its price and tiers; other edits save", async () => {
  const campaign = (await create({ kind: "percent", percent: 10, startsOn: addDays(today, 2), endsOn: addDays(today, 4), products: [{ productId: cement.id }] }).expect(201)).body;
  const patch = (body: object) => http().patch(`/v1/products/${cement.id}`).set(staff).send(body);
  expect((await patch({ price: 80 }).expect(409)).body).toMatchObject({ code: "IN_CAMPAIGN", details: { campaignIds: [campaign.id] } });
  expect((await patch({ wholesaleTiers: [{ minQty: 100, pricePerUnit: 70 }] }).expect(409)).body.code).toBe("IN_CAMPAIGN");
  // A full-form save with the same price and tiers goes through.
  await patch({ price: 78, wholesaleTiers: [{ minQty: 100, pricePerUnit: 72 }], name: t("Cement M400 fresh") }).expect(200);
  await http().post(`/v1/campaigns/${campaign.id}/cancel`).set(staff).expect(200);
  await patch({ price: 80 }).expect(200);
});
```

and one in the buyer API tests: the same `PATCH /v1/products/{id}` with a changed price for a product in a pending campaign → `409 IN_CAMPAIGN`.

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @stroybazaar/supplier-api test -- campaigns` and `pnpm --filter @stroybazaar/api test -- <file>`
Expected: FAIL: PATCH answers 200.

- [ ] **Step 3: Implement** `assertPricesUnlocked` and call it in both PATCH handlers before the update.

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm --filter @stroybazaar/supplier-api test` and `pnpm --filter @stroybazaar/api test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/server/src/campaigns.ts apps/supplier-api/src/routes/products.ts apps/api/src/routes/catalog.ts apps/supplier-api/test/campaigns.test.ts apps/api/test
git commit -m "A product's price stays put while a campaign counts on it"
```

### Task 4: Deals in product payloads, cart pricing and checkout

**Files:**
- Modify: `packages/db/prisma/schema.prisma`; create `packages/db/prisma/migrations/20261225180000_order_line_deals/migration.sql`
- Modify: `packages/server/src/campaigns.ts` (add `activeDeals`)
- Modify: `apps/api/src/pricing.ts`, `apps/api/src/serializers.ts` (`forDisplay` attaches deals; `serializeProduct` emits them), `apps/api/src/routes/orders.ts`, `apps/api/src/schemas.ts`
- Create: `apps/api/src/routes/campaigns.ts` (`GET /campaigns/{campaignId}`, `POST /cart/price`); register in `apps/api/src/app.ts`
- Test: `apps/api/test/pricing.test.ts` (pure), `apps/api/test/deals.test.ts`

**Interfaces:**
- Consumes: Task 1's flags; Task 2's campaign tables, `dealKey`, `tajikToday`.
- Produces (packages/server): `type ActiveDeal = { campaignId: string; kind: CampaignKind; percent: number | null; salePrice: Prisma.Decimal | null; endsOn: string; title: Prisma.JsonValue }`; `activeDeals(productIds: string[], today: string, db?): Promise<Map<string, ActiveDeal>>` (approved, `startsOn` ≤ today ≤ `endsOn`, supplier not suspended and live for the kind).
- Produces (apps/api/src/pricing.ts):
  - `dealUnitPrice(base: Prisma.Decimal, deal: Pick<ActiveDeal, "kind" | "percent" | "salePrice"> | undefined): Prisma.Decimal`
  - `type PricedLine = { productId: string; quantity: number; regularUnitPrice: Prisma.Decimal; unitPrice: Prisma.Decimal; campaignId: string | null }`
  - `priceLines(lines: { product: Priced & { id: string }; quantity: number }[], deals: Map<string, ActiveDeal>): { lines: PricedLine[]; total: Prisma.Decimal; saved: Prisma.Decimal }`
- Produces (buyer API):
  - `Product.deal: { campaignId, kind, percent, salePrice, endsOn, title } | null` and `Product.dealPrice: number | null` (one unit's price after the deal; null without a deal that lowers it)
  - `POST /cart/price` body `{ lines: [{ productId, quantity }] }` → `{ suppliers: [{ supplierId, lines: [{ productId, quantity, regularUnitPrice, unitPrice, campaignId }], total, saved }], unavailable: string[] }` (no sign-in)
  - `GET /campaigns/{campaignId}?city=` → `{ id, title, kind, percent, startsOn, endsOn, supplier: { id, name }, products: Product[] }` for a running, live campaign; else 404
  - `CreateOrderRequest.expectedTotal?: number`; `OrderLine.regularUnitPrice: number`, `OrderLine.campaignId: string | null`; `409 PRICES_CHANGED` with `details: { total, lines }`

- [ ] **Step 1: Write the failing tests.**

`apps/api/test/pricing.test.ts` (pure, `Prisma.Decimal` values):

```ts
const cement = { id: "c", price: d(78), wholesaleTiers: [{ minQty: 100, pricePerUnit: d(72) }, { minQty: 500, pricePerUnit: d(68) }] };
const percent = (p: number) => new Map([["c", { campaignId: "k", kind: "percent", percent: p, salePrice: null, endsOn: "2026-02-14", title: {} }]]);
const fixed = (s: number) => new Map([["c", { campaignId: "k", kind: "fixedPrice", percent: null, salePrice: d(s), endsOn: "2026-02-14", title: {} }]]);

it("a percent deal applies to the price the quantity reaches", () => {
  const { lines, total, saved } = priceLines([{ product: cement, quantity: 150 }], percent(15));
  expect(lines[0]).toMatchObject({ regularUnitPrice: d(72), unitPrice: d(61.2), campaignId: "k" });
  expect([total, saved]).toEqual([d(9180), d(1620)]);
  expect(priceLines([{ product: cement, quantity: 1 }], percent(15)).lines[0]!.unitPrice).toEqual(d(66.3));
  expect(dealUnitPrice(d(9.99), { kind: "percent", percent: 15, salePrice: null })).toEqual(d(8.49));
});

it("a fixed price never raises a cheaper tier, and then the line carries no campaign", () => {
  expect(priceLines([{ product: cement, quantity: 10 }], fixed(69)).lines[0]).toMatchObject({ unitPrice: d(69), campaignId: "k" });
  expect(priceLines([{ product: cement, quantity: 150 }], fixed(69)).lines[0]).toMatchObject({ unitPrice: d(69), campaignId: "k" });
  expect(priceLines([{ product: cement, quantity: 500 }], fixed(69)).lines[0]).toMatchObject({ unitPrice: d(68), regularUnitPrice: d(68), campaignId: null });
});
```

`apps/api/test/deals.test.ts` (`seedMarketplace()`, which gains `adminId` in its result; features `all`; a helper `campaign(overrides)` creating a percent-15 campaign on `world.cement` for supplier A with `prisma.campaign.create`, taking `status`, `startsOn` and `endsOn` as YYYY-MM-DD strings):

```ts
it("product payloads carry a running deal; pending, scheduled, ended and paused deals don't show", async () => {
  const shown = async () => (await http().get(`/v1/products/${world.cement.id}`).expect(200)).body;
  await campaign({ status: "pending" });
  expect((await shown()).deal).toBeNull();
  const running = await campaign({ status: "approved", startsOn: today, endsOn: addDays(today, 3) });
  expect(await shown()).toMatchObject({ price: 78, dealPrice: 66.3, deal: { campaignId: running.id, kind: "percent", percent: 15, endsOn: addDays(today, 3) } });
  await saveFeatureFlags([{ key: "deal.percent", mode: "off", supplierIds: [] }], world.adminId);
  expect((await shown()).deal).toBeNull();
});

it("counts a campaign on its first and last day only", async () => {
  const c = await campaign({ status: "approved", startsOn: "2026-02-01", endsOn: "2026-02-14" });
  for (const [day, on] of [["2026-01-31", false], ["2026-02-01", true], ["2026-02-14", true], ["2026-02-15", false]] as const) {
    expect((await activeDeals([world.cement.id], day)).get(world.cement.id)?.campaignId === c.id, day).toBe(on);
  }
});

it("cart pricing and the order agree, line by line", async () => {
  await campaign({ status: "approved", startsOn: today, endsOn: today });
  const priced = await http().post("/v1/cart/price").send({ lines: [{ productId: world.cement.id, quantity: 150 }, { productId: "gone", quantity: 1 }] }).expect(200);
  expect(priced.body).toMatchObject({ unavailable: ["gone"], suppliers: [{ supplierId: world.supplierA.id, total: 9180, saved: 1620, lines: [{ regularUnitPrice: 72, unitPrice: 61.2 }] }] });
  const order = await placeOrder({ quantity: 150, expectedTotal: 9180 }).expect(201);
  expect(order.body).toMatchObject({ total: 9180, lines: [{ regularUnitPrice: 72, unitPrice: 61.2, campaignId: expect.any(String) }] });
});

it("refuses an order whose shown total no longer holds, and keeps today's behaviour without one", async () => {
  await campaign({ status: "approved", startsOn: today, endsOn: today });
  await saveFeatureFlags([{ key: "deal.percent", mode: "off", supplierIds: [] }], world.adminId);
  const refused = await placeOrder({ quantity: 150, expectedTotal: 9180 }).expect(409);
  expect(refused.body).toMatchObject({ code: "PRICES_CHANGED", details: { total: 10800 } });
  expect((await placeOrder({ quantity: 150 }).expect(201)).body.total).toBe(10800);
});

it("a campaign page shows a running campaign's products; any other campaign is not found", async () => {
  const running = await campaign({ status: "approved", startsOn: today, endsOn: today });
  const page = await http().get(`/v1/campaigns/${running.id}`).expect(200);
  expect(page.body).toMatchObject({ supplier: { id: world.supplierA.id }, products: [{ id: world.cement.id, dealPrice: 66.3 }] });
  const pending = await campaign({ status: "pending", startsOn: addDays(today, 1), endsOn: addDays(today, 1) });
  await http().get(`/v1/campaigns/${pending.id}`).expect(404);
});
```

(`placeOrder` posts the cement line as buyer to Khujand; the existing `rfq-orders.test.ts` expectations stay green with `regularUnitPrice` added.)

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm --filter @stroybazaar/api test -- pricing deals`
Expected: FAIL: `priceLines` and `activeDeals` not exported; 404 on `/v1/cart/price`.

- [ ] **Step 3: Migration.** `OrderLine.regularUnitPrice Decimal @db.Decimal(12, 2)` (add nullable, `UPDATE "OrderLine" SET "regularUnitPrice" = "unitPrice"`, then NOT NULL); `OrderLine.campaignId String?` → `Campaign` (`ON DELETE SET NULL`), indexed.

- [ ] **Step 4: Implement** `activeDeals` (one flags load per call), `dealUnitPrice` and `priceLines` (reusing `unitPriceFor` and `roundMoney`), deals in `forDisplay`/`serializeProduct`, the two routes, and the order changes (order placement prices with `activeDeals(ids, tajikToday())`).

- [ ] **Step 5: Run to verify they pass, then regenerate the API client**

Run: `pnpm --filter @stroybazaar/api test`, then `pnpm api:types` and `pnpm -r typecheck`
Expected: PASS; typecheck exit 0 (the web and mobile apps still compile: the new fields are additions).

- [ ] **Step 6: Commit**

```bash
git add packages/db/prisma packages/server/src/campaigns.ts apps/api/src apps/api/test/pricing.test.ts apps/api/test/deals.test.ts apps/api/test/rfq-orders.test.ts packages/api-client/src/generated
git commit -m "Deals in product payloads, cart pricing, and checkout that refuses changed prices"
```

### Task 5: admin-app: Promotion switches and the campaign queue

**Files:**
- Modify: `apps/admin-app/src/app/admin/settings/page.tsx` (a Promotion card), `apps/admin-app/src/lib/actions.ts`, `apps/admin-app/src/lib/dictionaries.ts`, `apps/admin-app/src/components/shell.tsx` (nav "Campaigns")
- Create: `apps/admin-app/src/app/admin/campaigns/page.tsx`

**Interfaces:**
- Consumes: Task 1's and Task 2's admin-api routes through the generated admin client.

- [ ] **Step 1: Settings › Promotion card:** one row per feature key with a three-way choice (Off / Chosen suppliers / All verified suppliers) and, for Chosen, a multi-select of suppliers (name + status); the max discount (1–90) and "Campaigns need approval". One Save, as the other settings cards do.
- [ ] **Step 2: Campaigns page:** tabs Pending (default) / All; each row: supplier, title, kind and rule (−15% / per-product sale prices), dates, state, products; Approve and Reject (note required) on pending rows; filters by supplier and state on All.
- [ ] **Step 3: A supplier's page** (`apps/admin-app/src/app/admin/suppliers/[supplierId]/page.tsx`) lists the features that supplier has now, read from `GET /settings/promotion` with `hasFeature`'s rule (verified for All, picked and not suspended for Chosen, deals only with campaigns), linking to Settings.
- [ ] **Step 4: Copy** in en / ru / tj (`AdminDictionary` forces all three).
- [ ] **Step 5: Verify**

Run: `pnpm --filter @stroybazaar/admin-app typecheck`
Expected: exit 0.

- [ ] **Step 6: Commit**

```bash
git add apps/admin-app/src
git commit -m "admin-app: promotion switches and the campaign approval queue"
```

### Task 6: supplier-app: Campaigns

**Files:**
- Modify: `apps/supplier-app/src/components/shell.tsx` (nav "Campaigns" only when `supplier.features` includes `campaigns`), `apps/supplier-app/src/lib/actions.ts`, `apps/supplier-app/src/lib/dictionaries.ts`
- Create: `apps/supplier-app/src/app/(dashboard)/campaigns/page.tsx`, `apps/supplier-app/src/app/(dashboard)/campaigns/new/page.tsx`

**Interfaces:**
- Consumes: Task 1's `features`, Task 2's supplier-api campaign routes, Task 3's `IN_CAMPAIGN` error.

- [ ] **Step 1: List:** each campaign with title, rule, dates, products and state (`paused` reads "Paused by admin"; `rejected` shows the admin's note); Cancel on pending/scheduled, End now on running/paused.
- [ ] **Step 2: New campaign:** kind choice limited to the supplier's `deal.*` features; title (localized inputs like the product form); dates; products picked from the supplier's active products; percent, or a sale price per product beside its current price; the API's error message shown on refusal.
- [ ] **Step 3: Product form:** a refused save shows the API's `IN_CAMPAIGN` message (check the existing error path displays `message`; adjust only if it doesn't).
- [ ] **Step 4: Copy** in en / ru / tj.
- [ ] **Step 5: Verify**

Run: `pnpm --filter @stroybazaar/supplier-app typecheck`
Expected: exit 0.

- [ ] **Step 6: Commit**

```bash
git add apps/supplier-app/src
git commit -m "supplier-app: create, cancel and end campaigns"
```

### Task 7: Buyer website: deals on products, campaign pages, an honest cart

**Files:**
- Modify: `apps/app/src/components/product-card.tsx`, `apps/app/src/app/products/[productId]/page.tsx`, `apps/app/src/components/cart-view.tsx`, `apps/app/src/lib/actions.ts`, `apps/app/src/lib/dictionaries.ts`
- Create: `apps/app/src/app/deals/[campaignId]/page.tsx`

**Interfaces:**
- Consumes: Task 4's `deal`, `dealPrice`, `POST /cart/price`, `GET /campaigns/{campaignId}`, `expectedTotal`, `PRICES_CHANGED`.
- Produces: server actions `priceCart(lines: { productId: string; quantity: number }[]): Promise<Api["CartPricing"]>` and `placeOrder` taking `expectedTotal`.

- [ ] **Step 1: Product card and page:** with a `deal`, a red deal badge (−15% or the sale price), the retail price crossed out beside `dealPrice`, "until 14 Feb", and a link to `/deals/{campaignId}`. The existing wholesale "−X%" badge stays and must look different from the deal badge.
- [ ] **Step 2: Campaign page** `/deals/[campaignId]`: title, supplier, dates, rule, the products as cards (buyer's city passed); 404 page when the API says so.
- [ ] **Step 3: Cart:** each supplier group's prices come from `priceCart` (re-fetched when quantities change), replacing `estimateUnitPrice`; a line with a deal shows the regular unit price crossed out; the group shows "You save X"; placing the order sends the group's `total` as `expectedTotal`. On `PRICES_CHANGED`, re-price, show "Prices changed since you opened the cart. Check the new total and place the order again." and keep the cart.
- [ ] **Step 4: Copy** in en / ru / tj.
- [ ] **Step 5: Verify**

Run: `pnpm --filter @stroybazaar/app typecheck`
Expected: exit 0.

- [ ] **Step 6: Commit**

```bash
git add apps/app/src
git commit -m "Buyer website: deal prices, campaign pages and a cart priced by the server"
```

### Task 8: Buyer mobile app prices from the server; final checks

**Files:**
- Modify: `apps/mobile-app/src/api/client.ts` (`priceCart`, `createOrders` sending `expectedTotal`), `apps/mobile-app/src/screens/CartScreen.tsx`, `apps/mobile-app/src/screens/CheckoutScreen.tsx`, product display (`ProductDetailScreen.tsx` and the product card component), `apps/mobile-app/src/types` and `src/i18n` as needed
- Check: `apps/supplier-mobile` product save shows the API's error message (`IN_CAMPAIGN`)

**Interfaces:**
- Consumes: Task 4's buyer API.

- [ ] **Step 1: Cart and checkout** price each supplier group with `priceCart` (react-query, keyed by the lines) instead of `getUnitPrice`; checkout sends each group's `total` as `expectedTotal`; on `409 PRICES_CHANGED` it re-prices and shows the same message as the website. Product screens show `dealPrice` with the retail price crossed out.
- [ ] **Step 2: supplier-mobile:** confirm a refused product save shows the API's message; change nothing if it already does.
- [ ] **Step 3: Verify the whole repository**

Run: `pnpm -r typecheck`, then `pnpm -r --workspace-concurrency=1 test`
Expected: both exit 0; every suite passes (407 before this plan, plus the new tests).

- [ ] **Step 4: Apply the migrations to the local dev database** (additive; no data deleted)

Run: `pnpm --filter @stroybazaar/db db:deploy`
Expected: "All migrations have been successfully applied", three new migrations.

- [ ] **Step 5: Commit**

```bash
git add apps/mobile-app/src apps/supplier-mobile/src
git commit -m "Buyer mobile app prices its cart from the server and handles changed prices"
```
