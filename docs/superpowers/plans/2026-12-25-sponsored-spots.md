# Sponsored Spots Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admins set up paid-looking (but free during launch) sponsored spots on the home page and category pages; suppliers book them for days, weeks or months; buyers see labelled sponsored content; admins see a timeline of every spot by day; suppliers see views, clicks and orders per booking.

**Architecture:** Four new tables (`Spot`, `Booking` with its cities, `SpotPlace` = one row per place taken per spot, city and day, `BookingStat` = daily views and clicks) behind a `spots` feature switch. Places are checked and taken in one transaction under a per-spot advisory lock, with a primary key that makes "one place per supplier per spot, city and day" a database rule. The buyer API decides what shows (city, dates, switches, campaign running, product listed) in one module; the website only renders it, reorders pinned products it already lists, and reports views and clicks.

**Tech Stack:** pnpm + turbo monorepo; Prisma 6 / Postgres 17; Express + zod 4 through `@stroybazaar/server`'s ApiRouter; vitest + supertest; Next.js (app, admin-app, supplier-app).

**Spec:** `docs/superpowers/specs/2026-12-25-campaigns-and-sponsored-spots-design.md` — sections "Spots", "Booking", "Admin" (Spots, Timeline), and the `spots` switch. Part 1 (campaigns, deals, the `FeatureFlag` store, `PromotionSettings`) is on branch `campaigns`; this plan builds on it, on branch `sponsored-spots`.

## Global Constraints

- **No payment step** (owner, 2026-12-25): a booking records its **price** (unit price × count × cities, at booking time); nothing is owed; there is no `spotsFree` setting. The supplier's summary reads "Free during launch (regular price {price}: {unit price} × {count} × {cities} cities)".
- Placements and default places: home carousel 4, home deals row 2, category banner 2, category first places 2. One spot per placement (home) and per placement and category (category placements).
- Places are counted **per city**; a supplier holds **at most one place of a spot per city on any day**.
- A booking starts **from tomorrow up to 3 months (90 days) ahead**, in Tajikistan days (`tajikToday()`); a week is 7 days, a month 30 days; a booking lasts at most 90 days (my call: the spec bounds the start, not the length).
- What a booking shows: home carousel and category banner — one of the supplier's **approved** campaigns whose dates cover the booking (banner: with at least one product in that category); home deals row — a product of such a campaign; category first places — any listed product of theirs in that category.
- Showing rules: **always labelled** "Sponsored" / "Реклама" (tj "Реклама", for the owner to review); only to buyers in a city the booking covers **and the supplier still serves**; only while the booking runs, the spot is active, the supplier has `spots`, the campaign is running (approved, in its dates, its deal kind on) and the product is listed. A booking that can't show stays booked and is hidden.
- A category spot also shows on that category's groups' and subgroups' pages (category = the node's `ancestorIds[0]`, or the node itself when it is a category).
- A pinned product appears only where it would be listed anyway, moved to the top and not repeated below.
- Views and clicks are **daily counts per booking**, not a row per view; counting is simple and says so (prefetches and bots may inflate it).
- "Orders" in results means "orders of these products while the spot ran" (the label says so), not orders caused by the spot.
- A supplier can **list and cancel** bookings without `spots`; creating one needs it (`403 FEATURE_OFF`). A supplier cancels only before the start; an admin cancels any booking that isn't over, with a reason the supplier sees.
- Engineering: hand-written migration SQL, applied with `migrate deploy` only (never `migrate dev`: it drops `Product_specs_gin`); the drift check must show only `DROP INDEX "Product_specs_gin"`. API tests share the `test` schema. Next.js apps are verified by typecheck. Copy in en / ru / tj; every new supplier-app key is copied to `apps/supplier-mobile/src/i18n/dictionaries.ts` with the same text (its test requires it). Generated API types come from `pnpm api:types`; commit only the generated files that changed for this work.
- Not in the mobile apps (spec non-goal).

## Review Focus

1. **Day boundaries:** a booking for 3–16 Mar shows from 00:00 on 3 Mar to 23:59 on 16 Mar Tajikistan time and not after; "from tomorrow" means tomorrow in Tajikistan. Pinned in Task 2 (start today refused, tomorrow accepted) and Task 4 (shows on its last day, not the next).
2. **Two suppliers take the last place at once:** one booking, one `409 SPOT_FULL`. Pinned in Task 2 by a request that must wait on the spot lock (the holder commits once `pg_locks` shows it waiting), proven by removing the lock.
3. **Things change after booking** (supplier drops the city, spots switched off for them, campaign paused or ended early, product hidden, spot deactivated): the booking stays booked, keeps its places, and stops showing. Pinned in Task 4.
4. **A pinned product the buyer's filters or search leave out:** it isn't shown, so it isn't counted as viewed. Pinned in Task 7 by `pinFirst` (packages/shared).
5. **The admin lowers a spot's places below what is booked:** existing bookings keep their places; new ones are refused while taken ≥ places; the timeline shows taken over places. Pinned in Task 3.

