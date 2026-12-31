# Delivery Part 1 (Load Board) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A supplier puts an accepted order on a load board; independent drivers ask for it; the supplier chooses one; the driver's steps move the order.

**Architecture:** A new `delivery-api` (Express, shared `ApiRouter`, shared Postgres) holds drivers, prices, loads, requests and ratings. The apps call it directly with their usual sign-in token. Rules that touch orders live in `packages/server/src/delivery.ts`, so `supplier-api`, `api` and `delivery-api` run the same code. Drivers use a new Next.js site, `delivery-app`.

**Tech Stack:** As the repository: Node 22, Express 5, Prisma 6, Zod 4, Next.js 16, Expo, Vitest, pnpm + Turbo.

**Spec:** docs/superpowers/specs/2026-12-30-delivery-part-1-design.md

## Global Constraints

- `delivery-api`: port 4009, host `delivery-api.<BASE_DOMAIN>`. `delivery-app`: port 3003, host `delivery.<BASE_DOMAIN>`.
- Every screen text in tj, ru and en; money in TJS.
- Late: picked up more than 30 minutes after the promised arrival. Two chosen loads: arrivals at least 2 hours apart.
- An open load expires 24 hours after its ready time. Reminder 1 hour after posting. Ratings: 1–5, within 30 days of delivery.
- Pickup and drop-off are in the order's city. The delivery price is never shown to the buyer.
- Drivers never collect money for goods: the page says "Don't collect money for the goods" on cash on delivery loads.
- Feature key `delivery`, off by default.
- Licence and vehicle photos never go to media-api: only admins and the driver can open them.
- Read `node_modules/next/dist/docs/` before writing Next.js code (apps/app/AGENTS.md).
- Add migrations only; never reset or reseed the dev database.

## Review Focus

1. Two staff choose different drivers at once: one wins, the other gets 409 `LOAD_CHANGED`. (Task 5)
2. One driver is chosen by two suppliers at once for overlapping times: only one succeeds, 409 `DRIVER_BUSY`. (Task 5)
3. A buyer confirms receipt while a driver still has the load: the load closes and the driver's next tap answers 409, not an error page. (Task 2, 6)
4. A driver is suspended, or edits their vehicle, while they have requests waiting: they can't be chosen; a load they already have continues. (Task 5)
5. A photo upload that isn't an image, or an address with only spaces: 422 with a plain message. (Task 3, 4)

## File Structure

| Path | Responsibility |
|---|---|
| `packages/db/prisma/schema.prisma` + 2 migrations | Delivery tables; `driver` in `LoginApp` |
| `packages/shared/src/delivery.ts` | Constants, `loadFit`, `isLate`, `arrivalsClash`, `sortCandidates` |
| `packages/server/src/delivery.ts` | Order and load rules used by three APIs |
| `apps/delivery-api/src/routes/{drivers,photos,board,supplier,buyer,admin}.ts` | One file per audience |
| `apps/delivery-api/src/{notices,upkeep,schemas,serializers}.ts` | SMS, expiry, API shapes |
| `apps/delivery-app/` | Driver website |
| existing apps | Delivery card on orders; admin pages |

---

### Task 1: Data and shared rules

**Files:** Modify `packages/db/prisma/schema.prisma`, `packages/shared/src/index.ts`. Create two migrations (`driver_login`, `delivery`), `packages/shared/src/delivery.ts`, `delivery.test.ts`.

**Produces (models):**
- `VehicleSize { id, name Json, maxKg Int, position Int, active Boolean }`
- `DeliveryPrice { sizeId, city City, amount Decimal(12,2) }`, id `[sizeId, city]`
- `Driver { id, userId @unique, status DriverStatus, name, sizeId, capacityKg Int, plate, cities City[], licencePhotoId, vehiclePhotoId, rejectReason?, createdAt, updatedAt }`; `DriverStatus = pending | approved | rejected | suspended`
- `DriverPhoto { id, userId, mime, bytes, createdAt }`
- `Load { id, orderId, supplierId, city, sizeId, price Decimal(12,2), weightKg Int, pickupAddress, pickupArea, dropoffArea, readyAt, note?, status LoadStatus, driverId?, arriveAt?, assignedAt?, pickedUpAt?, deliveredAt?, createdAt, updatedAt }`; `LoadStatus = open | assigned | picked_up | delivered | cancelled | expired`
- `LoadRequest { id, loadId, driverId, arriveAt, status, createdAt }`, unique `[loadId, driverId]`; `LoadRequestStatus = waiting | withdrawn | chosen | not_chosen`
- `LoadEvent { id, loadId, kind LoadEventKind, driverId?, actorId?, late Boolean @default(false), createdAt }`; kinds `posted, chosen, driver_cancelled, supplier_dropped, picked_up, delivered, cancelled, expired, admin_changed`
- `DriverRating { id, loadId, driverId, by RaterKind (supplier | buyer), stars Int, comment?, createdAt }`, unique `[loadId, by]`

