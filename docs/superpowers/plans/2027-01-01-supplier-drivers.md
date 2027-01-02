# Suppliers' own drivers, and a delivery price the buyer accepts: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to
> implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When delivery isn't covered, the supplier puts a delivery price on the order and the buyer accepts the total; suppliers'
own drivers sign in and deliver; the load board and its drivers go away.

**Architecture:** The price, its answer, the named driver and a history live on the order. All rules sit in
`packages/server/src/delivery.ts`, so supplier-api, api, admin-api and delivery-api say the same. delivery-api keeps every route for
delivery; a driver is whoever proved a phone number that is on a supplier's list. Loads that already have a driver keep a small
read-and-finish path.

**Tech Stack:** as in the repo: Express 5 with `ApiRouter`, zod, Prisma / Postgres, Vitest, Next.js 16, Expo. No new libraries.

**Spec:** `docs/superpowers/specs/2027-01-01-supplier-drivers-design.md`

## Global Constraints

- Branch `supplier-drivers`, from `main`. Nothing from `payments-part-2`. No push, merge or deploy without the owner.
- Add-only migrations: no table, column or row is deleted.
- `Order.total` stays the products total. Final price = `total` + delivery price.
- All texts in Tajik, Russian and English. Nothing says a driver is verified or checked by StroyBazaar.
- Lock order: order → load → driver, through `lockOrderAndLoad`; decide only on what is read after the lock.
- Delivery price: 0 to 100,000 TJS, two decimals.
- Only the order's buyer answers a price; only that supplier's staff set one or name a driver; only the named driver takes the driver's steps.
- After any schema change in an API: `pnpm api:types`.

## Decided while planning

- **A driver must have proved the phone number.** The sign-up code is an admin setting and can be off; then anyone could register a
  driver's number and read buyers' addresses. Driver routes need `User.phoneVerifiedAt`; without it the driver website sends a code
  (`/auth/otp/request`, `/auth/otp/verify`) before showing anything. So drivers can't work in production until real SMS works there.