---

### Task 1: Spots table, the `spots` switch and admin spot setup

**Files:**
- Modify: `packages/db/prisma/schema.prisma`; Create: `packages/db/prisma/migrations/20261225190000_spots/migration.sql`
- Modify: `packages/server/src/features.ts` (`FEATURE_KEYS` gains `"spots"`), `apps/admin-app/src/lib/promotion.ts` (same list), `apps/admin-app/src/lib/dictionaries.ts` (`feature.spots`, `feature.spots.hint` in en/ru/tj)
- Create: `packages/server/src/spots.ts` (exported from `packages/server/src/index.ts`)
- Create: `apps/admin-api/src/routes/spots.ts` (registered in `apps/admin-api/src/app.ts`); Modify: `apps/admin-api/src/schemas.ts`
- Test: `apps/admin-api/test/spots.test.ts`

**Interfaces:**
- Produces (schema): enums `SpotPlacement { homeCarousel homeDeals categoryBanner categoryPinned }`, `BookingUnit { day week month }`, `BookingStatus { booked cancelled }`; models:
  - `Spot { id cuid, placement, categoryId String? (a category's CatalogNode id; no foreign key, so catalog imports never block — my call), places Int, priceDay/priceWeek/priceMonth Decimal(12,2), active Boolean @default(true), createdAt, updatedAt, bookings }`, `@@index([placement])`
  - `Booking { id cuid, spotId → Spot, supplierId → Supplier, campaignId String? → Campaign (SetNull), productId String? → Product (SetNull), startsOn/endsOn @db.Date, unit, count Int, price Decimal(12,2), status @default(booked), cancelReason String?, cancelledById String?, cancelledAt DateTime?, createdById String, createdAt, updatedAt, cities, places, stats }`, `@@index([spotId, startsOn])`, `@@index([supplierId, createdAt])`
  - `BookingCity { bookingId → Booking (Cascade), city City, @@id([bookingId, city]) }`
  - `SpotPlace { spotId, city City, day @db.Date, supplierId, bookingId → Booking (Cascade), @@id([spotId, city, day, supplierId]), @@index([bookingId]) }`
  - `BookingStat { bookingId → Booking (Cascade), day @db.Date, views Int @default(0), clicks Int @default(0), @@id([bookingId, day]) }`
  - back-relations `bookings Booking[]` on `Supplier`, `Campaign`, `Product`.
- Produces (`packages/server/src/spots.ts`): `SPOT_PLACEMENTS` (the four, in that order); `CATEGORY_PLACEMENTS: readonly SpotPlacement[] = ["categoryBanner", "categoryPinned"]`; `SHOWS_CAMPAIGN: Record<SpotPlacement, boolean>` (true for homeCarousel, categoryBanner); `DEFAULT_PLACES = { homeCarousel: 4, homeDeals: 2, categoryBanner: 2, categoryPinned: 2 }`; `UNIT_DAYS = { day: 1, week: 7, month: 30 }`; `MAX_BOOKING_DAYS = 90`; `MAX_START_AHEAD_DAYS = 90`; `spotPayload(spot, categoryName: LocalizedText | null)` → `{ id, placement, category: { id, name } | null, places, priceDay, priceWeek, priceMonth, active }` (prices as numbers).
- Produces (admin-api): `GET /spots`, `POST /spots`, `PATCH /spots/{spotId}`; schemas `SpotPlacement`, `Spot`, `CreateSpotRequest { placement, categoryId?, places 1–20, priceDay, priceWeek, priceMonth (≥ 0, at most 2 decimals), active? }`, `UpdateSpotRequest` (places, prices, active; all optional).

- [ ] **Step 1: Write the failing tests** in `apps/admin-api/test/spots.test.ts` (reset tables and seed the fixture catalog like `promotion.test.ts`; admin token as there):