**Produces (shared):**
- `loadFit(load: { sizeMaxKg: number; weightKg: number }, driver: { sizeMaxKg: number; capacityKg: number }): "ok" | "too_small"`
- `isLate(arriveAt: Date, pickedUpAt: Date): boolean`, `arrivalsClash(a: Date, b: Date): boolean`
- `sortCandidates<T extends Candidate>(list: T[], by: "soonest" | "rating" | "deliveries"): T[]`

- [ ] Write failing tests in `delivery.test.ts`: exactly 30 minutes is not late, 31 is; exactly 2 hours apart doesn't clash, 1 h 59 does; a 1,000 kg load is too small for a 900 kg driver, and for a bigger size; soonest first, ties by rating; drivers without ratings come after rated ones when sorting by rating.
- [ ] Run `npx vitest run src/delivery.test.ts` in `packages/shared`. Expected: fails, module missing.
- [ ] Write the module; rerun. Expected: passes.
- [ ] Add the enum value in its own migration (`ALTER TYPE "LoginApp" ADD VALUE 'driver'`), then the tables. Add by hand: `CREATE UNIQUE INDEX "Load_one_active_per_order" ON "Load"("orderId") WHERE "status" IN ('open','assigned','picked_up')`.
- [ ] Run `pnpm db:migrate` and `pnpm --filter @stroybazaar/db typecheck`. Expected: applied, clean, no drift.
- [ ] Commit.

### Task 2: Order rules in one place

**Files:** Create `packages/server/src/delivery.ts`. Modify `packages/server/src/{index,features}.ts`, `apps/supplier-api/src/{routes/orders,schemas,serializers}.ts`, `apps/api/src/routes/orders.ts`. Test: `apps/supplier-api/test/delivery-orders.test.ts`, `apps/api/test/delivery-orders.test.ts`.

**Produces:** (`Tx` = `Prisma.TransactionClient`; lock order everywhere is order row, load row, driver row)
- `lockOrderAndLoad(tx: Tx, orderId: string): Promise<{ order: Order; load: Load | null }>` (`SELECT … FOR UPDATE`; `load` is the active one)
- `moveOrderByHand(tx: Tx, orderId: string, from: OrderStatus, to: OrderStatus, actorId: string): Promise<void>`
- `closeLoadOnReceipt(tx: Tx, orderId: string, actorId: string): Promise<void>`
- `"delivery"` in `FEATURE_KEYS`; supplier-api's `Order.nextStatus` is null while a load is `assigned` or `picked_up`

- [ ] Write failing tests for both APIs' `PATCH /orders/{id}`: no load, works as today; open load, the order moves and the load is `cancelled`; assigned or picked up, 409 `DRIVER_HAS_LOAD` and nothing changes. For `confirm-receipt`: a picked-up load becomes `delivered`, an open or assigned one `cancelled`; confirming twice changes nothing.
- [ ] Run both files. Expected: the load cases fail.
- [ ] Implement and use the helpers in both APIs. The assistant needs no code: it reads `nextStatus` and saves through supplier-api.
- [ ] Run all supplier-api, api, mcp-server and agent-api tests. Expected: pass.
- [ ] Commit.

### Task 3: delivery-api, drivers and sign-in

**Files:** Create `apps/delivery-api/` (copy the setup of `apps/help-api`, without the bot), `src/routes/{drivers,photos}.ts`. Modify `packages/server/src/auth.ts` (`SetupApp`), `apps/auth-api/src/{account,schemas}.ts`, `routes/signup.ts`, `packages/api-client/{scripts/generate.mjs,src/index.ts}`. Tests: `apps/delivery-api/test/drivers.test.ts`, `apps/auth-api/test/driver-app.test.ts`.

**Produces:**
- auth-api accepts `app: "driver"`, open to every account; `POST /auth/signup/confirm` takes `app` (`buyer` by default, or `driver`)
- `GET /driver` (null before applying), `PUT /driver` (apply or change), `POST /photos`, `GET /photos/{photoId}`
- `approvedDriver(user: AuthUser): Promise<Driver>`, 403 `NOT_A_DRIVER` otherwise
- `createDeliveryClient(baseUrl, token?, supplierId?)`, types `DeliveryApi`, `DeliveryClient`

