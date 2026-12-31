# Payments part 1 (payment-api, ads, premium) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to
> implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Suppliers pay through Alif for ad bookings and for a 30-day pass to the assistant; admins see, refund and switch it all.

**Architecture:** A new `apps/payment-api` alone talks to Alif, behind a small gateway module with a stand-in for local work. What a
payment switches on (a booking, a pass) is decided in `packages/server/src/payments.ts`, in the transaction that marks it paid.
supplier-api and agent-api read the same tables and never need payment-api to be running.

**Tech Stack:** as in the repo: Express 5 with `ApiRouter`, zod, Prisma / Postgres, Vitest, Next.js 16, Expo. No new libraries.

**Spec:** `docs/superpowers/specs/2026-12-31-payments-design.md` (build order step 1). Delivery payments, drivers' details and payouts
are part 2 and get their own plan. Nothing here is specific to suppliers in the gateway or the payment steps, so part 2 can add buyers.

## Global Constraints

- A payment is paid only after payment-api itself asked Alif for the status. The return page and the callback alone prove nothing.
- The price comes from the database, never from a request. Amounts are somoni, `Decimal(12,2)`, sent and signed as the same string with
  two decimals (`"150.00"`).
- All switches are off by default. With them off, every app behaves exactly as today.
- Lock order in every transaction: `lockPayments(tx, supplierId)`, then `lockSpot`, then rows. Re-read after locking.
- Migration only adds. New enum values aren't used inside the migration that adds them.
- The stand-in never runs with `NODE_ENV=production`. Production takes only `ALIF_URL=https://web.alif.tj`.
- Never log the terminal password, signatures, or a whole callback body.
- Texts in tj, ru, en; shared ones in `packages/shared`. Tajikistan dates.
- Database test suites run at the same time only with a schema each (`?schema=test_<name>`), never two on one schema.

## Review Focus

- The money arrives after the ad's 30 minutes, and another supplier has the place: refunded, never both booked.
- A person opens Pay twice (two tabs, or the back button) and pays both: the second is refunded. Buying a second pass on purpose, after the
  first is paid, is not mistaken for that.
- Alif doesn't answer while refunding: the refund isn't sent again blindly, and an admin can't also send it by hand if Alif did it.
- A supplier with a pass isn't stopped by what trial users spent, or by the shared monthly total.
- Switching premium on while suppliers are in the middle of chats: they get their trial, not a locked door.

## Data (migration `20270101090000_payments`)

- `enum PaymentKind { booking pass }`, `enum PaymentStatus { waiting paid failed refund_due refunding refunded }`,
  `enum PassSource { trial paid gift }`; `BookingStatus` gains `waiting`, `unpaid`; `Booking.payBy DateTime?`
- `Payment`: `id`, `orderNo @unique` (what Alif sees: `SB-` + id), `kind`, `supplierId`, `userId`, `bookingId?`, `feature?`, `groupId`,
  `amount`, `method`, `status`, `payUrl?`, `transactionId?`, `nextCheckAt?`, `paidAt?`, `failedAt?`, `refundAmount?`, `refundReason?`,
  `refundByHand @default(false)`, `refundReference? @unique`, `refundedById?`, `refundedAt?`, `createdAt`, `updatedAt`; indexes on
  `(supplierId, createdAt)`, `(status, nextCheckAt)`, `bookingId`, `groupId`
- `PaymentEvent`: `id`, `paymentId`, `kind String`, `note?`, `actorId?`, `createdAt`
- `PremiumPass`: `id`, `supplierId`, `feature String`, `source`, `paymentId? @unique`, `givenById?`, `startsAt`, `endsAt`, `reminded Int @default(0)`,
  `createdAt`; index `(supplierId, feature, endsAt)`; in SQL, a unique index on `(supplierId, feature)` where `source = 'trial'`
- `PaymentSettings` (row 1): `adsOn false`, `premiumOn false`, `cardsOn false`, `trialDays 30`, `passUsd Decimal(8,2) 5`, `updatedAt`, `updatedById?`
- `PremiumPrice`: `feature @id`, `price Decimal(12,2)`, `on Boolean`
- `AssistantUsage.onPass Boolean @default(false)`

## Files