```ts
it("creates one spot per home placement and per category placement and category", async () => {
  const home = await post({ placement: "homeCarousel", places: 4, priceDay: 50, priceWeek: 300, priceMonth: 1000 }).expect(201);
  expect(home.body).toMatchObject({ placement: "homeCarousel", category: null, places: 4, priceWeek: 300, active: true });
  expect((await post({ placement: "homeCarousel", places: 2, priceDay: 1, priceWeek: 1, priceMonth: 1 }).expect(409)).body.code).toBe("SPOT_EXISTS");
  const banner = await post({ placement: "categoryBanner", categoryId: "building", places: 2, priceDay: 40, priceWeek: 250, priceMonth: 900 }).expect(201);
  expect(banner.body.category).toMatchObject({ id: "building", name: { en: "Building Materials" } });
  await post({ placement: "categoryBanner", categoryId: "floors", places: 2, priceDay: 30, priceWeek: 200, priceMonth: 700 }).expect(201);
  expect((await post({ placement: "categoryBanner", categoryId: "building", places: 1, priceDay: 1, priceWeek: 1, priceMonth: 1 }).expect(409)).body.code).toBe("SPOT_EXISTS");
});

it("needs a category for category placements, and only a category", async () => {
  const base = { places: 2, priceDay: 1, priceWeek: 5, priceMonth: 20 };
  for (const body of [{ placement: "categoryPinned" }, { placement: "categoryPinned", categoryId: "cements" }, { placement: "homeDeals", categoryId: "building" }]) {
    expect((await post({ ...base, ...body }).expect(422)).body.code).toBe("BAD_CATEGORY");
  }
});

it("edits places, prices and on/off, and lists spots", async () => {
  const spot = (await post({ placement: "homeDeals", places: 2, priceDay: 20, priceWeek: 120, priceMonth: 400 }).expect(201)).body;
  await http().patch(`/v1/spots/${spot.id}`).set(admin).send({ places: 3, priceMonth: 450, active: false }).expect(200);
  expect((await http().get("/v1/spots").set(admin).expect(200)).body).toEqual([expect.objectContaining({ id: spot.id, places: 3, priceMonth: 450, active: false })]);
});

it("accepts the spots switch", async () => {
  // PUT /settings/promotion with { flags: [{ key: "spots", mode: "all", supplierIds: [] }] } → 200, and GET shows mode "all" for spots.
});
```