- [ ] Write failing tests: applying gives `pending`; changing size, capacity, plate or licence returns an approved driver to `pending`, changing the name or cities doesn't; a rejected driver can apply again; a suspended one gets 403 `DRIVER_SUSPENDED`; someone else's photo id is refused; a text file named `.jpg` gets 422 `UNSUPPORTED_IMAGE`; a photo opens for its driver and admins and is 404 for others; sign-in and sign-up with `app: "driver"` record that login.
- [ ] Run them. Expected: fail.
- [ ] Implement. Photos: JPEG, PNG or WebP by first bytes, 3.5 MB, 20 a day (as `apps/agent-api/src/routes/files.ts`), `Cache-Control: private, no-store`.
- [ ] Add delivery-api to `generate.mjs`, run `pnpm api:types`, rerun the tests and typecheck. Expected: pass.
- [ ] Commit.

### Task 4: Sizes, prices, admin and posting

**Files:** Create `apps/delivery-api/src/routes/{admin,supplier}.ts`. Test: `test/admin.test.ts`, `test/posting.test.ts`.

**Produces:**
- Admin: `GET/POST /admin/sizes`, `PATCH /admin/sizes/{id}`, `PUT /admin/sizes/{id}/prices`, `GET /admin/drivers`, `GET /admin/drivers/{id}`, `POST /admin/drivers/{id}/status { status, reason? }`, `GET /admin/loads`, `GET /admin/loads/{id}`
- Supplier (with `X-Supplier-Id`): `GET /supplier/orders/{orderId}/delivery` (offered sizes with prices, last pickup address and area, active or latest load, `remindToChoose`), `POST /supplier/orders/{orderId}/loads`, `POST /supplier/loads/{id}/cancel`

- [ ] Write failing tests: non-admins get 403; a size without a price in the order's city isn't offered; the load keeps its price after the price changes; refusals `FEATURE_OFF`, `ORDER_NOT_CONFIRMED`, `LOAD_EXISTS`, `NOT_OFFERED`, `TOO_HEAVY`, and `PAYMENT_NOT_AGREED` for cash on delivery without `goodsPaymentAgreed: true`; another supplier's order is 404; a ready time in the past or an address of spaces is 422; `remindToChoose` turns true an hour after posting; rejecting without a reason is 422.
- [ ] Run. Expected: fail. Implement. Run. Expected: pass.
- [ ] Commit.

### Task 5: Load board, asking and choosing

**Files:** Create `apps/delivery-api/src/routes/board.ts`, `src/notices.ts`. Modify `routes/supplier.ts`, `packages/shared/src/messages.ts`, `apps/admin-app/src/lib/dictionaries.ts` (purpose names). Test: `test/board.test.ts`, `test/choosing.test.ts`.

**Produces:**
- Driver: `GET /board`, `PUT /board/{loadId}/request { arriveAt }`, `DELETE /board/{loadId}/request`
- Supplier: `GET /supplier/loads/{id}/candidates?sort=`, `POST /supplier/loads/{id}/choose { requestId }`, `POST /supplier/loads/{id}/drop`
- `Candidate { requestId, name, size, capacityKg, rating: number | null, ratingCount, delivered, cancelled, late, deliveredForYou, arriveAt }`
- `notify(kind: "chosen" | "load_cancelled" | "approved" | "rejected", driver): Promise<void>`: SMS in the driver's language, never fails the request; purpose `delivery_notice`

- [ ] Write failing tests: the board's JSON contains no pickup address, delivery address, buyer name or phone; only the driver's cities, open and unexpired loads; asking for a load that is too big is 422 `VEHICLE_TOO_SMALL`; choosing sets `assigned`, marks others `not_chosen` and withdraws the driver's clashing requests; suspended or pending drivers can't be chosen; dropping reopens the load, makes the others `waiting` again and doesn't count as a cancellation.
- [ ] Write the two races with `Promise.all`: two choices on one load give one 200 and one 409 `LOAD_CHANGED`; one driver on two loads an hour apart gives one 200 and one 409 `DRIVER_BUSY`.
- [ ] Run. Expected: fail. Implement (locks as in Task 2). Run the races 20 times. Expected: pass every time.
- [ ] Commit.

### Task 6: Carrying the load, ratings and upkeep

**Files:** Modify `routes/board.ts`, `routes/supplier.ts`, `routes/admin.ts`. Create `routes/buyer.ts`, `src/upkeep.ts`. Test: `test/carrying.test.ts`, `test/ratings.test.ts`, `test/upkeep.test.ts`.

