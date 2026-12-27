# SMS Backup Providers (Twilio, Telnyx) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `SMS_PROVIDER` can be `twilio` or `telnyx` as hand-switched backups to OsonSMS, with each SMS priced at its own provider's price and the balance shown in its currency.

**Architecture:** Two new `SmsProvider` implementations in `apps/message-api/src/providers/`, chosen in `config.ts` as OsonSMS is. The provider interface's `balance()` gains a currency. The delivery check only asks the active provider about its own rows. `MessageSettings` gains one price column per backup.

**Tech Stack:** Express 5 + zod 4 (`@stroybazaar/server` ApiRouter), Prisma 6 / Postgres 17, vitest + supertest, Next.js 16 (admin-app), plain `fetch` (no SDKs).

**Spec:** `docs/superpowers/specs/2026-12-27-sms-backup-providers-design.md`

## Global Constraints

- Credentials (`TWILIO_AUTH_TOKEN`, `TELNYX_API_KEY`, the SIDs) go only in the `Authorization` header; never in an error message, log line, API response or the repository.
- A missing required setting stops message-api at start with `SMS_PROVIDER=<value> needs <A>, <B>, <C>` (the existing `settings()` helper in `config.ts`), never printing a value.
- Each provider request has a 12-second limit (`AbortSignal.timeout(12_000)`), as OsonSMS.
- Twilio: only HTTP 429 / code 20429 is retriable; timeouts and lost connections become `ProviderError("TIMEOUT" | "NETWORK_ERROR", …, false)`.
- Telnyx: every send carries `Idempotency-Key: <message id>`; timeouts, lost connections, 429, 409, 500, 503 and non-JSON answers are retriable.
- New accounts stay Tajik-only; nothing in auth-api's or admin-api's behaviour changes.
- No `prisma migrate dev` (it drops the GIN index `Product_specs_gin`); hand-written migration, applied with `migrate deploy`.
- Line endings: keep each file's existing newline style (git `core.autocrlf=true`). Restore generated files that differ only in line endings.
- Run the full checks one package at a time: `pnpm -r --no-bail --workspace-concurrency=1 typecheck` and `pnpm -r --workspace-concurrency=1 test`.
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Commit by path. No push.

## Review Focus