(The fixture's categories are `building` and `floors`; `cements` is a subgroup. Use the exact request shape `promotion.test.ts` already uses for the switch test.)

- [ ] **Step 2: Run to see them fail**

Run: `cd apps/admin-api && npx vitest run test/spots.test.ts`
Expected: FAIL — 404 on `/v1/spots`, and the switch test rejects `"spots"` as an unknown key (422).

- [ ] **Step 3: Write the schema and `migration.sql`** (by hand, matching the schema: enums, tables, primary keys, the indexes above, foreign keys with the delete actions above). Apply to the test schema the way the suite already does (its global setup runs `migrate deploy`).

- [ ] **Step 4: Add `"spots"` to `FEATURE_KEYS`** (server and admin-app's copy) and `feature.spots` / `feature.spots.hint` copy ("Sponsored spots" / "The Spots menu in the supplier app: booking places on the home page and category pages."). `spots` does not need `campaigns` in `hasFeature`.

- [ ] **Step 5: Implement `packages/server/src/spots.ts`'s constants and `spotPayload`, and the three admin routes.** `BAD_CATEGORY` (422) when a category placement has no `categoryId`, or one that isn't a `level: category` node, or a home placement has one; `SPOT_EXISTS` (409) checked by a lookup on placement and `categoryId` (admins only; no race worth a lock — my call). Log `[admin] spot … by=…` like the promotion routes.

- [ ] **Step 6: Run the tests**

Run: `cd apps/admin-api && npx vitest run test/spots.test.ts test/promotion.test.ts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add packages/db/prisma packages/server/src apps/admin-api apps/admin-app/src/lib
git commit -m "Spots: tables, the spots switch, and admin spot setup"
```

---

### Task 2: Supplier booking API, with results

**Files:**
- Modify: `packages/server/src/spots.ts`
- Create: `apps/supplier-api/src/routes/spots.ts` (registered in `apps/supplier-api/src/app.ts`); Modify: `apps/supplier-api/src/schemas.ts`
- Test: `apps/supplier-api/test/spots.test.ts`

**Interfaces:**
- Consumes: Task 1's tables and constants; `assertFeature`, `hasFeature`, `loadFeatureFlags` (features.ts); `tajikToday`, `addDays`, `daysInclusive`, `dateOf`, `dayOf` (campaigns.ts re-exports).
- Produces (`packages/server/src/spots.ts`):
  - `bookingEndsOn(startsOn: string, unit: BookingUnit, count: number): string` — `addDays(startsOn, UNIT_DAYS[unit] * count - 1)`.
  - `bookingPrice(spot: { priceDay; priceWeek; priceMonth }, unit, count, cityCount): Prisma.Decimal` — unit price × count × cityCount.
  - `lockSpot(tx, spotId): Promise<void>` — `pg_advisory_xact_lock(2, hashtext(spotId))` (the two-key form, so it never shares a key with the campaign lock).
  - `placesTaken(spotId: string, cities: City[], from: string, to: string, db?): Promise<Map<string, number>>` — keys `${city}:${day}`, from `SpotPlace` counts.
  - `bookingState(b: { status; startsOn: Date; endsOn: Date }, today: string): "scheduled" | "running" | "ended" | "cancelled"`.
- Produces (supplier-api, all `access: "authenticated"` with `SupplierHeader` like the campaign routes):
  - Schema names: `SupplierSpot`, `SpotDay`, `SpotChoices`, `CreateBookingRequest`, `SupplierBooking`, `BookingUnit`, `SpotPlacement`.
  - `GET /spots` → `SupplierSpot[]`: active spots, each `spotPayload` plus `next30: { full: number; partly: number }` — days from tomorrow for 30 days with no free place / some places taken, by the fullest of the supplier's cities.
  - `GET /spots/{spotId}/availability?cities=a,b&from&to` → `SpotDay[]` (`{ day, taken, places, mine }`) per day (`taken` = the fullest ticked city; `mine` = the supplier holds a place that day in a ticked city); at most 92 days.
  - `GET /spots/{spotId}/choices?startsOn&endsOn` → `SpotChoices { campaigns: { id, title, kind, percent, startsOn, endsOn }[]; products: { id, name }[] }` — only the list the placement uses is filled (rules in Global Constraints).
  - `POST /bookings` `CreateBookingRequest { spotId, cities: City[] (1–9, distinct), unit, count (int ≥ 1), startsOn, campaignId?, productId? }` → 201 `SupplierBooking`.
  - `GET /bookings` → `SupplierBooking[]`, newest first; `GET /bookings/{bookingId}`; `POST /bookings/{bookingId}/cancel`.
  - `SupplierBooking { id, spot: spotPayload, cities, unit, count, startsOn, endsOn, price, state, cancelReason, shows: { kind: "campaign"; id; title } | { kind: "product"; id; name } | null, results: { views, clicks, orders }, createdAt }`.

- [ ] **Step 1: Write the failing tests** in `apps/supplier-api/test/spots.test.ts` (setup like `campaigns.test.ts`: reset, fixture catalog, suppliers "Mine" serving Dushanbe and Khujand and "Other" serving Dushanbe, both verified, staff tokens for both, products in `cements` (Mine: cement and blocks; Other: their cement), approved percent campaigns covering today+1..today+40 — Mine's on cement, Other's on theirs — `campaigns`, `deal.percent`, `spots` all on; spots created with prisma: carousel with 1 place (priceDay 50, priceWeek 300, priceMonth 1000), deals row (2 places), banners on `building` and `floors` (2 each), first places on `building` (2)):

```ts
it("books a spot from tomorrow for weeks, in the ticked cities, and records its price", async () => {
  const res = await book({ spotId: carousel.id, cities: ["dushanbe", "khujand"], unit: "week", count: 2, startsOn: addDays(today, 1), campaignId: campaign.id }).expect(201);
  expect(res.body).toMatchObject({ startsOn: addDays(today, 1), endsOn: addDays(today, 14), price: 1200, state: "scheduled", shows: { kind: "campaign", id: campaign.id } }); // priceWeek 300 × 2 × 2
  expect(await prisma.spotPlace.count({ where: { bookingId: res.body.id } })).toBe(28);
});

it("refuses a start today or more than 90 days ahead, a booking over 90 days, and a city the supplier doesn't serve", async () => {
  // startsOn today → 422 BAD_START; addDays(today, 91) → 422 BAD_START; unit "month", count 4 → 422 TOO_LONG; cities ["kulob"] → 422 BAD_CITY
});

it("only shows what the placement allows", async () => {
  // carousel with productId → 422 BAD_CHOICE; a campaign ending before the booking ends → BAD_CHOICE; a pending campaign → BAD_CHOICE;
  // banner on "floors" with the cement campaign → BAD_CHOICE; first places on "building" with Other's product → BAD_CHOICE; with Mine's cement → 201
  // GET /spots/{deals}/choices?startsOn&endsOn lists the campaign's products; for the carousel it lists the campaign
});

it("refuses a full day in any ticked city and a second place for the same supplier", async () => {
  // Other books the 1-place carousel in Dushanbe for tomorrow → 201; Mine books Dushanbe+Khujand tomorrow → 409 SPOT_FULL with details.full = [{ city: "dushanbe", day: tomorrow }]
  // Mine books first places (2 places) tomorrow, then again tomorrow → 409 ALREADY_BOOKED
});

it("a booking sent while another holds the spot lock waits for it, then finds the day full", async () => {
  // In prisma.$transaction (timeout 15 s): lockSpot(tx, carousel.id); create Other's booking + its SpotPlace for Dushanbe tomorrow via tx;
  // send Mine's POST /bookings for Dushanbe tomorrow; wait until pg_locks shows an advisory lock NOT granted, or the request answered (poll 25 ms, ≤ 8 s); commit.
  // Expect [409, "SPOT_FULL"]. (The same helper as campaigns.test.ts' whileAnotherWriteHoldsTheLock.)
});

it("needs the spots switch to book, not to list or cancel", async () => {
  // book → 201; switch spots off → POST /bookings 403 FEATURE_OFF; GET /bookings 200 with the booking; cancel → 200, state "cancelled", its SpotPlace rows gone
});

it("cancels only before the start", async () => {
  // a booking whose startsOn is today (set with prisma) → cancel 409 WRONG_STATE
});

it("reports views, clicks and orders of the promoted products while it ran", async () => {
  // a running product booking (startsOn today, set with prisma) in Dushanbe on cement; BookingStat rows {views: 5, clicks: 2} today and {views: 1} yesterday;
  // orders by a buyer: Dushanbe today with cement → counts; Khujand today with cement → not (city not booked); Dushanbe today with blocks only → not;
  // Dushanbe yesterday with cement → not (before the start)
  expect((await http().get(`/v1/bookings/${id}`).set(staff).expect(200)).body.results).toEqual({ views: 6, clicks: 2, orders: 1 });
});

it("GET /spots shows prices and how busy the next 30 days are", async () => {
  // Other holds the 1-place carousel in Dushanbe for days +1..+3 → Mine's GET /spots: carousel next30 { full: 3, partly: 0 }
});
```

- [ ] **Step 2: Run to see them fail**

Run: `cd apps/supplier-api && npx vitest run test/spots.test.ts`
Expected: FAIL — 404 on `/v1/spots` and `/v1/bookings`.

- [ ] **Step 3: Implement the helpers and routes.** Booking creation: validate (feature, spot active → else 404 `Spot`, cities ⊆ supplier's cities, start window, length, choice), then in `prisma.$transaction`: `lockSpot`, `placesTaken` for the range, `SPOT_FULL` (409, `details.full` = the `{ city, day }` cells at or over `places`, at most 10) and `ALREADY_BOOKED` (409, `details.days`) when the supplier already holds a place in a ticked city on a day, then create the booking, its cities and one `SpotPlace` per city and day. `price` from `bookingPrice` with the spot read inside the transaction. Cancel: conditional on `status: "booked"` and `startsOn > today` (else 409 `WRONG_STATE`), deletes the booking's `SpotPlace` rows in the same transaction. Results: views and clicks summed from `BookingStat`; orders = orders of the booking's supplier, in its cities, created from the start of `startsOn` (Tajikistan time) to the end of `min(endsOn, today)`, with a line for the promoted product or any of the campaign's products. Log `[supplier] booking …` like the campaign routes.

- [ ] **Step 4: Run the tests, then prove the lock test**

Run: `cd apps/supplier-api && npx vitest run test/spots.test.ts`
Expected: PASS. Then remove the `lockSpot` call, rerun the lock test (expect FAIL with 201), and put it back.

- [ ] **Step 5: Commit**

```bash
git add packages/server/src/spots.ts apps/supplier-api
git commit -m "Suppliers book spots by the day, week or month and see their results"
```

---

### Task 3: Admin timeline and cancelling bookings

**Files:**
- Modify: `apps/admin-api/src/routes/spots.ts`, `apps/admin-api/src/schemas.ts`
- Test: `apps/admin-api/test/spots.test.ts`

**Interfaces:**
- Consumes: Task 1 and Task 2's tables and helpers (`placesTaken`, `bookingState`, `spotPayload`).
- Produces:
  - `GET /spots/timeline?city&from&days` (`city` defaults to dushanbe, `from` to today, `days` 1–92, default 30) → `Timeline { city, days: string[], rows: { spot: Spot; taken: number[] }[] }` — every spot (inactive ones too), in `SPOT_PLACEMENTS` order then category name.
  - `GET /spots/{spotId}/bookings?city&day` → `AdminBooking[]`: bookings holding a place in that cell.
  - `POST /bookings/{bookingId}/cancel` `{ reason: string 1–500 }` → `AdminBooking`.
  - `AdminBooking { id, spotId, supplier: { id, name }, cities, unit, count, startsOn, endsOn, price, state, cancelReason, shows (as in Task 2), createdAt }`.

- [ ] **Step 1: Write the failing tests** (append to `apps/admin-api/test/spots.test.ts`; bookings and places created with prisma for two suppliers):

```ts
it("shows each spot's places taken per day in one city", async () => {
  // carousel (4 places): two bookings in Dushanbe on days +1..+2 and one in Khujand on +1
  const body = (await http().get(`/v1/spots/timeline?city=dushanbe&from=${addDays(today, 1)}&days=3`).set(admin).expect(200)).body;
  expect(body.days).toEqual([addDays(today, 1), addDays(today, 2), addDays(today, 3)]);
  expect(body.rows.find((r) => r.spot.id === carousel.id).taken).toEqual([2, 2, 0]);
});

it("lists a cell's bookings and cancels one with a reason the supplier sees", async () => {
  // GET /spots/{carousel}/bookings?city=dushanbe&day=+1 → both bookings with supplier names, shows, price
  // POST /bookings/{id}/cancel {} → 422; { reason: "Wrong campaign" } → 200 state "cancelled", cancelReason "Wrong campaign"
  // its places from today on are gone; a second cancel → 409 WRONG_STATE
});

it("keeps existing bookings when places go below what is booked", async () => {
  // PATCH places 1 while 2 are booked on +1 → 200; timeline taken [2, …] with places 1; both bookings still "scheduled"
  // (a new booking that day is refused by the supplier API's taken ≥ places check — covered in Task 2)
});
```

- [ ] **Step 2: Run to see them fail**

Run: `cd apps/admin-api && npx vitest run test/spots.test.ts`
Expected: FAIL — 404 on the timeline and cell routes.

- [ ] **Step 3: Implement.** Admin cancel is conditional on `status: "booked"` and `endsOn ≥ today` (else 409 `WRONG_STATE`); it sets `cancelReason`, `cancelledById`, `cancelledAt` and deletes the booking's places from today on (past days stay: they were used). Log `[admin] booking … cancelled by=…`.

- [ ] **Step 4: Run the tests**

Run: `cd apps/admin-api && npx vitest run`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/admin-api
git commit -m "Admin timeline of every spot by day, and cancelling a booking with a reason"
```

---

### Task 4: What buyers see, and counting views and clicks

**Files:**
- Create: `apps/api/src/sponsored.ts`, `apps/api/src/routes/sponsored.ts` (registered in `apps/api/src/app.ts`); Modify: `apps/api/src/schemas.ts`
- Test: `apps/api/test/sponsored.test.ts`

**Interfaces:**
- Consumes: Task 1's tables; `hasFeature`, `loadFeatureFlags`, `dealKey`, `listedProductWhere`, `activeDeals`, `tajikToday`, `dateOf`, `dayOf`; `forDisplay`, `serializeProduct`, `productInclude` (apps/api serializers).
- Produces (`apps/api/src/sponsored.ts`): `showingBookings(placement: SpotPlacement, city: City, today: string, categoryId?: string): Promise<ShowingBooking[]>` — bookings that pass every showing rule (Global Constraints), oldest booking first; `ShowingBooking = { id; campaignId: string | null; productId: string | null }`.
- Produces (routes, all public):
  - `GET /sponsored/home?city` → `SponsoredHome { carousel: SponsoredCampaign[]; deals: { bookingId: string | null; product: Product }[] }`. `deals`: products of running campaigns the city can buy — booked ones first (booking order), then the rest by campaign end, soonest first; at most 8 (my call); a booked product isn't repeated.
  - `GET /sponsored/catalog/{nodeId}?city` → `SponsoredCatalog { banners: SponsoredCampaign[]; pinned: { bookingId: string; productId: string }[] }` for the node's category; 404 for an unknown node.
  - `SponsoredCampaign { bookingId, campaign: { id, title, kind, percent, endsOn, supplier: { id, name } } }`.
  - `POST /sponsored/views` `{ bookingIds: string[] (1–20) }` → 204; `POST /sponsored/{bookingId}/click` → 204. Each adds 1 to today's `BookingStat` (upsert) for bookings that are booked and in their dates; anything else is ignored silently.

- [ ] **Step 1: Write the failing tests** in `apps/api/test/sponsored.test.ts` (reset and `seedMarketplace()`; give supplier A cities Dushanbe and Khujand; an approved percent campaign of A on its cement running today..+10; `campaigns`, `deal.percent`, `spots` on for all; spots and bookings created with prisma with `startsOn` today):

```ts
it("shows a carousel booking only in its cities and while it runs, to its last day", async () => {
  // booking Dushanbe, today..today: GET /sponsored/home?city=dushanbe → carousel [{ bookingId, campaign: { id, supplier: { name: "Cement Yard" } } }]
  // ?city=khujand → []; with startsOn/endsOn = yesterday → []  (last day yesterday: not today)
});

it("hides a booking when things change after booking, and keeps it booked", async () => {
  // each in turn, with the home carousel booked in Dushanbe: supplier A's cities = ["khujand"]; spots off for A (mode chosen without A);
  // deal.percent off; the campaign ended (status "ended"); the spot inactive → carousel [] each time; the booking's status stays "booked"
});

it("pins first-place products of a category on its pages, its groups' and subgroups'", async () => {
  // categoryPinned on "building", booking on A's cement in Dushanbe
  // GET /sponsored/catalog/building, /catalog/cement and /catalog/cements ?city=dushanbe → pinned [{ bookingId, productId: cement }]
  // /sponsored/catalog/floors → pinned []; an unknown node → 404; cement hidden (active false) → pinned []
});

it("lists deals this week with booked products first", async () => {
  // two running campaigns' products, one booked on homeDeals: deals[0] = { bookingId, product: booked }, then the others soonest-ending first, each once
});

it("counts views and clicks per booking per day, ignoring bookings not showing", async () => {
  // POST /sponsored/views { bookingIds: [b, b2, "nope"] } twice, POST /sponsored/{b}/click once → BookingStat for b today: { views: 2, clicks: 1 };
  // a cancelled booking gets no row; "nope" is ignored (204)
});
```

- [ ] **Step 2: Run to see them fail**

Run: `cd apps/api && npx vitest run test/sponsored.test.ts`
Expected: FAIL — 404 on `/v1/sponsored/home`.

- [ ] **Step 3: Implement `showingBookings` and the routes.** One query for bookings (status booked, today in range, city in its cities, spot active with the placement and category, supplier not suspended and serving the city), then the switch checks in code (`spots` for the supplier; the deal kind for campaign bookings), the campaign running today, and the product listed in the city (`listedProductWhere(city)`); for `homeDeals`, the product must also have an active deal (`activeDeals`). Category of a node: `ancestorIds[0] ?? id`.

- [ ] **Step 4: Run the tests**

Run: `cd apps/api && npx vitest run`
Expected: PASS (the whole buyer API suite).

- [ ] **Step 5: Commit**

```bash
git add apps/api
git commit -m "Buyer API: sponsored carousel, deals row, category banners and pins, and view and click counts"
```

---

### Task 5: Admin app: spot setup and the timeline

**Files:**
- Regenerate: `packages/api-client/src/generated/{admin,supplier,api}.ts` (`pnpm api:types`)
- Create: `apps/admin-app/src/app/admin/spots/page.tsx`, `apps/admin-app/src/components/spot-form.tsx`
- Modify: `apps/admin-app/src/lib/actions.ts` (`createSpot`, `updateSpot`, `cancelBooking`), `apps/admin-app/src/components/shell.tsx` (nav "Spots", lucide `Megaphone`, after Campaigns), `apps/admin-app/src/lib/dictionaries.ts`

**Interfaces:**
- Consumes: Tasks 1 and 3's admin routes.

- [ ] **Step 1: Timeline** at `/admin/spots` (the default tab): a city picker (Dushanbe first, the 9 cities, names from `CITY_NAMES`), a 30-day window from `?from=` (default today) with ‹ › moving it 30 days; a table with one row per spot (placement name, category, places) and one cell per day showing "taken/places", coloured free (nothing taken) / partly booked / full (taken ≥ places); a cell links to `?cell=<spotId>:<day>`, which lists that cell's bookings below the table (supplier, what it shows, dates, cities, price, state) with a Cancel form that requires a reason. Inactive spots are greyed with "Off".
- [ ] **Step 2: Set up spots** at `/admin/spots?tab=setup` (inline tabs like the campaigns page): each spot with an edit form (places, three prices, on/off), and a create form — placement select, a category select (categories only) shown for category placements, places prefilled from `DEFAULT_PLACES` when the placement changes, three prices. The API's message is shown on errors.
- [ ] **Step 3: Copy** in en / ru / tj: nav, both tabs, placement names ("Home carousel", "Home: deals this week", "Category banner", "Category: first places"), units, states, the table legend, the form labels.
- [ ] **Step 4: Verify**

Run: `pnpm api:types && pnpm --filter @stroybazaar/admin-app typecheck`
Expected: exit 0.

- [ ] **Step 5: Commit**

```bash
git add packages/api-client/src/generated/admin.ts packages/api-client/src/generated/supplier.ts packages/api-client/src/generated/api.ts apps/admin-app/src
git commit -m "admin-app: set up spots and see the timeline of bookings"
```

---

### Task 6: Supplier app: book a spot and see results

**Files:**
- Create: `apps/supplier-app/src/app/(dashboard)/spots/page.tsx`, `apps/supplier-app/src/app/(dashboard)/spots/[spotId]/book/page.tsx`, `apps/supplier-app/src/components/booking-form.tsx`
- Modify: `apps/supplier-app/src/lib/actions.ts` (`spotAvailability`, `spotChoices`, `createBooking`, `cancelBooking`), `apps/supplier-app/src/components/shell.tsx` (nav "Spots", `Megaphone`, `feature: "spots"`, after Campaigns), `apps/supplier-app/src/lib/dictionaries.ts`, `apps/supplier-mobile/src/i18n/dictionaries.ts` (the same new keys, same text)

**Interfaces:**
- Consumes: Task 2's routes. Server actions: `spotAvailability(spotId: string, cities: City[], from: string, to: string): Promise<SupplierApi["SpotDay"][]>`, `spotChoices(spotId: string, startsOn: string, endsOn: string): Promise<SupplierApi["SpotChoices"]>`, `createBooking(_prev, form)` (redirects to `/spots` on success), `cancelBooking(_prev, form)`.

- [ ] **Step 1: `/spots`:** "Book a spot" — each active spot with its placement and category, day / week / month prices, how busy the next 30 days are ("3 days full, 5 partly booked"), and a Book link; "My bookings" — each booking with what it shows, cities, dates, price ("Free during launch (regular price …)"), state, the admin's reason when cancelled by an admin, results ("12 views · 3 clicks · 1 order of these products while the spot ran"), and Cancel before the start. Without `spots`: the bookings list only, with a notice that booking is switched off (or an empty state when there are none).
- [ ] **Step 2: `/spots/[spotId]/book`** (`BookingForm`, client): (1) cities — the supplier's cities, all ticked to start; (2) what to show — a select filled by `spotChoices` for the chosen dates, refreshed when dates change, with a hint when nothing qualifies (the placement's rule in plain words); (3) how long — unit (days / weeks / months) and count, start date (min tomorrow, max +90), and a calendar from tomorrow for 90 days coloured free / partly booked / full / yours from `spotAvailability` for the ticked cities (the fullest city per day), with the chosen range outlined; (4) summary — dates, cities, "Free during launch (regular price {price}: {unit price} × {count} × {cities} cities)" — and Book. The API's message is shown on errors (`SPOT_FULL` names the full days).
- [ ] **Step 3: Copy** in en / ru / tj, and the same keys and text in supplier-mobile's dictionary.
- [ ] **Step 4: Verify**

Run: `pnpm --filter @stroybazaar/supplier-app typecheck && cd apps/supplier-mobile && npx vitest run`
Expected: exit 0; supplier-mobile's dictionary tests pass.

- [ ] **Step 5: Commit**

```bash
git add apps/supplier-app/src apps/supplier-mobile/src/i18n/dictionaries.ts
git commit -m "supplier-app: book a spot for days, weeks or months, and see its results"
```

---

### Task 7: Buyer website: sponsored carousel, deals row, banners and pins

**Files:**
- Create: `packages/shared/src/sponsored.ts` (exported from `packages/shared/src/index.ts`), `packages/shared/src/sponsored.test.ts`
- Create: `apps/app/src/components/sponsored.tsx` (`SponsoredCarousel`, `SponsoredLabel`), `apps/app/src/app/sponsored/[bookingId]/route.ts`
- Modify: `apps/app/src/app/page.tsx`, `apps/app/src/app/catalog/[nodeId]/page.tsx`, `apps/app/src/components/product-card.tsx` (optional `href` and `sponsored` props), `apps/app/src/lib/api.ts` or a new `apps/app/src/lib/sponsored.ts` (`recordViews(bookingIds: string[]): Promise<void>`, never throws), `apps/app/src/lib/dictionaries.ts`

**Interfaces:**
- Consumes: Task 4's routes.
- Produces: `pinFirst<T extends { id: string }>(items: T[], pinned: { bookingId: string; productId: string }[]): { item: T; bookingId: string | null }[]` — pinned items that are in `items` first, in `pinned` order, each once; then the rest in their order; pinned ids not in `items` are dropped.

- [ ] **Step 1: Write the failing test** `packages/shared/src/sponsored.test.ts`:

```ts
it("moves pinned items that are listed to the top, once, and drops the rest", () => {
  const items = [{ id: "a" }, { id: "b" }, { id: "c" }];
  expect(pinFirst(items, [{ bookingId: "k1", productId: "c" }, { bookingId: "k2", productId: "x" }])).toEqual([
    { item: { id: "c" }, bookingId: "k1" }, { item: { id: "a" }, bookingId: null }, { item: { id: "b" }, bookingId: null },
  ]);
  expect(pinFirst(items, [])).toEqual(items.map((item) => ({ item, bookingId: null })));
});
```

- [ ] **Step 2: Run to see it fail**

Run: `cd packages/shared && npx vitest run src/sponsored.test.ts`
Expected: FAIL — `pinFirst` is not exported.

- [ ] **Step 3: Implement `pinFirst`; run the test**

Run: `cd packages/shared && npx vitest run src/sponsored.test.ts`
Expected: PASS.

- [ ] **Step 4: Website.** Home: the existing hero becomes the carousel's first slide (always first), followed by one slide per `carousel` entry built from the campaign's title, rule ("−15%" or "Sale prices") and supplier name, labelled "Sponsored", linking to `/sponsored/{bookingId}?to=/deals/{campaignId}`; it rotates every 6 seconds, pauses on hover and has dots (client component; without sponsored slides it is the hero alone). A "Deals this week" section with `deals` as product cards, booked ones labelled and linked through `/sponsored/…`; hidden when empty. Catalog node page: banners under the page header (the same carousel, banner size, no site slide) and the product grid in `pinFirst` order, pinned cards labelled. Each page calls `recordViews` with the booking ids it renders. `/sponsored/[bookingId]` (route handler): POST the click to the API (errors ignored) and redirect to `to` when it is a same-site path (`/` and not `//`), else `/`. Label copy: "Sponsored" / "Реклама" / "Реклама"; section title "Deals this week" / "Акции недели" / "Аксияҳои ҳафта".
- [ ] **Step 5: Verify**

Run: `pnpm --filter @stroybazaar/app typecheck`
Expected: exit 0.

- [ ] **Step 6: Commit**

```bash
git add packages/shared/src apps/app/src
git commit -m "Buyer website: sponsored carousel, deals this week, category banners and pinned products"
```

---

### Task 8: Final checks

- [ ] **Step 1: Verify the whole repository**

Run: `pnpm -r typecheck`, then `pnpm -r --workspace-concurrency=1 test`
Expected: both exit 0; every suite passes (430 before this plan, plus the new tests).

- [ ] **Step 2: Apply the migration to the local dev database** (additive; no data deleted)

Run: `pnpm --filter @stroybazaar/db db:deploy`, then the drift check (prisma migrate diff from migrations to the schema against a scratch shadow database)
Expected: "All migrations have been successfully applied" with `20261225190000_spots`; the diff shows only `DROP INDEX "Product_specs_gin"`.

- [ ] **Step 3: Commit** anything the checks changed (nothing is expected).