- Create `apps/payment-api/` (copy delivery-api's package, tsconfig, tsup, vitest, export script and `test/{database-url,global-setup}.ts`):
  `src/{app,index,schemas,serializers,notices,upkeep,payments}.ts`, `src/alif/{sign,client,stand-in,index}.ts`, `src/routes/{supplier,alif,admin}.ts`
- Create `packages/server/src/payments.ts` (settings, locks, booking and pass rules), `packages/shared/src/payment-texts.ts`
- Modify `packages/server/src/spots.ts`; supplier-api and admin-api `routes/spots.ts`; agent-api `limits.ts`, `turn.ts`, `schemas.ts`,
  `routes/conversations.ts`; `packages/shared/src/messages.ts` (purpose `payment_notice`); `packages/api-client` (client and generator)

---

### Task 1: Tables, service skeleton, shared rules

**Interfaces (produces), `packages/server/src/payments.ts`:**
- `PREMIUM_FEATURES = ["assistant"] as const`; `PASS_DAYS = 30`; `PAY_MINUTES = 30`; `METHODS = ["korti_milli","wallet","visa","mastercard"]`; `REFUNDABLE = ["korti_milli","wallet"]`
- `loadPaymentSettings(db?): Promise<{ adsOn, premiumOn, cardsOn, trialDays, passUsd: number, prices: { feature, price: number, on }[], updatedAt, updatedById }>`
- `lockPayments(tx, supplierId): Promise<void>` (advisory lock, first key 3; spots use 2)
- `premiumAccess(supplierId, feature, db?, now?): Promise<{ state: "open" | "trial_ready" | "trial" | "pass" | "none"; passId: string | null; startsAt: Date | null; endsAt: Date | null }>`.
  `open` when premium or the feature is off; `endsAt` is the end of the last pass that follows without a gap
- `startTrial(supplierId, feature)`: does nothing unless the state is `trial_ready`
- `addPass(tx, { supplierId, feature, source, days, paymentId?, givenById? })`: starts now, or when the current pass or trial ends
- `releaseUnpaid(tx, spotId, now?)`: the spot's `waiting` bookings past `payBy` become `unpaid` and lose their places. Caller holds `lockSpot`
- `bookPaid(tx, bookingId): Promise<"booked" | "refund">`: `waiting` becomes `booked`; `unpaid` too, if every place is still free and it hasn't
  ended; anything else is `refund`
- `refundPayment(tx, payment, { amount, reason, actorId? })`: sets `refund_due`; `refundByHand` unless the amount is full and the method in `REFUNDABLE`

- [ ] Write `apps/payment-api/test/{openapi,rules}.test.ts`. In `rules`:
  - "is open while premium is off", "offers a trial once", "a trial can't start twice at the same moment" (`Promise.all` of two → one row)
  - "a pass bought during the trial starts when it ends": `endsAt` = trial end + 30 days
  - "books a late payment when the place is free, refunds it when taken, and refunds a booking someone cancelled"
  - "sends a part refund and a Visa refund to the by-hand list"
- [ ] Run `pnpm --filter @stroybazaar/payment-api test`: fails, the module is missing
- [ ] Add the schema and migration (take out the generated `DROP INDEX "Product_specs_gin"`), the skeleton on port 4010 with `/health` and `/openapi.json`, and the rules
- [ ] Run again: passes. `pnpm typecheck` for payment-api, server, db: clean. Commit

### Task 2: Alif behind one module

**Interfaces (produces), `src/alif/index.ts`:**
```ts
type AlifStatus = { status: "pending" | "ok" | "failed" | "canceled"; transactionId: string | null; amount: string | null };
interface Gateway {
  open(p: { orderNo: string; amount: string; method: Method; returnUrl: string; info: string }): Promise<{ url: string }>;
  status(orderNo: string): Promise<AlifStatus | null>;            // null: Alif doesn't know the order
  cancel(p: { transactionId: string; amount: string }): Promise<void>; // throws AlifRefused (a clear no) or AlifUnreachable
  readCallback(body: unknown): { orderNo?: string; transactionId?: string } | null; // null: not signed by Alif
}
function readGateway(env): Gateway | null;
```
- `sign.ts`: `signingKey(terminalId, password)` = hex HMAC-SHA256 with key `terminalId`, message `password`; `sign(key, ...parts)`; `sameSignature(a, b)` in constant time
- Signed strings: open `key+order_id+amount+callback_url`; status `key+orderId`; cancel `key+transaction_id+amount`; payment callback and status answer
  `orderId+status+transactionId`; cancel callback `terminal_id+transaction_id+status`
- `readGateway`: both `ALIF_TERMINAL_ID` and `ALIF_TERMINAL_PASSWORD` set → the client with `ALIF_URL` (default `https://test-web.alif.tj`); neither, outside production → the stand-in;
  in production without them, or with any other URL than `https://web.alif.tj` → `null` and one warning
- **The `gate` names are the unsure part** (`wallet`/`alif_mobi`, `visa`/`vsa`): one map in `client.ts`, marked to confirm with Alif

- [ ] Write `test/alif.test.ts` against a small local HTTP server that records requests:
  - fixed signature examples, worked out with `openssl dgst -sha256 -hmac` and pasted in, not computed by our own code
  - "sends the amount it signed, with two decimals"; "sends gate in the header and the body"
  - "refuses a changed status, a missing signature and one of another length"; "refuses a status answer that isn't signed right"
  - "a 4xx is AlifRefused; a timeout and a 5xx are AlifUnreachable" (15 s timeout, shortened in the test)
  - "production has no stand-in and won't use the test address"
- [ ] Run: fails. Implement. The stand-in keeps payments in memory, serves `/stand-in/pay/{orderNo}` with **Paid** and **Declined** buttons, then sends
  a signed callback and returns the person to `returnUrl`
- [ ] Run: passes. Commit

### Task 3: Paying, from the tap to "paid"

**Interfaces (produces):**
- `src/payments.ts`: `openPayment(gateway, input)`, `checkPayment(gateway, paymentId): Promise<Payment>`, `settle(tx, payment, alif)`
- `GET /supplier/payment-options` → `{ ready, adsOn, methods }`
- `POST /supplier/payments` `{ kind: "booking", bookingId, method, from: "web" | "phone" }` or `{ kind: "pass", feature, method, from }` → 201 `{ payment, url }`
- `GET /supplier/payments`, `GET /supplier/payments/{paymentId}` → `Payment { id, kind, feature, bookingId, amount, method, status, refundAmount, createdAt, paidAt, refundedAt }`
- `GET /supplier/premium` → `[{ feature, price, state, endsAt, trialDays, limitReached }]`
- `POST /alif/callback`, public, always 200 `{ ok: true }` once read
- Errors: 503 `PAYMENTS_NOT_SET_UP`, 502 `ALIF_UNREACHABLE`, 409 `SWITCHED_OFF`, `ALREADY_PAID`, `TOO_LATE`, 422 `BAD_METHOD`

Rules the signatures don't show:
- A try joins the `groupId` of the newest `waiting` payment for the same booking or feature from the last 24 hours, unless that group already has a paid one;
  otherwise it starts a group. In `settle`, when another payment of the group is paid, this one is refunded.
- `settle` works from `waiting` and `failed` only, so repeated and late calls change nothing twice. An amount from Alif that differs from ours: `refund_due`, by hand, reason `amount`.
- `failed` payments accept a later `ok`. Checks: every minute for 30 minutes, every 15 minutes until 24 hours, then `failed`. Claim rows with
  `FOR UPDATE SKIP LOCKED` and move `nextCheckAt` before asking Alif.
- Return address: web `${SUPPLIER_APP_URL}/payments/{id}`; phone `${PUBLIC_URL}/paid`, a plain page in three languages: "You can go back to the app."

- [ ] Write `test/paying.test.ts` with a fake gateway:
  - "takes the price from the database"; "another supplier's booking or payment is 404"; "coming back doesn't make it paid"
  - "a signed callback is not believed when Alif's status says pending"; "an unsigned callback changes nothing"
  - "the same callback five times at once gives one pass"; "two tabs, both paid: one pass, one refund"; "a second pass bought after the first is paid adds 30 days"
  - "a payment without a callback is found by the timer"; "fails after 24 hours, and still counts if Alif says ok later"; "a different amount goes to the by-hand list"
- [ ] Run: fails. Implement with `upkeep.ts` (every 15 s, as in delivery-api). Run: passes
- [ ] Add payment-api to `packages/api-client/scripts/generate.mjs` and `createPaymentClient`; `pnpm api:types`. Commit

### Task 4: Ads wait for their payment

- `bookingState` gains `waiting` and `unpaid`; supplier `Booking` gains `payBy: string | null` and `paid: boolean`; `hasOpenBookings` counts `waiting`.
- supplier-api `POST /bookings`: calls `releaseUnpaid` after `lockSpot`; with `adsOn` and a price above 0 the booking is `waiting` with `payBy` = now + 30 minutes, else `booked` as today.
- Supplier cancel: allowed for `waiting` too. A `paid` payment gets a full refund in the same transaction (`lockPayments` first).
- Admin cancel: before the start a full refund; after it, by hand: `price × days left from tomorrow ÷ all days`, rounded to 0.01. `AdminBooking` gains
  `refundIfCancelled: number`, so the page can show it beforehand.
- payment-api's timer calls `releaseUnpaid` for spots with overdue bookings.

- [ ] Write `apps/supplier-api/test/paid-spots.test.ts` and add to `apps/admin-api/test/spots.test.ts`, `apps/api/test/`:
  - "books for free while ads are off"; "holds the places for 30 minutes, then gives them to the next supplier"
  - "buyers don't see a waiting or unpaid booking, and its views aren't counted"
  - "cancelling a paid booking before it starts refunds all of it"; "a free booking has nothing to refund"
  - "an admin cancelling on day 3 of 10 refunds 7 days by hand" (100.00 → 70.00)
- [ ] Run each app's new test: fails. Implement. Run the full suites of supplier-api, admin-api, api and payment-api: pass. `pnpm api:types`. Commit

### Task 5: Refunds and the admin side of payment-api

**Interfaces (produces):**
- `GET /admin/payments?status=&kind=&from=&to=&supplierId=&todo=refunds&page=`; `GET /admin/payments/{id}` with events; `GET /admin/payments/counts` → `{ refunds }`
- `POST /admin/payments/{id}/refund` `{ amount, reason }`; a full refund of a pass ends it now and moves later passes earlier by the time taken off
- `POST /admin/payments/{id}/refunded` `{ reference }` for the by-hand list
- `GET|PUT /admin/payment-settings` (`setUp` says whether there is a gateway; a switch can't go on without one: 409 `PAYMENTS_NOT_SET_UP`; premium needs a price above 0 for each feature
  that is on: 422 `PRICE_MISSING`)
- `POST /admin/passes` `{ supplierId, feature, days }`

Refund job: `refund_due` and not by hand → `refunding` **before** calling Alif. Refused → by hand. No answer → stays `refunding`, and only the status decides: `canceled` → `refunded`;
still `ok` after an hour → by hand. Entering a reference asks Alif first; `canceled` there → 409 `ALREADY_REFUNDED`, and the payment becomes `refunded`.

- [ ] Write `test/{refunds,admin}.test.ts`: each sentence above is one test, plus "two workers send one refund", "a transfer number can't be used twice",
  "every route refuses someone who isn't an admin", "switches off leave a started payment and refund running"
- [ ] Run: fails. Implement. Run: passes. `pnpm api:types`. Commit

### Task 6: The assistant behind the pass

- `limits.ts`: `reachedLimit(supplierId)` returns also `"pass_limit"`. State `open`: today's rules. `pass`: the day limit, then usage since the pass began against `passUsd`; the shared month isn't checked.
  `trial`: today's rules, with the shared month counting `onPass = false` only.
- `turn.ts` stores `onPass` with each usage row, from the state at the start of the answer. An answer that has begun is finished even if the pass ends.
- `GET /assistant` gains `premium: { state, endsAt, price } | null` (null when `open`). For apps that don't know passes, `reason` stays within today's values: `none` → `off`, `pass_limit` →
  `monthly_limit`. The same for `details` of 503 and the chat's `failure`.
- `POST …/messages` starts the trial when the state is `trial_ready`, after every other check passed.
- The assistant's admin settings show how many suppliers have a paid pass, beside the off switch.

- [ ] Write `apps/agent-api/test/premium.test.ts`:
  - "nothing changes while premium is off"; "the first message starts the trial; opening the chat doesn't"
  - "after the trial: 503, reason off, premium.state none; old chats still open"
  - "a pass works though the shared month is used up"; "a pass stops at its own limit"; "what pass holders use doesn't count for trials"
- [ ] Run: fails. Implement. Run the full agent-api and mcp-server suites: pass. `pnpm api:types`. Commit

### Task 7: Supplier website

- `payment-texts.ts`: methods, statuses, premium and payment errors (`payment.error.<CODE>`) in three languages, spread in supplier-app, admin-app and supplier-mobile dictionaries, with a test that all three
  languages have the same keys.
- `PAYMENT_API_URL` in `config.ts` and `.env.example`; `paymentApi()` in `lib/api.ts`, like `deliveryApi`. Pages open when payment-api is down: "Paying isn't possible right now."
- **Pay box** (`components/pay-box.tsx`): what, amount, ways to pay, **Pay**; the server action redirects to Alif's page. Only `https:` addresses, or the stand-in's outside production.
- `/spots`: the booking form's button says "Book and pay" when ads are on; a `waiting` booking shows the pay box and "Pay by 14:30, or the places are freed"; "Free during launch" only for unpaid-for bookings of today.
- `/payments` (menu **Payments**): the list, and passes with their end. `/payments/[paymentId]`: "Checking your payment", refreshed with `LiveRefresh` while `waiting`, then the result and a way back.
- Assistant panel: with `premium.state` `none`, old messages stay and **Get the assistant** (price, 30 days) replaces the message box; trial and pass show their end; a banner 3 days before the end unless the next pass is bought.

- [ ] Read `node_modules/next/dist/docs/` for redirects from server actions before writing them
- [ ] Implement; typecheck and `next build` of supplier-app: no errors. Commit

### Task 8: Admin website

- **Payments** in the menu with a count of refunds to do. Tabs **All** (filters; CSV through a route handler that pages the API as the signed-in admin; cells starting with `= + - @` are prefixed with `'`),
  **Refunds to do** (amount, reason, payer's phone, transfer number), **Settings** (switches, cards, price, trial days, limit per pass, with the design's note about price against limit).
- A payment's page with its events and **Refund**. The spots page shows `refundIfCancelled` beside **Cancel**. The supplier's page: **Give a free pass** (days).

- [ ] Implement; put the CSV function in `packages/shared` with a test for the prefix and for commas, quotes and line breaks. Typecheck and `next build` of admin-app: no errors. Commit

### Task 9: Supplier phone app

- Settings → **Payments and passes**: trial or pass, its end, past payments. The assistant screen shows the trial's or pass's end, and what `none` means.
- **No buying inside the phone app in this part.** Google Play's payments policy asks for its own billing for features used in an app and bars buttons and links to
  other ways to pay; Apple's guideline 3.1.1 asks for in-app purchase. The app says that a pass is needed, and names no price, link or website. This differs from
  the design, which has the pass in the phone app: the owner decides.
- **To settle before a store release:** Apple's 3.1.3(b) lets an app open what was bought on a website only if it can also be bought in the app; 3.1.3(c), for services
  sold to businesses, may fit us instead. Ask Apple's review. Until then `EXPO_PUBLIC_ASSISTANT_PASS=off` hides the assistant in that build for
  everyone while premium is on (`premium` not null), so a release never waits for the answer. The website keeps it.

- [ ] Tests for `api/client.ts` as for delivery; implement; `tsc -p tsconfig.typecheck.json`, the app's tests and `expo export --platform android`: pass. Commit

### Task 10: Notices, setup, docs, and the whole flow

- Pushes to the supplier's app through message-api, purpose `payment_notice`, a failure never failing the payment: pass ends in 3 days and today (`reminded` 1, 2; not when a next pass is bought), to all staff;
  "the ad's place was taken, your money is coming back", to the payer.
- `deploy/compose.prod.yaml`: `payment-api` (4010, `payment-api.${BASE_DOMAIN}`), `PAYMENT_API_URL` for the sites, `ALIF_*`, `MESSAGE_API_KEY_PAYMENT`. `README.md`, `.env.example`, `docs/{development,api-integration,business-model}.md`,
  `deploy/README.md` ("Payments": getting Alif's keys, the first real payment and refund, then the switches).

- [ ] `test/notices.test.ts`: each notice once, none after a renewal, a failing push changes nothing. Fails, implement, passes
- [ ] Browser run with the stand-in on spare ports and a schema of its own: book and pay an ad; decline; let it run out; pay late; cancel and refund; trial, end, pass; admin refund by hand; settings; three languages;
  390 px wide; pages with payment-api stopped
- [ ] All suites, type checks and the four site builds pass. Fix what the run finds, test first. Commit
- [ ] Final review of the whole branch by a fresh reviewer, with the Review Focus above

## Before going live (not part of the build)

Alif's test terminal: confirm the ways' names, the status answer's fields and refunds, then one small real payment and refund. The owner's price for the pass, and the accountant's answer about receipts.