1. A Twilio send that times out after Twilio took it: sent once, never twice, and auth-api told it may have gone out (Task 2's integration test).
2. A Telnyx send whose first attempt times out: the retry carries the same `Idempotency-Key` (Task 3's integration test); a retry answered 409 "still in progress" counts as maybe sent (Task 3).
3. After switching from OsonSMS to a backup, the delivery check never asks the backup about OsonSMS's ids (Task 4).
4. `TELNYX_FROM` set to a sender name without `TELNYX_MESSAGING_PROFILE_ID`: message-api refuses to start, naming the setting (Task 3).
5. A provider's balance or answer with a value that isn't a number (`"balance": "n/a"`, `num_segments` missing or `"0"`): BAD_RESPONSE for the balance, 1 part for the send (Tasks 2, 3).

---

### Task 1: Balance with its currency

**Files:**
- Modify: `apps/message-api/src/providers/types.ts` (`SmsProvider.balance`)
- Modify: `apps/message-api/src/providers/osonsms.ts` (`balance()`)
- Modify: `apps/message-api/src/schemas.ts` (`AdminOverview.balance`)
- Modify: `apps/message-api/src/routes/admin.ts` (overview handler)
- Modify: `packages/shared/src/i18n.ts` (`money`)
- Modify: `apps/admin-app/src/app/admin/messages/page.tsx` (balance card)
- Regenerate: `packages/api-client/src/generated/message.ts`
- Test: `apps/message-api/test/osonsms.test.ts`, `apps/message-api/test/admin.test.ts`, `packages/shared/src/i18n.test.ts`

**Interfaces:**
- Produces: `SmsProvider.balance?(): Promise<{ amount: number; currency: string }>` (ISO 4217 code). Overview `balance: { provider: string; amount: number; currency: string } | null`. Translator `money(amount: number, currency?: string)`, `currency` defaulting to `"TJS"`.

- [ ] **Step 1: Write the failing tests**

In `osonsms.test.ts`, "reads the balance and the delivery state…": `expect(await sms.balance!()).toEqual({ amount: 125.5, currency: "TJS" });`.

In `admin.test.ts`, "reports log only for console providers, and the balance…": the fake's `balance: async () => ({ amount: 42, currency: "USD" })`, and the overview's balance `toEqual({ provider: "fake", amount: 42, currency: "USD" })`.

In `i18n.test.ts`, a test "formats money in another currency when given one": with the `en` translator, `money(12.5, "USD")` contains `"$"` and `"12.50"`; `money(12.5)` contains `"TJS"`.

- [ ] **Step 2: Run them to see them fail**

Run: `cd apps/message-api && npx vitest run test/osonsms.test.ts test/admin.test.ts` and `cd packages/shared && npx vitest run src/i18n.test.ts`
Expected: FAIL, the balance is a number with no currency; `money` ignores its second argument.

- [ ] **Step 3: Implement**

- `types.ts`: the new `balance` signature, its comment saying the amount is in `currency`.
- `osonsms.ts`: `balance()` returns `{ amount, currency: "TJS" }`.
- `schemas.ts`: `balance: z.object({ provider: z.string(), amount: z.number(), currency: z.string().openapi({ example: "TJS", description: "ISO 4217: TJS for OsonSMS, the account's currency for Twilio and Telnyx." }) })`, still nullable.
- `admin.ts`: `balance = { provider: providers.sms.name, ...(await providers.sms.balance()) }`.
- `i18n.ts`: `money(amount, currency = "TJS")` uses the cached TJS formatter for TJS, else `new Intl.NumberFormat(tag, { style: "currency", currency, maximumFractionDigits: 2 })`.
- `page.tsx`: `money(overview.balance.amount, overview.balance.currency)`.
- `pnpm api:types`; restore generated files that only changed line endings.

- [ ] **Step 4: Run them to see them pass**

Run: the Step 2 commands, then `pnpm --filter @stroybazaar/admin-app typecheck`
Expected: PASS; typecheck clean.

- [ ] **Step 5: Commit**

```bash
git add apps/message-api/src/providers/types.ts apps/message-api/src/providers/osonsms.ts apps/message-api/src/schemas.ts apps/message-api/src/routes/admin.ts packages/shared/src/i18n.ts packages/shared/src/i18n.test.ts apps/admin-app/src/app/admin/messages/page.tsx apps/message-api/test/osonsms.test.ts apps/message-api/test/admin.test.ts packages/api-client/src/generated/message.ts
git commit -m "message-api: the SMS balance comes with its currency"
```

### Task 2: Twilio provider

**Files:**
- Create: `apps/message-api/src/providers/twilio.ts`
- Modify: `apps/message-api/src/config.ts` (`smsProvider`)
- Test: `apps/message-api/test/twilio.test.ts`

**Interfaces:**
- Consumes: `SmsProvider` with Task 1's `balance`; `ProviderError(code, message, retriable)`.
- Produces: `createTwilioSms(settings: { accountSid: string; authToken: string; from: string; baseUrl?: string }, fetchImpl?: typeof fetch): SmsProvider`, `name: "twilio"`. `SMS_PROVIDER=twilio` reads `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM`.

- [ ] **Step 1: Write the failing tests** in `test/twilio.test.ts`, with a recording fake fetch like `osonsms.test.ts`'s `replies()` that also records `method` and `body`. `S = { accountSid: "AC123", authToken: "tw-secret", from: "StroyBazaar" }`.

- "serves any E.164 number": `serves("+992925550101")` and `serves("+79161234567")` true; `serves("992925550101")` false; `name` is `"twilio"`.
- "sends To, From and Body form-encoded with Basic auth": answer `201 { sid: "SM0123", status: "queued", num_segments: "2" }` gives `{ providerMessageId: "SM0123", parts: 2 }`. The request is `POST https://api.twilio.com/2010-04-01/Accounts/AC123/Messages.json`, `content-type` `application/x-www-form-urlencoded`, body params `{ To: "+992925550101", From: "StroyBazaar", Body: <text> }`, `authorization` `"Basic " + base64("AC123:tw-secret")`, `signal` an `AbortSignal`.
- "counts 1 part when num_segments is missing or 0": `{ sid: "SM1", num_segments: "0" }` and `{ sid: "SM2" }` both give `parts: 1`.
- `it.each` "HTTP %i with code %s is retriable: %s": `[429, 20429, true]`, `[400, 21211, false]`, `[400, 21408, false]`, `[401, 20003, false]`, `[500, 20500, false]`, each answering `{ code, message: "x", more_info: "…", status }` and rejecting with `{ code: String(code), retriable }`.
- "never retries a timeout or a lost connection, and calls them TIMEOUT and NETWORK_ERROR": a fetch throwing `new DOMException("timed out", "TimeoutError")` rejects `{ code: "TIMEOUT", retriable: false }`; one throwing `new TypeError("fetch failed")` rejects `{ code: "NETWORK_ERROR", retriable: false }`; both are `ProviderError`s.
- "calls an answer that isn't JSON BAD_RESPONSE, not retriable, without the token": `502 "<html>"` rejects `{ code: "BAD_RESPONSE", retriable: false }`, message without `"tw-secret"`.
- "maps delivery states": `GET …/Accounts/AC123/Messages/SM0123.json`; `delivered` → `"delivered"`; `undelivered`, `failed`, `canceled` → `"undelivered"`; `queued`, `accepted`, `sending`, `sent` → `"sent"`.
- "reads the balance in the account's currency": `GET …/Accounts/AC123/Balance.json` answering `{ balance: "12.345", currency: "USD" }` gives `{ amount: 12.345, currency: "USD" }`; `{ balance: "n/a", currency: "USD" }` rejects `{ code: "BAD_RESPONSE" }`.
- "is chosen by SMS_PROVIDER=twilio, and refuses to start without its settings": `readProviders({ SMS_PROVIDER: "twilio", TWILIO_ACCOUNT_SID: "AC1", TWILIO_AUTH_TOKEN: "t", TWILIO_FROM: "+15550001111" }).sms.name` is `"twilio"`; `{ SMS_PROVIDER: "twilio", TWILIO_AUTH_TOKEN: "secret-tw" }` throws `"SMS_PROVIDER=twilio needs TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM"`, and the error text does not contain `"secret-tw"`.
- "a timed-out Twilio send is tried once and may have gone out" (uses `createApp`, `bearer`/`KEY`, `resetDatabase` from `./helpers`, in a `beforeEach`): an app whose `sms` is `createTwilioSms(S, fetch that throws TimeoutError)`; `POST /v1/messages` with `sms()` answers 502 `{ code: "NOT_SENT", details: { maybeSent: true } }`, and the fetch was called once.

- [ ] **Step 2: Run them to see them fail**

Run: `cd apps/message-api && npx vitest run test/twilio.test.ts`
Expected: FAIL, `../src/providers/twilio` does not exist.

- [ ] **Step 3: Implement `createTwilioSms` in `src/providers/twilio.ts` and the `twilio` branch in `config.ts`**

Follow `osonsms.ts`'s shape: one `call(method, path, form?)` helper with Basic auth, `Accept: application/json`, `AbortSignal.timeout(12_000)`. It catches fetch's own throws (`TimeoutError`/`AbortError` → `TIMEOUT`, anything else → `NETWORK_ERROR`, both not retriable). It parses JSON (failure → `BAD_RESPONSE`, not retriable). A non-2xx answer → `ProviderError(String(body.code ?? "HTTP_<status>"), body.message || "Twilio answered HTTP <status>.", status === 429 || code === 20429)`. Top comment: the docs URL, the Account SID + Auth Token choice, and why only 429 is retried (no idempotency key for Messages).

- [ ] **Step 4: Run them to see them pass**

Run: `cd apps/message-api && npx vitest run test/twilio.test.ts test/osonsms.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/message-api/src/providers/twilio.ts apps/message-api/src/config.ts apps/message-api/test/twilio.test.ts
git commit -m "message-api: Twilio as an SMS provider"
```

### Task 3: Telnyx provider

**Files:**
- Create: `apps/message-api/src/providers/telnyx.ts`
- Modify: `apps/message-api/src/config.ts` (`smsProvider`)
- Modify: `apps/message-api/src/send.ts` (`MAYBE_SENT`)
- Test: `apps/message-api/test/telnyx.test.ts`

**Interfaces:**
- Consumes: as Task 2.
- Produces: `createTelnyxSms(settings: { apiKey: string; from: string; messagingProfileId?: string; baseUrl?: string }, fetchImpl?: typeof fetch): SmsProvider`, `name: "telnyx"`. `SMS_PROVIDER=telnyx` reads `TELNYX_API_KEY`, `TELNYX_FROM`, optional `TELNYX_MESSAGING_PROFILE_ID`. Error code `IN_PROGRESS` (Telnyx 409 / 10036) is in `MAYBE_SENT`.

- [ ] **Step 1: Write the failing tests** in `test/telnyx.test.ts`. `S = { apiKey: "KEY-secret", from: "StroyBazaar", messagingProfileId: "prof-1" }`.

- "serves any E.164 number": as Task 2, `name` `"telnyx"`.
- "sends JSON with the Bearer key and the message id as Idempotency-Key": answer `200 { data: { id: "msg-uuid", parts: 2, to: [{ status: "queued" }] } }` gives `{ providerMessageId: "msg-uuid", parts: 2 }`. The request is `POST https://api.telnyx.com/v2/messages`, `authorization` `"Bearer KEY-secret"`, `idempotency-key` `"m1"`, JSON body `{ from: "StroyBazaar", to: "+992925550101", text: <text>, messaging_profile_id: "prof-1" }`.
- "leaves messaging_profile_id out when there is none": with `{ apiKey, from: "+15550001111" }` the body has no `messaging_profile_id`.
- "counts 1 part when parts is missing": `{ data: { id: "x" } }` gives `parts: 1`.
- `it.each` "HTTP %i with code %s is retriable: %s": `[401, "10009", false]`, `[402, "20100", false]`, `[422, "40309", false]`, `[400, "10002", false]`, `[429, "10011", true]`, `[500, "10000", true]`, `[503, "10016", true]`, each answering `{ errors: [{ code, title: "t", detail: "d" }] }` and rejecting with `{ code, retriable, message: "d" }`.
- "calls a 409 still-in-progress answer IN_PROGRESS, retriable": `409 { errors: [{ code: "10036", title: "Resource is being processed" }] }` rejects `{ code: "IN_PROGRESS", retriable: true, message: "Resource is being processed" }`.
- "lets a timeout through for a retry, and calls an answer that isn't JSON BAD_RESPONSE, retriable, without the key": a fetch throwing `TimeoutError` rejects with that same error (not a `ProviderError`); `502 "<html>"` rejects `{ code: "BAD_RESPONSE", retriable: true }` without `"KEY-secret"`.
- "maps delivery states": `GET https://api.telnyx.com/v2/messages/msg-uuid`, reading `data.to[0].status`; `delivered`, `read` → `"delivered"`; `delivery_failed`, `sending_failed`, `expired`, `failed`, `gw_timeout`, `dlr_timeout` → `"undelivered"`; `queued`, `sending`, `sent`, `delivery_unconfirmed` → `"sent"`.
- "reads the balance": `GET https://api.telnyx.com/v2/balance` answering `{ data: { balance: "300.00", currency: "USD" } }` gives `{ amount: 300, currency: "USD" }`.
- "is chosen by SMS_PROVIDER=telnyx and checks its settings": all settings → `name` `"telnyx"`; `TELNYX_FROM: "+15550001111"` without a profile id is accepted; `{ SMS_PROVIDER: "telnyx", TELNYX_API_KEY: "secret-tx" }` throws `"SMS_PROVIDER=telnyx needs TELNYX_API_KEY, TELNYX_FROM"` without `"secret-tx"`; `TELNYX_FROM: "StroyBazaar"` without `TELNYX_MESSAGING_PROFILE_ID` throws `"TELNYX_FROM is a sender name: it needs TELNYX_MESSAGING_PROFILE_ID"`.
- "a retried send after a timeout carries the same Idempotency-Key" (with `createApp` and `resetDatabase`): the fetch throws `TimeoutError` on the first call and answers `200 { data: { id: "msg-1", parts: 1 } }` on the second; `POST /v1/messages` answers 201; both calls' `idempotency-key` equal the logged message's id.
- "a retry Telnyx still works on may have gone out": the fetch throws `TimeoutError`, then answers 409 `10036`; `POST /v1/messages` answers 502 with `details.maybeSent: true`.

- [ ] **Step 2: Run them to see them fail**

Run: `cd apps/message-api && npx vitest run test/telnyx.test.ts`
Expected: FAIL, `../src/providers/telnyx` does not exist.

- [ ] **Step 3: Implement `createTelnyxSms` in `src/providers/telnyx.ts`, the `telnyx` branch in `config.ts`, and `"IN_PROGRESS"` in `MAYBE_SENT` in `send.ts`**

Use the same `call` shape as Task 2, with Bearer auth and JSON bodies, but **without** catching fetch's own throws: `send.ts` retries them, and the Idempotency-Key makes that safe. A non-2xx answer → the first `errors[]` entry: `code` (`409`/`10036` → `"IN_PROGRESS"`; none → `"HTTP_<status>"`), `detail || title || "Telnyx answered HTTP <status>."`, retriable for 409, 429, 500 and 503. The `config.ts` sender-name check: `TELNYX_FROM` not starting with `+` and no profile id. Top comment: the docs URL, the idempotency key and its 24-hour replay, and the account steps from the spec. Update the `MAYBE_SENT` comment: a retry Telnyx is still working on may also go out.

- [ ] **Step 4: Run them to see them pass**

Run: `cd apps/message-api && npx vitest run test/telnyx.test.ts test/messages.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/message-api/src/providers/telnyx.ts apps/message-api/src/config.ts apps/message-api/src/send.ts apps/message-api/test/telnyx.test.ts
git commit -m "message-api: Telnyx as an SMS provider, retried safely with an idempotency key"
```

### Task 4: Delivery check asks only the provider that sent the SMS

**Files:**
- Modify: `apps/message-api/src/delivery-check.ts` (`checkSms`)
- Test: `apps/message-api/test/delivery-check.test.ts`

- [ ] **Step 1: Write the failing test** "after a switch, asks the SMS provider only about its own messages": rows `"ours"` (provider `"fake"`, id `"1"`) and `"oson"` (`row("oson", "sms", "2", ago(10), { provider: "osonsms" })`); after `checkDeliveries`, `asked` equals `["1"]`, and `"oson"` is still `"sent"` with `deliveryCheckedAt` null.

- [ ] **Step 2: Run it to see it fail**

Run: `cd apps/message-api && npx vitest run test/delivery-check.test.ts`
Expected: FAIL, `asked` is `["1", "2"]`.

- [ ] **Step 3: Implement**: add `provider: providers.sms.name` to `checkSms`'s `where`, and say why in the file's top comment (a switch must not send OsonSMS's ids to Twilio).

- [ ] **Step 4: Run it to see it pass**

Run: `cd apps/message-api && npx vitest run test/delivery-check.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/message-api/src/delivery-check.ts apps/message-api/test/delivery-check.test.ts
git commit -m "message-api: the delivery check asks each SMS's own provider"
```

### Task 5: A price per SMS provider

**Files:**
- Modify: `packages/db/prisma/schema.prisma` (`MessageSettings`)
- Create: `packages/db/prisma/migrations/20261227120000_sms_backup_prices/migration.sql`
- Modify: `apps/message-api/src/settings.ts`, `apps/message-api/src/send.ts`, `apps/message-api/src/schemas.ts`, `apps/message-api/src/routes/admin.ts` (`settingsPayload`)
- Modify: `apps/admin-app/src/app/admin/messages/page.tsx`, `apps/admin-app/src/lib/actions.ts` (`saveMessagePrices`), `apps/admin-app/src/lib/dictionaries.ts`
- Regenerate: `packages/api-client/src/generated/message.ts`
- Test: `apps/message-api/test/admin.test.ts`

**Interfaces:**
- Produces: columns `twilioSmsPartPrice`, `telnyxSmsPartPrice` (`Decimal @default(0) @db.Decimal(12, 4)`). `MessageSettingsValues` and the `MessageSettings` / `MessageSettingsRequest` schemas gain `twilioSmsPartPrice: number`, `telnyxSmsPartPrice: number` (required in the request, `Price` bounds). `smsPartPriceFor(provider: string, prices: MessageSettingsValues): number` in `settings.ts`: `"twilio"` → `twilioSmsPartPrice`, `"telnyx"` → `telnyxSmsPartPrice`, else `smsPartPrice`.

- [ ] **Step 1: Write the failing tests** in `admin.test.ts`:

- "saves prices…": defaults are `{ smsPartPrice: 0.05, twilioSmsPartPrice: 0, telnyxSmsPartPrice: 0, emailPrice: 0, updatedAt: null, updatedBy: null }`; the PUT sends all four prices.
- New "prices each SMS at the price of the provider that sent it": PUT `{ smsPartPrice: 0.05, twilioSmsPartPrice: 0.3, telnyxSmsPartPrice: 0.2, emailPrice: 0 }`; an SMS sent through apps whose `sms` is `{ ...fakeSms, name: "twilio" }`, `{ ...fakeSms, name: "telnyx" }` and `fakeSms` is logged with cost 0.3, 0.2 and 0.05, and provider `twilio`, `telnyx` and `fake`.
- A PUT without `twilioSmsPartPrice` is refused with 422.

- [ ] **Step 2: Run them to see them fail**

Run: `cd apps/message-api && npx vitest run test/admin.test.ts`
Expected: FAIL, the settings have no backup prices and every SMS costs 0.05.

- [ ] **Step 3: Implement**

- The schema columns with `///` comments, and the migration:
  ```sql
  -- Backup SMS providers' prices per SMS part (TJS); 0 until an admin sets them.
  ALTER TABLE "MessageSettings" ADD COLUMN "twilioSmsPartPrice" DECIMAL(12,4) NOT NULL DEFAULT 0,
  ADD COLUMN "telnyxSmsPartPrice" DECIMAL(12,4) NOT NULL DEFAULT 0;
  ```
  Then `pnpm --filter @stroybazaar/db db:generate` and, for the local dev database, `pnpm --filter @stroybazaar/db db:deploy`. The test database gets it from `test/global-setup.ts`.
- `settings.ts`: the two values, defaults 0, `saveMessageSettings` takes all four prices, and `smsPartPriceFor`. `smsPartPrice`'s comment says it is OsonSMS's (and the console's).
- `send.ts`: SMS cost is `result.parts * smsPartPriceFor(sms.name, prices)`.
- `schemas.ts` and `admin.ts`'s `settingsPayload`: the two prices.
- admin-app: the prices card shows four fields in this order: OsonSMS, Twilio, Telnyx, email. `saveMessagePrices` sends all four. Dictionaries in en/ru/tj:
  - `messages.smsPartPrice` becomes "SMS via OsonSMS, per part (TJS)" / "SMS через OsonSMS, за часть (TJS)" / "SMS тавассути OsonSMS, барои як қисм (TJS)";
  - new `messages.twilioSmsPartPrice` and `messages.telnyxSmsPartPrice` are the same texts with Twilio and Telnyx;
  - `messages.pricesIntro` adds "Each SMS costs the price of the provider that sent it." / "Каждое SMS стоит по цене провайдера, который его отправил." / "Ҳар SMS бо нархи провайдере, ки онро фиристод, ҳисоб мешавад."
- `pnpm api:types`; restore generated files that only changed line endings.

- [ ] **Step 4: Run them to see them pass**

Run: `cd apps/message-api && npx vitest run test/admin.test.ts test/messages.test.ts`, then `pnpm --filter @stroybazaar/admin-app typecheck`
Expected: PASS; typecheck clean.

- [ ] **Step 5: Commit**

```bash
git add packages/db/prisma/schema.prisma packages/db/prisma/migrations/20261227120000_sms_backup_prices apps/message-api/src/settings.ts apps/message-api/src/send.ts apps/message-api/src/schemas.ts apps/message-api/src/routes/admin.ts apps/message-api/test/admin.test.ts apps/admin-app/src/app/admin/messages/page.tsx apps/admin-app/src/lib/actions.ts apps/admin-app/src/lib/dictionaries.ts packages/api-client/src/generated/message.ts
git commit -m "message-api: a price per SMS provider"
```

### Task 6: Compose, docs and comments

**Files:**
- Modify: `deploy/compose.prod.yaml` (message-api `environment`)
- Modify: `deploy/README.md` ("Messages: SMS, email and push")
- Modify: `docs/development.md` (environment table)
- Modify: comments in `packages/shared/src/phones.ts`, `apps/admin-api/src/schemas.ts:120`, `apps/auth-api/src/schemas.ts:115`, `apps/auth-api/src/message-api.ts:1`, `apps/message-api/src/providers/types.ts` (`providerMessageId`: add Twilio sid and Telnyx id), `packages/db/prisma/schema.prisma` (`Message.provider`: add twilio and telnyx)

- [ ] **Step 1: Compose.** After `OSONSMS_SENDER`, add `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM`, `TELNYX_API_KEY`, `TELNYX_FROM`, `TELNYX_MESSAGING_PROFILE_ID`, each as `${NAME:-}`.

- [ ] **Step 2: deploy/README.md.** Add "**Backup SMS (Twilio or Telnyx).**" after the OsonSMS paragraph:
  - the settings, which can sit in `deploy/.env` ahead of time;
  - each provider's account steps from the spec (Twilio: paid account, Tajikistan in Geo Permissions, sender name; Telnyx: Level 2, sender name on the messaging profile, Tajikistan allowed on the profile);
  - switching: set `SMS_PROVIDER=twilio` (or `telnyx`), run `docker compose -f compose.prod.yaml up -d`, and switch back the same way;
  - setting the backup's price on the Messages page;
  - the balance shows in the account's currency.

  `docs/development.md`: extend the `SMS_PROVIDER` row with `twilio` and `telnyx` and their variables.

- [ ] **Step 3: Comments.** Where comments say OsonSMS is the only SMS provider, say instead: Twilio and Telnyx are backups for the same Tajik numbers, so the Tajik-only rule stays. `phones.ts` drops "Lift this when a second SMS provider is added" and says: lift it when numbers outside Tajikistan are wanted.

- [ ] **Step 4: Verify the whole branch**

Run: `docker compose -f deploy/compose.prod.yaml config --quiet` if Docker or podman-compose is available (otherwise skip it and say so). Then `pnpm -r --no-bail --workspace-concurrency=1 typecheck` and `pnpm -r --workspace-concurrency=1 test`.
Expected: all packages typecheck. Every test passes: message-api's count grows by the new tests, and the other packages' counts are unchanged.

- [ ] **Step 5: Commit**

```bash
git add deploy/compose.prod.yaml deploy/README.md docs/development.md packages/shared/src/phones.ts apps/admin-api/src/schemas.ts apps/auth-api/src/schemas.ts apps/auth-api/src/message-api.ts apps/message-api/src/providers/types.ts packages/db/prisma/schema.prisma docs/superpowers/specs/2026-12-27-sms-backup-providers-design.md docs/superpowers/plans/2026-12-27-sms-backup-providers.md
git commit -m "Backup SMS providers: compose settings, how to switch, and comments"
```