- Signing in stays phone and password, with codes as the admins set them; the spec's "SMS code" is the proof above.
- Saved own-driver numbers become `+992…`. The migration rewrites those it can read; others stay and the supplier sees "correct this number".
- A driver of the old kind who gives a load back, or is dropped, ends it: there is no board to return to. The order goes on the new way.
- The buyer has two choices: pick up, or the supplier delivers (`supplier` or `supplier_priced`, whichever the supplier's setting gives; never both).
  Pickup is offered wherever the supplier has a pickup address; the switch for it goes away.
- Prices by vehicle stay in `GET /delivery-ways` under `prices`, used only for the range.

## Review Focus

1. The supplier changes the price at the moment the buyer accepts: the buyer is never bound to a price they didn't see (Task 2).
2. Someone registers with a driver's number without proving it: they see no order (Task 3).
3. A driver removed, or whose number changed, while carrying an order: no access from then on, and the supplier can still finish it (Task 3).
4. Orders and loads in every state at the migration, with a driver on the way (Task 1).
5. The buyer confirms receipt, or the supplier sends the goods, before a price was accepted: refused everywhere, also from the assistant (Task 2).

---

### Task 1: Data, and the change of running orders

**Files:** modify `packages/db/prisma/schema.prisma`; create migrations `20270103090000_order_cancelled_priced` (enum values only)
and `20270103090100_supplier_drivers`; test `apps/delivery-api/test/migration.test.ts`.

**Produces:**
- `OrderStatus.cancelled`, `DeliveryWay.supplier_priced`.
- `Order`: `deliveryPrice Decimal?`, `deliveryPricedAt?`, `deliveryAcceptedAt?`, `deliveryDeclinedAt?`, `deliveryDeclineNote?`,
  `ownDriverId?` (relation, `SetNull`), `driverPickup Json?` (`{ address, note }`), `goodsPickedUpAt?`, `goodsDeliveredAt?`,
  `cancelledAt?`, `cancelledBy RaterKind?`, `cancelReason?`.
- `OrderEvent { id, orderId, kind OrderEventKind, actorId?, amount Decimal?, note?, createdAt }`, kinds `priced`, `price_accepted`,
  `price_declined`, `driver_named`, `driver_removed`, `picked_up`, `delivered`, `taken_over`, `cancelled`, `way_changed`.
- `OwnDriver`: index on `phone`.

- [x] **Step 1: Write the failing test.** It applies the second migration's data statements (split from the file at `-- data`) to rows it made, and asserts:
  - a supplier with ways `[buyer_driver, pickup]` gets `[supplier_priced, pickup]`; `[supplier, buyer_driver]` gets `[supplier]`;
    `[pickup]` gets `[supplier_priced, pickup]`; `[supplier, pickup]` is unchanged
  - a `buyer_driver` order that is `placed`, or `confirmed` with no driver chosen, becomes `supplier_priced`; one whose driver is
    chosen or on the way keeps its way, and its load its status
  - every `open` load becomes `cancelled` with `closedAt`, no `activeOrderId`, its waiting requests `not_chosen`, and a `LoadEvent`
  - own drivers' `90 111 22 33`, `992901112233`, `+992 (90) 111-22-33` all become `+992901112233`; `12345` stays
  - running it twice changes nothing more
- [x] **Step 2: Run** `bash /tmp/suite.sh delivery-api migration`. Expected: FAIL, the migration file is missing.
- [x] **Step 3: Write schema and both migrations.** Two, because Postgres can't use a new enum value in the transaction that adds it.
- [x] **Step 4: Run again.** Expected: PASS. Then the whole `delivery-api` suite: PASS, nothing reads the new fields yet.
- [x] **Step 5: Commit** "Orders: a delivery price, the driver who brings it, and their history".

### Task 2: The price, the answer, cancelling

**Files:** modify `packages/server/src/delivery.ts`, `apps/delivery-api/src/{schemas,notices,app}.ts`,
`routes/supplier-ways.ts`, `routes/buyer.ts`, `apps/api/src/{schemas,serializers}.ts`, `routes/orders.ts`, `routes/suppliers.ts`,
`apps/supplier-api/src/{schemas,serializers}.ts`, `routes/{orders,account,spots}.ts`, `apps/admin-api/src/schemas.ts`, `routes/{orders,stats}.ts`;
tests `apps/delivery-api/test/price.test.ts` (new), `supplier-ways.test.ts`, `apps/api/test/delivery-ways.test.ts`, `apps/supplier-api/test/delivery-ways.test.ts`.

**Produces:**
- `deliveryOf(order, now?) => { state: "needs_price" | "waiting_buyer" | "declined" | "accepted", price: number | null, final: number, declineNote: string | null, overdue: boolean } | null`
  (null unless `supplier_priced`; `overdue` after 24 hours in the first three states).
- `priceAccepted(order): boolean`, true for every other way. `nextStepOf` takes `deliveryAcceptedAt` too and returns null after
  `confirmed` until accepted. `receiveOrder` refuses 409 `PRICE_NOT_ACCEPTED`.
- `addOrderEvent(tx, orderId, kind, { actorId, amount?, note? })`.
- `Order` in the three APIs: `delivery` (the object above, or null), `finalTotal`, `cancelled: { by, reason, at } | null`, `canCancel`.
- Routes in delivery-api:
  - `PUT /supplier/orders/{orderId}/delivery-price` `{ price }` → 204; also accepts an order that is `placed`. 409 `OTHER_WAY`, `PRICE_ACCEPTED`, `ORDER_CHANGED`.
  - `POST /supplier/orders/{orderId}/cancel` `{ reason }` and `POST /buyer/orders/{orderId}/cancel` → 204. 409 `CANT_CANCEL`.
  - `POST /buyer/orders/{orderId}/delivery-price/accept` `{ price }` → 204. 409 `PRICE_CHANGED` with `details.price`, `NO_PRICE`, `ORDER_CHANGED`.
  - `POST /buyer/orders/{orderId}/delivery-price/decline` `{ price, note? }` → 204, same refusals.
- `offeredWays`: `supplier_priced` is always possible, `buyer_driver` never; `prices` filled for `supplier_priced`.
- `offeredWays` gives `[supplier or supplier_priced, pickup if there is an address in the city]`.
- `DeliverySettings`: `{ covered, pickups, cities, citiesWithoutPickup }`. Not covered stores `supplier_priced`; `pickup` in `Supplier.ways` is no longer read.
- Buyer pushes: `price_sent`, `price_changed`, `driver_named`, `order_cancelled`.

- [x] **Step 1: Write the failing tests:**
  - price 250 on a 3,900 order: buyer's order shows `waiting_buyer`, `finalTotal` 4150, `total` 3900; accepting 250 gives `accepted`, `nextStatus` `out_for_delivery`
  - a price of 0 works; −1, 100001 and 1.005 get 422
  - the supplier changes 250 to 300: accepting 250 gives `PRICE_CHANGED`, `details.price` 300
  - accept and change sent together, 20 times: the order is accepted at a price only if the buyer sent exactly that price
  - declined with "too much": supplier sees `declined` and the note; a new price makes it `waiting_buyer` with no note
  - sending the goods or confirming receipt before acceptance is refused, through supplier-api, api and `confirm-receipt`
  - after acceptance a new price gives `PRICE_ACCEPTED` and cancelling `CANT_CANCEL`
  - both sides can cancel in `placed`, `needs_price`, `waiting_buyer`, `declined`; the supplier needs a reason; other ways can't be cancelled
  - cancel and price sent together: one wins, the other gets a clear 409
  - a stranger, another buyer and another supplier get 404 on every new route
  - a cancelled order isn't in sales, completed counts, campaign or spot results, and can't be reviewed
  - changing to pickup drops the price; "we deliver at our cost" makes `finalTotal` the products total
  - checkout: a supplier not covering delivery offers `supplier_priced` with no pickup address, and in a city without vehicle prices; `buyer_driver` gets 422 `WAY_NOT_OFFERED`
  - checkout offers exactly two choices when there is a pickup address in the city and one when there isn't, covered or not
  - every step leaves its `OrderEvent`; each push goes to the buyer once
- [x] **Step 2: Run** the three suites filtered to these files. Expected: FAIL on missing routes and fields.
- [x] **Step 3: Implement** in the files above.
- [x] **Step 4: Run** `pnpm api:types`, then `delivery-api`, `api`, `supplier-api`, `admin-api`, `agent-api` in full. Expected: PASS.
- [x] **Step 5: Commit** "A delivery price the buyer accepts, and cancelling until then".

### Task 3: Drivers who sign in

**Files:** create `apps/delivery-api/src/routes/driver-orders.ts`, `apps/delivery-api/test/driver-orders.test.ts`; modify
`routes/supplier-ways.ts`, `schemas.ts`, `notices.ts`, `app.ts`.

**Produces:**
- `OwnDriverInput` adds `checked: true` when adding (422 without it); `phone` is stored as `+992…`, 422 `BAD_PHONE` otherwise.
- `PUT /supplier/orders/{orderId}/own-driver` `{ ownDriverId, pickup?: { address, note? } }`: needs `priceAccepted`; 409 `PICKED_UP` once the goods left;
  422 `PICKUP_ADDRESS_REQUIRED` when neither sent nor saved for the city. Sets `ownDriverId`, the copy and `driverPickup`.
- `GET /driver/me` → `{ phone, proved, suppliers: { id, name }[], oldLoads: boolean }`.
- `GET /driver/orders` → to do first, then the last 100 done. `GET /driver/orders/{orderId}` → goods, pickup, address, phones, `collect: number | null`.
- `POST /driver/orders/{orderId}/picked-up` and `/delivered` → `{ status }`; 409 `ORDER_CHANGED`.
- Driver SMS `order_given`, `order_taken_away`. 403 `PHONE_NOT_PROVED`, `NOT_A_DRIVER`.

- [x] **Step 1: Write the failing tests:**
  - a named driver sees the order, taps both steps, and the order moves `out_for_delivery` → `delivered`
  - an account with the same number but `phoneVerifiedAt` null gets `PHONE_NOT_PROVED` on each route, and no order id in the answer
  - a number on two suppliers' lists sees both suppliers' orders, and nobody else's
  - after the supplier changes the number, removes the driver or names another, the old one gets 404, also mid-delivery; the supplier can still finish by hand
  - `collect` is the final price on cash orders (4150), null on bank transfer
  - addresses and phones are hidden 24 hours after delivery
  - driver and supplier tap together: one step, the other 409
  - naming a driver before the price is accepted is refused
  - one SMS when named, one to the old driver when changed, none when the same driver is saved again
- [x] **Step 2: Run** `delivery-api driver-orders`. Expected: FAIL with 404 `ROUTE_NOT_FOUND`.
- [x] **Step 3: Implement.**
- [x] **Step 4: Run** `pnpm api:types` and the whole suite. Expected: PASS.
- [x] **Step 5: Commit** "Suppliers' drivers see their orders and move them".

### Task 4: The load board closes

**Files:** delete from `apps/delivery-api/src`: `routes/board.ts`, `routes/photos.ts`, applying and ratings in `routes/drivers.ts`, posting,
choosing and rating in `routes/supplier.ts`, `routes/buyer.ts` and `loads.ts`, checks of drivers in `routes/admin.ts`, `expireLoads`; the tests that only
cover them; `"delivery"` in `packages/server/src/features.ts`. Test `apps/delivery-api/test/old-loads.test.ts`.

**Produces:** kept for loads with a driver: `GET /my-loads`, `GET /my-loads/{id}`, its three steps, `GET /buyer/orders/{id}/delivery`,
`GET /supplier/orders/{id}/delivery`, `POST /supplier/loads/{id}/drop`, `POST /buyer/loads/{id}/drop`, the admin's load pages and correcting, `tellDrivers`.
`releaseLoad(loadId, by, actorId)` replaces `reopenLoad`: the load ends `cancelled`, a `buyer_driver` order becomes `supplier_priced`.

- [x] **Step 1: Write the failing tests:** an assigned load can be picked up and delivered; dropped or given back, it ends and the order needs a price
  (buyer's) or stays the supplier's; posting a load answers 404; nothing opens a load any more.
- [x] **Step 2: Run.** Expected: FAIL.
- [x] **Step 3: Remove and replace.** Tables and history stay.
- [x] **Step 4: Run** `pnpm api:types` and all API suites. Expected: PASS. In the commit text, name each removed test file and what it covered.
- [x] **Step 5: Commit** "The load board closes; loads with a driver are finished".

### Task 5: Supplier website

**Files:** modify `apps/supplier-app/src/components/{delivery-card,covered-choice,ui}.tsx`, `app/(dashboard)/{orders,delivery}/page.tsx`, `app/(dashboard)/page.tsx`,
`lib/{actions,api,dictionaries}.ts`, `packages/shared/src/{way-texts,delivery-texts,delivery}.ts`; delete `components/candidates.tsx`; create `components/price-form.tsx`.

**Produces:** in shared: `priceRange(prices: number[]): { min, max } | null`, `outsideRange(price, range): boolean` (test `delivery.test.ts`), and the texts
of every `delivery.state.*` for both sides.

- [x] **Step 1: Failing test** for the two functions: `[]` gives null; 60 and 700 are inside, 59.99 and 700.01 outside; null range is never outside. Run, see it fail, write them, see it pass.
- [x] **Step 2: Price form** on the order: range, live final price, one question when outside the range, cancel with a reason.
- [x] **Step 3: Driver part:** who brings it, pickup address filled in, "correct this number"; the "You have checked…" tick when adding one.
- [x] **Step 4: Covered / not covered,** and the pickup address per city with a reminder where it is missing; orders page shows what each order waits for, and a tab for cancelled.
- [x] **Step 5: Run** types, `packages/shared` tests and the site's build. Expected: clean. **Commit** "Supplier website: a delivery price and your own drivers".

### Task 6: Buyer website

**Files:** modify `apps/app/src/components/{cart-view,order-way,status,order-actions}.tsx`, `app/orders/page.tsx`, `app/orders/[orderId]/page.tsx`, `lib/{actions,api,dictionaries}.ts`; delete `components/candidates.tsx`.

- [x] **Step 1: Checkout:** two choices, "I'll pick it up" (with the address) and "The supplier delivers" (free, or with the range); products total, range or the sentence without one, "you accept the final price before anything is sent"; the cash note.
- [x] **Step 2: Order page:** products + delivery = final price; accept and decline with the price shown in the form; `PRICE_CHANGED` shows the new one; cancel; the driver; pickup instead. Receipt only once accepted.
- [x] **Step 3: Run** types and build. Expected: clean. **Commit** "Buyer website: see, accept or decline the final price".

### Task 7: Driver website

**Files:** modify `apps/delivery-app/src/app/page.tsx`, `(driver)/layout.tsx`, `(driver)/loads/**` (kept, linked only when `oldLoads`), `lib/{api,actions,dictionaries}.ts`, `components/load-ui.tsx`;
create `(driver)/orders/page.tsx`, `(driver)/orders/[orderId]/page.tsx`, `(driver)/prove/page.tsx`; delete `(driver)/{apply,board}`, `photos`, `components/driver-form.tsx`, ratings in `(driver)/profile`.

- [x] **Step 1: Pages:** my orders; one order with "Collect {amount} for {supplier}" or "Collect nothing"; the two steps; "Ask your supplier to add this number"; proving the number by code.
- [x] **Step 2: Run** types and build. Expected: clean. **Commit** "Driver website: the orders your suppliers give you".

### Task 8: Admin website

**Files:** modify `apps/admin-app/src/app/admin/{orders/page,delivery/page,delivery/prices/page,delivery/loads/[loadId]/page}.tsx`, menu, `components/console-ui.tsx`, `lib/dictionaries.ts`;
create `app/admin/orders/[orderId]/page.tsx` with `GET /orders/{orderId}` in `apps/admin-api/src/routes/orders.ts` (test `apps/admin-api/test/orders.test.ts`); delete `app/admin/delivery/{drivers,photos}`.

- [x] **Step 1: Failing test:** an admin gets an order with its price, driver and events in order with names; others 403. See it fail, add the route, see it pass.
- [x] **Step 2: Pages:** order with its history; prices called a guide range; old loads stay readable; no drivers to approve.
- [x] **Step 3: Run** types, `admin-api`, build. Expected: clean. **Commit** "Admin website: each order's delivery price, driver and steps".

### Task 9: Phone apps

**Files:** modify `apps/mobile-app/src/screens/{CheckoutScreen,OrderDeliveryScreen}.tsx`, `components/{OrderCard,DeliveryStatus}.tsx`, `api/client.ts`, `i18n/translations.ts`;
`apps/supplier-mobile/src/components/{DeliveryCard,CoveredChoice,Status}.tsx`, `screens/{OrdersScreen,OrderDetailScreen}.tsx`, `i18n/dictionaries.ts`, its tests.

- [x] **Step 1: Failing tests** in supplier-mobile: the price sent is a number with two decimals, a price outside the range asks once, a declined note is shown.
- [x] **Step 2: Both apps** as the websites; opening an order from a push shows the price to accept.
- [x] **Step 3: Run** supplier-mobile tests, both typechecks, both Android bundles. Expected: clean. **Commit** "Phone apps: the final price, and suppliers' drivers".

### Task 10: Assistant, docs, demo data, and a run through

**Files:** modify `apps/mcp-server/src/{tools,prepare}.ts` and tests, `apps/agent-api/src/prompt.ts`, `packages/db/src/demo-data.ts`, `README.md`, `docs/{business-model,development,api-integration}.md`, `deploy/README.md`.

- [x] **Step 1: Failing test** in mcp-server: preparing "out for delivery" before the price is accepted says what the order waits for; no tool can set a price. Then make it pass.
- [x] **Step 2: Docs,** with the steps before going live: real SMS for drivers, telling registered drivers, a backup before the migration.
- [x] **Step 3: Browser run** on a copy of the sites with its own schema: covered; not covered accepted, declined then accepted, cancelled by each side; pickup; driver with and without a proved
  number; cash and bank transfer; a running old load finished and one dropped; three languages at 390 px. Expected: every step as the spec says, no raw text keys, no page errors.
- [x] **Step 4: All suites, types, builds and bundles.** Expected: PASS. **Commit** "Supplier drivers: assistant, docs and demo data".

Then one fresh review of the whole branch, one pass of fixes, and the report.