**Produces:**
- Driver: `GET /my-loads`, `GET /my-loads/{id}` (addresses, both phones, `dontCollect: boolean`), `POST /my-loads/{id}/{cancel|picked-up|delivered}`
- Buyer: `GET /buyer/orders/{orderId}/delivery` (status, driver's name, phone, vehicle, plate, arrival; no price), `POST /buyer/orders/{orderId}/rating`
- Supplier: `POST /supplier/loads/{id}/rating`; both ratings take `{ stars, comment? }`
- Admin: `POST /admin/loads/{id}/correct { status, reason }`
- `expireLoads(now: Date): Promise<number>`, run at start and every 5 minutes; posting also expires a stale load first

- [ ] Write failing tests: picked up → order `out_for_delivery`, delivered → order `delivered`; delivered before picked up is 409; another driver's load is 404; cancelling reopens the load and counts; cancelling after pickup is 409; after the buyer's receipt the driver's tap is 409 `LOAD_CHANGED`; a late pickup sets `late`; the driver loses both phones once the load is closed for a day; rating twice, after 30 days or before delivery is refused; the buyer's JSON has no price; a load expires at 24 hours, not before.
- [ ] Run. Expected: fail. Implement. Run all delivery-api tests. Expected: pass.
- [ ] Run `pnpm api:types`; commit.

### Task 7: Admin pages

**Files:** Create `apps/admin-app/src/app/admin/delivery/{page,drivers/page,drivers/[driverId]/page,prices/page,loads/[loadId]/page}.tsx`, a photo route `src/app/admin/delivery/photos/[photoId]/route.ts`. Modify `components/shell.tsx`, `lib/{api,actions,config,dictionaries,promotion}.ts`, `apps/admin-app/.env.example`.

- [ ] Build: drivers by status with photos and approve, reject (reason), suspend; sizes and a price grid by city; loads with their events and "correct"; the `delivery` switch beside the others.
- [ ] Typecheck and check in a browser in all three languages: a non-admin can't open a photo's address. Commit.

### Task 8: Driver website

**Files:** Create `apps/delivery-app/` (copy the setup of `apps/supplier-app`: session, i18n, proxy, layout): `login`, `signup`, `apply`, `board`, `loads`, `loads/[loadId]`, `profile`, `photos/[photoId]/route.ts`.

- [ ] Build phone-first pages. Board cards as in the brainstorm: goods, weight, areas, ready time, size, price, how many asked, an arrival time and "Ask for this load"; loads that don't fit say why. "My loads" shows waiting, chosen, not chosen and past ones. Board and load pages refresh every 20 seconds while visible (`packages/shared/src/live-refresh.ts`).
- [ ] Pending, rejected and suspended drivers see what happens next instead of the board.
- [ ] Typecheck, build, and check at 390 px in all three languages: no sideways scrolling. Commit.

### Task 9: Supplier website and phone app

**Files:** Create `apps/supplier-app/src/components/delivery-card.tsx`, `apps/supplier-mobile/src/components/DeliveryCard.tsx`, `apps/supplier-mobile/src/hooks/useDelivery.ts`. Modify the orders page and `OrderDetailScreen.tsx`, each app's API client, config, dictionaries and `.env.example`.

- [ ] Build the card shown for a confirmed order when `features` has `delivery`: deliver it ourselves, or request a driver; then candidates with the three sorts and "Choose"; then the driver's details, drop, and rating. Cash on delivery shows the required tick.
- [ ] If delivery-api can't be reached the order page still works, with a short message in the card.
- [ ] Typecheck both; check in a browser with the switch off (nothing new shows) and on. Commit.

### Task 10: Buyer's order

**Files:** Modify `apps/app/src/app/orders/[orderId]/page.tsx`, `apps/mobile-app/src/components/OrderCard.tsx`, both apps' API clients, dictionaries and `.env.example`. Create `apps/app/src/components/delivery-status.tsx`, `apps/mobile-app/src/components/DeliveryStatus.tsx`.

- [ ] Show the driver, vehicle, plate, phone and progress, and a rating after delivery; nothing when the order has no load or delivery-api can't be reached.
- [ ] Typecheck both; check in a browser. Commit.

### Task 11: Whole run, deployment files and docs

> Changed by the owner afterwards: one deploy (`deploy/stroybazaar/`) and one database. See the spec, "Production".

**Files:** Create `deploy/stroyporter/{compose.prod.yaml,Dockerfile,.env.example,README.md}` (project `stroyporter`, image `stroyporter:latest`, services `delivery-api` and `delivery-app`, external network `stroybazaar_internal`). Modify `deploy/compose.prod.yaml` (only `DELIVERY_API_URL` for the websites and `MESSAGE_API_KEY_DELIVERY` for message-api), `deploy/README.md`, `README.md`, `.env.example`, `docs/{development,api-integration,business-model}.md`, `Dockerfile` (leave out the two delivery apps), demo data for local development.

- [ ] Check both compose files with `docker compose config` (or podman's), and build the `stroyporter` image locally.
- [ ] Stop delivery-api and check that the supplier's and buyer's order pages still open.
- [ ] Do the spec's full run in a browser: apply, approve, post, two drivers ask, choose, pick up, deliver, confirm, both rate.
- [ ] Run every test suite, typecheck and build. Expected: all pass.
- [ ] Commit. Deploying is a separate step that needs the owner's go-ahead.
