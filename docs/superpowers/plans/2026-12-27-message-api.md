# Message API Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `message-api`, one service that sends SMS (OsonSMS), email (SMTP) and push (Expo), with device records, a message log with costs, and an admin page. auth-api sends every code through it, and new accounts take only Tajik numbers.

**Architecture:**
- **The service.** A new Express service, `apps/message-api` on port 4005, built like the other APIs: the shared `ApiRouter`, Prisma on the shared Postgres, and OpenAPI docs.
- **Providers.** Each channel has one provider behind a small interface, chosen by environment variables. `console` is the default.
- **Callers.** Services call `POST /v1/messages` with an `X-Service-Key`. The apps record devices with their normal sign-in token, and admins read the log with theirs. A loop in the service fills in delivery results.

**Tech Stack:** TypeScript, Express 5, zod 4 with `@asteasolutions/zod-to-openapi` through `@stroybazaar/server`, Prisma 6 on Postgres 17, vitest with supertest, nodemailer, Next.js 16 (admin-app), Expo SDK 51 (`expo-notifications`, `expo-device`, `expo-crypto`).

**Spec:** `docs/superpowers/specs/2026-12-27-message-api-design.md`

## Global Constraints

- **Branch.** Work on a new branch `message-api`, cut from `main`.
- **Commits.** Commit files by path; never commit `.env`. Every commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Migrations.**
  - Never run `prisma migrate dev`: it drops the raw-SQL GIN index `Product_specs_gin`. Hand-write `migration.sql`.
  - Apply migrations with `pnpm --filter @stroybazaar/db exec prisma migrate deploy`.
  - Tests apply them to the `test` schema themselves.
- **Tests.**
  - All API tests share one `test` schema and truncate every table between tests.
  - Run one package with `pnpm --filter <pkg> test`. Run everything with `pnpm -r --workspace-concurrency=1 test`.
  - Typecheck with `pnpm -r --no-bail typecheck`.
- **Prisma client generation.** `pnpm db:generate` may end in EPERM on Windows while dev servers hold the engine DLL. `index.js` and `index.d.ts` are still regenerated, so carry on if typecheck passes.
- **Generated API types.**
  - After changing any API's routes, run `pnpm api:types`.
  - Before committing a generated file, check `git diff --ignore-cr-at-eol --stat packages/api-client/src/generated`.
  - Commit only files with real changes, never ones whose only change is line endings.
- **Credentials.** Provider credentials live only in environment variables. They never appear in logs, the repository, API responses or errors. Tokens are never logged, not even partly.
- **Code texts** stay as today:
  - SMS: `StroyBazaar code: {code}`;
  - emails: the subject `StroyBazaar code: {code}` and the existing body texts.
- **Confidential messages** (every code):
  - the log stores the text with every run of 4 or more digits replaced by `••••`;
  - OsonSMS gets `is_confidential=true`;
  - the console provider prints the full text, in every environment.
- **OsonSMS** (protocol 2.0.2):
  - base `https://api.osonsms.com`, header `Authorization: Bearer <OSONSMS_TOKEN>`;
  - `phone_number` is the E.164 number without its `+`;
  - `txn_id` for a send is message-api's message id;
  - status and balance queries each use a fresh `txn_id`.
- **Tajik numbers only:** `^\+992\d{9}$`. The message, exactly: `Only Tajik phone numbers (+992) can be used for now`.
- **Failed code send:** HTTP 503, code `CODE_NOT_SENT`. The message, exactly: `We couldn't send the code. Try again in a minute.`
- **Ports and URLs.**
  - message-api runs on port 4005, with `PUBLIC_URL` defaulting to `http://localhost:4005`.
  - In production: `message-api.${BASE_DOMAIN}`, reached internally at `http://message-api:4005/v1`.
- **Phones** in message-api requests are E.164 (`^\+[1-9]\d{7,14}$`). Email addresses are stored lowercase.
- **Push** skips devices whose stored `tokenVersion` is older than the user's current `tokenVersion`.
- **Sending is synchronous.** `POST /v1/messages` answers after the provider answers.
  - Each provider attempt has a 12 s limit, and a retriable failure is retried once with the same message id.
  - auth-api's call to message-api has a 30 s limit.

## Review Focus

1. **message-api is down or doesn't answer while someone asks for a code.** auth-api withdraws the issued code and answers 503 `CODE_NOT_SENT` within its time limit. A second request right after is not throttled (Task 8 test).
2. **OsonSMS answers something that isn't its JSON**, such as an HTML proxy error page with HTTP 502. It counts as a retriable failure, it is retried once, and it is recorded as failed with an error. Nothing crashes (Task 3 test).
3. **A push to a user with two devices, one of them dead** (Expo ticket `DeviceNotRegistered`). The live device gets the push, the dead device record is deleted, and the answer is 201 with both results (Task 4 test).
4. **A second account registers the same device id.** The device moves to the second account. The first account's pushes no longer reach it, and its `DELETE` answers 404 (Task 4 test).
5. **One failing status or receipt request during a delivery check.** The rest of the batch is still checked, and the loop keeps running (Task 5 test).

---

### Task 1: Tajik numbers only for new accounts

**Files:**
- Create: `packages/shared/src/phones.ts`, `packages/shared/src/phones.test.ts`
- Modify: `packages/shared/src/index.ts` (export `./phones`)
- Modify: `apps/auth-api/src/schemas.ts:136` (`SignUpRequest`)
- Modify: `apps/admin-api/src/schemas.ts:114-122` (`AddStaffRequest`)
- Test: `apps/auth-api/test/signup.test.ts`, `apps/admin-api/test/admin.test.ts`

**Interfaces:**
- Produces: `export const TAJIK_ONLY_MESSAGE = "Only Tajik phone numbers (+992) can be used for now"`; `export function isTajikPhone(phone: string): boolean` (`^\+992\d{9}$`).

- [ ] **Step 1: Write the failing tests**

```ts
// packages/shared/src/phones.test.ts
it("accepts +992 and nine digits only", () => {
  expect(isTajikPhone("+992925550101")).toBe(true);
  expect(isTajikPhone("+79161234567")).toBe(false);
  expect(isTajikPhone("+99292555010")).toBe(false); // 8 digits
  expect(isTajikPhone("+9929255501011")).toBe(false); // 10 digits
  expect(isTajikPhone("992925550101")).toBe(false);
});

// apps/auth-api/test/signup.test.ts
it("refuses to sign up a number outside Tajikistan, and sends nothing", async () => {
  const res = await http().post("/v1/auth/signup/request").send({ phone: "+79161234567" }).expect(422);
  expect(JSON.stringify(res.body)).toContain("Only Tajik phone numbers (+992) can be used for now");
  expect(sent).toEqual([]);
});

// apps/admin-api/test/admin.test.ts (inside the staff describe; reuse its supplier and adminToken)
it("refuses to add staff with a number outside Tajikistan", async () => {
  const res = await http().post(`/v1/suppliers/${supplier.id}/staff`).set(bearer(adminToken)).send({ phone: "+79161234567" }).expect(422);
  expect(JSON.stringify(res.body)).toContain("Only Tajik phone numbers (+992) can be used for now");
  expect(await prisma.user.count({ where: { phone: "+79161234567" } })).toBe(0);
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @stroybazaar/shared test phones; pnpm --filter @stroybazaar/auth-api test signup; pnpm --filter @stroybazaar/admin-api test admin`
Expected: shared FAIL (module missing); auth-api and admin-api FAIL (200/201 instead of 422).

- [ ] **Step 3: Implement**

Add `isTajikPhone` and `TAJIK_ONLY_MESSAGE` in `packages/shared/src/phones.ts`. In both schemas, keep the existing E.164 regex and add `.refine(isTajikPhone, TAJIK_ONLY_MESSAGE)` on the phone: auth-api `SignUpRequest` only (sign-in schemas keep any E.164), and admin-api `AddStaffRequest.phone`.

- [ ] **Step 4: Run the three suites**

Run: the same command.
Expected: PASS, and every existing test still passes. Existing tests use only `+992` numbers.

- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/phones.ts packages/shared/src/phones.test.ts packages/shared/src/index.ts apps/auth-api/src/schemas.ts apps/admin-api/src/schemas.ts apps/auth-api/test/signup.test.ts apps/admin-api/test/admin.test.ts
git commit -m "New accounts take only Tajik numbers: OsonSMS reaches no others"
```

---

### Task 2: message-api service, data, and sending through console providers

**Files:**
- **Create, the service** (`apps/message-api/`):
  - `package.json`, `tsconfig.json`, `tsup.config.ts`, `vitest.config.ts`: copy auth-api's, then set the name `@stroybazaar/message-api`, port 4005, no Mongo; add the dependency `nodemailer` and the dev dependency `@types/nodemailer` now;
  - `src/index.ts`, `src/app.ts`, `src/export-openapi.ts`, `src/schemas.ts`, `src/config.ts`, `src/service-key.ts`, `src/mask.ts`, `src/settings.ts`, `src/send.ts`, `src/routes/messages.ts`;
  - `src/providers/types.ts`, `src/providers/console.ts`.
- **Create, tests:** `apps/message-api/test/database-url.ts`, `global-setup.ts` (copy auth-api's), `helpers.ts`, `messages.test.ts`, `mask.test.ts`.
- **Create, shared and data:** `packages/shared/src/messages.ts`; `packages/db/prisma/migrations/20261227100000_message_api/migration.sql`.
- **Modify:** `packages/shared/src/index.ts` (export `./messages`); `packages/db/prisma/schema.prisma` (the models below, and `devices Device[]` on `User`).

**Interfaces:**
- **Produces, from `@stroybazaar/shared`:**
  - `MESSAGE_PURPOSES = ["signup_code", "password_setup_code", "login_code", "password_reset_code", "email_login_code", "email_link_code", "test"] as const`;
  - `type MessagePurpose`.
- **Produces, Prisma** (columns as listed; all ids `cuid()`):
  - `enum MessageChannel { sms email push }`;
  - `enum MessageStatus { sent failed delivered undelivered }`;
  - `enum DeviceApp { buyer supplier }`;
  - `enum DevicePlatform { ios android }`;
  - `model Device`: `id`; `deviceId String @unique`; `userId` (User, onDelete Cascade); `app DeviceApp`; `platform DevicePlatform`; `pushToken String`; `appVersion String?`; `tokenVersion Int`; `lastSeenAt DateTime`; `createdAt`; `@@index([userId])`;
  - `model Message`: `id`; `createdAt`; `channel`; `provider String`; `purpose String`; `caller String`; `userId String?` (no foreign key, so deleting a user keeps the cost history); `recipient String` (phone, lowercase email, or Device.deviceId); `text String`; `subject String?`; `title String?`; `confidential Boolean`; `status MessageStatus`; `providerMessageId String?`; `parts Int @default(1)`; `cost Decimal @db.Decimal(12,4)`; `errorCode String?`; `errorMessage String?`; `deliveryCheckedAt DateTime?`; indexes `[createdAt]`, `[channel, createdAt]`, `[status, channel, createdAt]`;
  - `model MessageSettings`: `id Int @id @default(1)`; `smsPartPrice Decimal @db.Decimal(12,4) @default(0.05)`; `emailPrice Decimal @db.Decimal(12,4) @default(0)`; `updatedAt @updatedAt`; `updatedById String?`. This follows the `PromotionSettings` pattern.
- **Produces, `src/providers/types.ts`:**
  ```ts
  export type SendResult = { providerMessageId: string | null; parts: number };
  export class ProviderError extends Error { constructor(readonly code: string, message: string, readonly retriable: boolean) }
  export type DeliveryState = "sent" | "delivered" | "undelivered";
  export interface SmsProvider { name: string; serves(phone: string): boolean; send(m: { id: string; phone: string; text: string; confidential: boolean }): Promise<SendResult>; status?(providerMessageId: string): Promise<DeliveryState>; balance?(): Promise<number> }
  export interface EmailProvider { name: string; send(m: { id: string; to: string; subject: string; text: string }): Promise<SendResult> }
  export interface PushProvider { name: string; send(m: { id: string; pushToken: string; title: string; text: string; data?: Record<string, unknown> }): Promise<SendResult>; receipts?(ids: string[]): Promise<Record<string, { ok: true } | { ok: false; error: string }>> }
  export interface Providers { sms: SmsProvider; email: EmailProvider; push: PushProvider }
  ```
- **Produces, from `src/providers/console.ts`:**
  - `consoleSms`, `consoleEmail`, `consolePush`, all named `"console"`;
  - each logs the full text, e.g. `[sms] to +992925550101: StroyBazaar code: 123456`;
  - SMS `serves` returns true for every number;
  - the result is `{ providerMessageId: null, parts: 1 }`.
- **Produces, from `src/config.ts`:**
  - `readProviders(env = process.env, fetchImpl: typeof fetch = fetch): Providers`. This task handles only `console` (and unset). Tasks 3 and 4 add `osonsms`, `smtp` and `expo`. An unknown value throws `Unknown SMS_PROVIDER "x"`.
  - `readServiceKeys(env = process.env): Map<string, string>` maps each key to its caller name, parsed from `MESSAGE_API_KEYS="auth-api=<key>,other=<key>"`.
- **Produces, from `src/service-key.ts`:** `callerFor(req: Request, keys: Map<string, string>): string`. It throws `ApiError(401, "UNAUTHORIZED", "Missing or invalid service key.")`. It compares with `timingSafeEqual` over sha256 digests.
- **Produces, from `src/mask.ts`:** `maskCodes(text: string): string`.
- **Produces, from `src/settings.ts`:** `loadMessageSettings(): Promise<{ smsPartPrice: number; emailPrice: number; updatedAt: Date | null; updatedById: string | null }>`, and `saveMessageSettings(values: { smsPartPrice: number; emailPrice: number }, adminId: string)`.
- **Produces, from `src/send.ts`:**
  ```ts
  export type SendInput =
    | { channel: "sms"; to: { phone: string }; purpose: MessagePurpose; text: string; confidential?: boolean; userId?: string }
    | { channel: "email"; to: { email: string }; purpose: MessagePurpose; subject: string; text: string; confidential?: boolean; userId?: string }
    | { channel: "push"; to: { userId: string; app?: "buyer" | "supplier" }; purpose: MessagePurpose; title: string; text: string; data?: Record<string, unknown> };
  export type MessageSummary = { id: string; channel: "sms" | "email" | "push"; provider: string; status: "sent" | "failed"; parts: number; recipient: string };
  export async function sendMessage(input: SendInput, caller: string, providers: Providers): Promise<MessageSummary[]>
  ```
  It throws `ApiError` with these codes:
  - 422 `COUNTRY_NOT_SERVED` (SMS to a number the provider doesn't serve; no row is written);
  - 422 `NO_DEVICES` (push; Task 4);
  - 502 `NOT_SENT` with `details.retriable`, when every row failed (rows are still written).
- **Produces, from `src/app.ts`:** `createApp(options?: { providers?: Providers; serviceKeys?: Map<string, string>; publicUrl?: string })`, `buildApi(options)` and `buildDocument(api, publicUrl)`.

- [ ] **Step 1: Write the migration and schema, then apply and generate**

Write the three enums and three models above in `schema.prisma`, and add `devices Device[]` to `User`. Hand-write the matching `CREATE TYPE`, `CREATE TABLE`, `CREATE INDEX` and foreign-key SQL in `20261227100000_message_api/migration.sql`.
Run: `pnpm --filter @stroybazaar/db exec prisma migrate deploy && pnpm db:generate`
Expected: "All migrations have been successfully applied"; the client is generated (see Global Constraints on EPERM).

- [ ] **Step 2: Write the failing tests**

`test/helpers.ts`:
- `fakeSms` records every send in `smsSent`. It serves only `+992` numbers and has a settable `nextError: ProviderError | Error | null`, used once then cleared.
- `fakeEmail` and `fakePush` work the same way.
- The app is built with `createApp({ providers: { sms: fakeSms, email: fakeEmail, push: fakePush }, serviceKeys: new Map([["k-auth", "auth-api"]]) })`.
- `http()`, and `resetDatabase()` copied from auth-api's helpers. `KEY = { "X-Service-Key": "k-auth" }`.

```ts
// test/mask.test.ts
it("hides every run of four or more digits", () => {
  expect(maskCodes("StroyBazaar code: 123456")).toBe("StroyBazaar code: ••••");
  expect(maskCodes("Order 12 of 3")).toBe("Order 12 of 3");
});

// test/messages.test.ts
it("refuses a request without a valid service key", async () => {
  await http().post("/v1/messages").send(sms()).expect(401);
  await http().post("/v1/messages").set({ "X-Service-Key": "wrong" }).send(sms()).expect(401);
  expect(smsSent).toEqual([]);
});

it("sends an SMS, logs it with the code hidden, and prices it per part", async () => {
  const res = await http().post("/v1/messages").set(KEY)
    .send({ channel: "sms", to: { phone: "+992925550101" }, purpose: "signup_code", text: "StroyBazaar code: 123456", confidential: true })
    .expect(201);
  expect(res.body.messages).toEqual([expect.objectContaining({ channel: "sms", status: "sent", provider: "fake", parts: 1, recipient: "+992925550101" })]);
  expect(smsSent[0]).toMatchObject({ id: res.body.messages[0].id, phone: "+992925550101", text: "StroyBazaar code: 123456", confidential: true });
  const row = await prisma.message.findUniqueOrThrow({ where: { id: res.body.messages[0].id } });
  expect(row).toMatchObject({ text: "StroyBazaar code: ••••", caller: "auth-api", purpose: "signup_code", status: "sent" });
  expect(Number(row.cost)).toBe(0.05);
});

it("sends an email to the lowercased address and prices it at the email price", async () => { /* to: { email: "A@Example.COM" } → fakeEmail got "a@example.com"; row.recipient "a@example.com"; Number(row.cost) === 0 */ });

it("refuses an SMS to a number the provider doesn't serve, and writes nothing", async () => {
  const res = await http().post("/v1/messages").set(KEY).send(sms({ to: { phone: "+79161234567" } })).expect(422);
  expect(res.body.code).toBe("COUNTRY_NOT_SERVED");
  expect(await prisma.message.count()).toBe(0);
});

it("refuses a phone that isn't E.164", async () => {
  await http().post("/v1/messages").set(KEY).send(sms({ to: { phone: "+992 92 555 0101" } })).expect(422);
});

it("retries a retriable failure once with the same id", async () => {
  fakeSms.nextError = new ProviderError("113", "Unable to connect to smsc host.", true);
  const res = await http().post("/v1/messages").set(KEY).send(sms()).expect(201);
  expect(smsSent.map((s) => s.id)).toEqual([res.body.messages[0].id, res.body.messages[0].id]);
});

it("doesn't retry a fatal failure; records it and answers NOT_SENT", async () => {
  fakeSms.nextError = new ProviderError("119", "Balance overdraft limit has reached.", false);
  const res = await http().post("/v1/messages").set(KEY).send(sms()).expect(502);
  expect(res.body).toMatchObject({ code: "NOT_SENT", details: { retriable: false } });
  expect(smsSent).toHaveLength(1);
  expect(await prisma.message.findFirstOrThrow()).toMatchObject({ status: "failed", errorCode: "119", cost: expect.anything() });
});

it("counts a thrown network error as retriable", async () => { /* fakeSms.nextError = new TypeError("fetch failed") → 201, two attempts */ });

it("serves docs and health", async () => {
  await http().get("/health").expect(200, { status: "ok", service: "message-api" });
  const doc = (await http().get("/openapi.json").expect(200)).body;
  expect(Object.keys(doc.paths)).toContain("/messages");
});
```

Here `sms(overrides?)` builds a valid SMS body to `+992925550101`. A failed row's cost is 0.

- [ ] **Step 3: Run them to see them fail**

Run: `pnpm install && pnpm --filter @stroybazaar/message-api test`
Expected: FAIL (modules missing).

- [ ] **Step 4: Implement everything named in Interfaces**

- `POST /v1/messages`:
  - `access: "public"`, with a `headers` schema documenting `x-service-key`;
  - the handler calls `callerFor`, then `sendMessage`, and answers `201 { messages: MessageSummary[] }`;
  - the request body is a zod discriminated union on `channel`, matching `SendInput`; `purpose` is `z.enum(MESSAGE_PURPOSES)`.
- `sendMessage` writes one row per provider send:
  - the row starts as `failed` with cost 0, then is updated to `sent` with the provider's id, its parts and the cost;
  - `confidential` rows store `maskCodes(text)`;
  - cost: SMS is parts × `smsPartPrice`, email is `emailPrice`, push is 0;
  - retry once when the error is `ProviderError` with `retriable`, or is not a `ProviderError` at all; give each attempt `AbortSignal.timeout(12_000)` through the provider's own fetch.
- `app.ts`:
  - mirror auth-api: `helmet`, `cors()`, `express.json({ limit: "20kb" })`, `/health`, `openApiDocs`, `app.use("/v1", authenticate, api.router)`, `notFoundHandler`, `errorHandler`;
  - defaults: `readProviders()` and `readServiceKeys()`;
  - in production with no service keys, log a warning at startup: `MESSAGE_API_KEYS is empty: no service can send`.
- `index.ts`: listen on `PORT ?? 4005`.

- [ ] **Step 5: Run the suite**

Run: `pnpm --filter @stroybazaar/message-api test && pnpm --filter @stroybazaar/message-api typecheck`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/message-api packages/shared/src/messages.ts packages/shared/src/index.ts packages/db/prisma/schema.prisma packages/db/prisma/migrations/20261227100000_message_api pnpm-lock.yaml
git commit -m "message-api: one service that sends and logs every message (console providers first)"
```

---

### Task 3: OsonSMS provider

**Files:**
- Create: `apps/message-api/src/providers/osonsms.ts`, `apps/message-api/test/osonsms.test.ts`
- Modify: `apps/message-api/src/config.ts` (`SMS_PROVIDER=osonsms`)

**Interfaces:**
- **Consumes:** `SmsProvider`, `ProviderError` and `DeliveryState` (Task 2).
- **Produces:** `createOsonSms(settings: { login: string; token: string; sender: string; baseUrl?: string }, fetchImpl: typeof fetch = fetch): SmsProvider`.
  - `name` is `"osonsms"`.
  - `serves(phone)` is true when the phone starts with `+992`.
- **Produces, config:** `SMS_PROVIDER=osonsms` needs `OSONSMS_LOGIN`, `OSONSMS_TOKEN` and `OSONSMS_SENDER`. If any is missing, `readProviders` throws `SMS_PROVIDER=osonsms needs OSONSMS_LOGIN, OSONSMS_TOKEN, OSONSMS_SENDER`. The message never includes a value.

- [ ] **Step 1: Write the failing tests**

They use a fake `fetchImpl` that records the request (URL and headers) and replies with a canned status and body, shaped as in the protocol's tables:

```ts
it("sends with the token header, the number without +, and confidential text", async () => {
  const { fetch, calls } = reply(201, { status: "ok", txn_id: "m1", msg_id: 9001, smsc_msg_parts: 2, timestamp: "2026-12-27 10:00:00" });
  const result = await createOsonSms(S, fetch).send({ id: "m1", phone: "+992925550101", text: "StroyBazaar code: 123456", confidential: true });
  expect(result).toEqual({ providerMessageId: "9001", parts: 2 });
  const url = new URL(calls[0].url);
  expect(url.origin + url.pathname).toBe("https://api.osonsms.com/sendsms_v1.php");
  expect(Object.fromEntries(url.searchParams)).toEqual({ login: "acme", from: "StroyBazaar", phone_number: "992925550101", msg: "StroyBazaar code: 123456", txn_id: "m1", is_confidential: "true" });
  expect(calls[0].headers.get("authorization")).toBe("Bearer tok-123");
});

it("leaves is_confidential out for ordinary texts", async () => { /* confidential: false → no is_confidential param */ });

it("treats a duplicate txn_id (108) as already sent", async () => {
  const { fetch } = reply(409, { error: { code: 108, msg: "Duplicate txn_id. It should be unique.", timestamp: "…" } });
  expect(await createOsonSms(S, fetch).send(msg)).toEqual({ providerMessageId: null, parts: 1 });
});

it.each([
  [402, 119, false], [422, 107, false], [401, 114, false], [401, 105, false], [422, 106, false],
  [500, 109, true], [501, 112, true], [599, 113, true],
])("HTTP %i with error %i is retriable: %s", async (status, code, retriable) => {
  const { fetch } = reply(status, { error: { code, msg: "x", timestamp: "…" } });
  await expect(createOsonSms(S, fetch).send(msg)).rejects.toMatchObject({ code: String(code), retriable });
});

it("follows error_type when OsonSMS gives one", async () => { /* 422, { error: { code: 107, error_type: "retriable", msg } } → retriable true */ });

it("counts an answer that isn't OsonSMS JSON as retriable", async () => {
  const { fetch } = replyText(502, "<html>Bad Gateway</html>");
  await expect(createOsonSms(S, fetch).send(msg)).rejects.toMatchObject({ code: "BAD_RESPONSE", retriable: true });
});

it("reads the balance and the delivery state, each with a fresh txn_id", async () => {
  // check_balance.php → { balance: 125.5 } → 125.5. query_sms.php with msg_id "9001" → { status: "DELIVERED" } → "delivered".
  // { message_state: "UNDELIVERABLE" } → "undelivered"; { status: "ACCEPTED" } → "sent".
  // Both requests carry login, a txn_id different from every earlier one, and the Bearer header.
});

it("refuses to start with a missing setting, without printing any value", () => {
  expect(() => readProviders({ SMS_PROVIDER: "osonsms", OSONSMS_LOGIN: "acme", OSONSMS_TOKEN: "secret-tok" })).toThrow("SMS_PROVIDER=osonsms needs OSONSMS_LOGIN, OSONSMS_TOKEN, OSONSMS_SENDER");
  try { readProviders({ SMS_PROVIDER: "osonsms", OSONSMS_TOKEN: "secret-tok" }); } catch (e) { expect(String(e)).not.toContain("secret-tok"); }
});
```

Here `S = { login: "acme", token: "tok-123", sender: "StroyBazaar" }`.

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @stroybazaar/message-api test osonsms`
Expected: FAIL (module missing).

- [ ] **Step 3: Implement `createOsonSms` and the config branch**

- Every request is a GET with the Bearer header and `AbortSignal.timeout(12_000)`. Fresh query `txn_id`s are `crypto.randomUUID()`.
- Delivery states map as follows: DELIVERED → `delivered`; UNDELIVERABLE, EXPIRED, REJECTED and DELETED → `undelivered`; ENROUTE, ACCEPTED and UNKNOWN → `sent`.
- Error classification:
  - `error_type` decides when present;
  - otherwise codes 109, 112 and 113, any HTTP status ≥ 500, and bodies that aren't JSON are retriable;
  - everything else is fatal.
- Error messages carry OsonSMS's `msg` and never the token.

- [ ] **Step 4: Run the suite**

Run: `pnpm --filter @stroybazaar/message-api test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/message-api/src/providers/osonsms.ts apps/message-api/src/config.ts apps/message-api/test/osonsms.test.ts
git commit -m "message-api: OsonSMS sends SMS to Tajik numbers (confidential codes, safe retries)"
```

---

### Task 4: SMTP and Expo providers, devices, and push

**Files:**
- Create: `apps/message-api/src/providers/smtp.ts`, `apps/message-api/src/providers/expo.ts`, `apps/message-api/src/devices.ts`, `apps/message-api/src/routes/devices.ts`
- Create: `apps/message-api/test/smtp.test.ts`, `apps/message-api/test/expo.test.ts`, `apps/message-api/test/devices.test.ts`
- Modify: `apps/message-api/src/config.ts`, `apps/message-api/src/send.ts` (push), `apps/message-api/src/app.ts`, `apps/message-api/src/schemas.ts`

**Interfaces:**
- **Consumes:** the Task 2 types and `sendMessage`.
- **Produces, providers:**
  - `createSmtp(settings: { host: string; port: number; secure: boolean; user?: string; password?: string; from: string }, transport?: nodemailer.Transporter): EmailProvider`, named `"smtp"`; `providerMessageId` is nodemailer's `messageId`.
  - `createExpoPush(settings: { accessToken?: string }, fetchImpl: typeof fetch = fetch): PushProvider`, named `"expo"`.
    - `send` POSTs one message to `https://exp.host/--/api/v2/push/send`. A ticket `ok` returns `{ providerMessageId: ticket.id, parts: 1 }`.
    - A ticket `error` throws `ProviderError(details.error ?? "EXPO_ERROR", message, false)`.
    - HTTP ≥ 500 or a network error is retriable.
    - `receipts(ids)` POSTs `{ ids }` to `/--/api/v2/push/getReceipts`, in batches of up to 1000.
- **Produces, config:**
  - `EMAIL_PROVIDER=smtp` needs `SMTP_HOST`, `SMTP_PORT` and `EMAIL_FROM`. `SMTP_SECURE` (`"true"`), `SMTP_USER` and `SMTP_PASSWORD` are optional.
  - `PUSH_PROVIDER=expo` takes `EXPO_ACCESS_TOKEN`, optional.
  - The missing-settings message has the same form as Task 3's.
- **Produces, from `src/devices.ts`:** `currentDevices(userId: string, app?: "buyer" | "supplier"): Promise<Device[]>`. It returns the user's devices whose `tokenVersion` is at least the user's `tokenVersion`, oldest `createdAt` first.
- **Produces, routes** (`access: "authenticated"`):
  - `POST /v1/devices`, body `{ deviceId: string (16–100 chars), app: "buyer" | "supplier", platform: "ios" | "android", pushToken: string matching /^Expo(nent)?PushToken\[.+\]$/, appVersion?: string }`.
    - It upserts by `deviceId`, setting `userId` and `tokenVersion` from `req.user` and `lastSeenAt` to now.
    - It answers `200 { deviceId }`.
  - `DELETE /v1/devices/{deviceId}` answers 204 when the device is the caller's, or 404 `NOT_FOUND`, including when it belongs to someone else.
- **Produces, push in `sendMessage`:**
  - one row per current device, with `recipient` set to `device.deviceId`;
  - none → 422 `NO_DEVICES`;
  - a `DeviceNotRegistered` failure deletes that `Device`;
  - 201 when at least one row is `sent`, otherwise 502 `NOT_SENT`.

- [ ] **Step 1: Write the failing tests**

```ts
// test/smtp.test.ts: nodemailer's jsonTransport stands in for a server
it("sends from EMAIL_FROM to the address with the subject and text", async () => {
  const transport = nodemailer.createTransport({ jsonTransport: true });
  const result = await createSmtp({ host: "x", port: 465, secure: true, from: "StroyBazaar <no-reply@example.tj>" }, transport)
    .send({ id: "m1", to: "a@example.com", subject: "StroyBazaar code: 123456", text: "Your StroyBazaar code is 123456." });
  expect(result.parts).toBe(1);
  expect(result.providerMessageId).toBeTruthy();
});

// test/expo.test.ts: fake fetch
it("sends one push and returns its ticket id", async () => { /* reply 200 { data: [{ status: "ok", id: "t-1" }] } → { providerMessageId: "t-1", parts: 1 }; request body has to, title, body, data; Authorization: Bearer <accessToken> only when set */ });
it("turns a DeviceNotRegistered ticket into a fatal error with that code", async () => { /* { data: [{ status: "error", message: "…", details: { error: "DeviceNotRegistered" } }] } → rejects { code: "DeviceNotRegistered", retriable: false } */ });
it("reads receipts", async () => { /* { data: { "t-1": { status: "ok" }, "t-2": { status: "error", details: { error: "DeviceNotRegistered" } } } } → { "t-1": { ok: true }, "t-2": { ok: false, error: "DeviceNotRegistered" } } */ });

// test/devices.test.ts: users created with prisma, tokens via signAccessToken(user.id, user.tokenVersion)
it("records a device for the signed-in account and moves it when someone else signs in on it", async () => {
  await http().post("/v1/devices").set(bearer(aliceToken)).send(device("dev-0001-abcdefgh")).expect(200);
  await http().post("/v1/devices").set(bearer(bobToken)).send(device("dev-0001-abcdefgh")).expect(200);
  expect(await prisma.device.findUniqueOrThrow({ where: { deviceId: "dev-0001-abcdefgh" } })).toMatchObject({ userId: bob.id });
  await http().delete("/v1/devices/dev-0001-abcdefgh").set(bearer(aliceToken)).expect(404);
  await http().delete("/v1/devices/dev-0001-abcdefgh").set(bearer(bobToken)).expect(204);
});

it("needs a sign-in and a real Expo push address", async () => {
  await http().post("/v1/devices").send(device("dev-0002-abcdefgh")).expect(401);
  await http().post("/v1/devices").set(bearer(aliceToken)).send({ ...device("dev-0002-abcdefgh"), pushToken: "nope" }).expect(422);
});

it("pushes to every current device of the user", async () => {
  // alice has a buyer and a supplier device → POST /v1/messages push { to: { userId: alice.id } } → 201, two summaries, pushSent has both tokens.
  // With to: { userId, app: "supplier" } → one summary.
});

it("skips devices recorded before the account's sessions were ended", async () => {
  // record with tokenVersion 0, then prisma.user.update tokenVersion 1 → push → 422 NO_DEVICES
});

it("delivers to the live device and drops the dead one", async () => {
  // two devices; fakePush fails the first send with new ProviderError("DeviceNotRegistered", "gone", false)
  // → 201; summaries [failed, sent]; prisma.device.count({ where: { userId: alice.id } }) === 1
});
```

Here `device(id)` builds a valid body with `pushToken: "ExponentPushToken[abc]"`. `fakePush` needs a way to fail only its next send (Task 2's helper).

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @stroybazaar/message-api test`
Expected: the new tests FAIL.

- [ ] **Step 3: Implement the providers, config branches, routes, `currentDevices` and push sending**

- [ ] **Step 4: Run the suite**

Run: `pnpm --filter @stroybazaar/message-api test && pnpm --filter @stroybazaar/message-api typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/message-api
git commit -m "message-api: email by SMTP, push by Expo, and the devices the apps record"
```

---

### Task 5: Delivery check

**Files:**
- Create: `apps/message-api/src/delivery-check.ts`, `apps/message-api/test/delivery-check.test.ts`
- Modify: `apps/message-api/src/index.ts` (start the loop)

**Interfaces:**
- **Consumes:** `Providers`, with `status` on SMS providers and `receipts` on push providers.
- **Produces:** `checkDeliveries(providers: Providers, now = new Date()): Promise<{ checked: number; failed: number }>`.
  - **SMS:** rows with `channel: sms`, `status: sent`, a non-null `providerMessageId`, created within the last 24 h, and either never checked or checked more than 2 minutes ago, up to 200 rows.
    - Ask `providers.sms.status`, set the new status when it is `delivered` or `undelivered`, and always set `deliveryCheckedAt`.
    - Skipped when the provider has no `status`.
  - **Push:** rows with `channel: push`, `status: sent`, created between 24 h and 15 minutes ago.
    - Fetch receipts. `ok` → `delivered`; an error → `undelivered`, plus a `DeviceNotRegistered` error deletes the device whose `deviceId` is the row's `recipient`.
  - A throwing request counts in `failed` and doesn't stop the others.
- **Produces:** `startDeliveryLoop(providers: Providers, everyMs = 5 * 60_000): () => void`. It runs `checkDeliveries` on an interval, skips a tick while the previous run is still going, logs errors, and returns a stop function. `index.ts` calls it; `createApp` doesn't, so tests never start it.

- [ ] **Step 1: Write the failing tests**

```ts
it("marks SMS delivered or undelivered from OsonSMS states, and leaves pending ones sent", async () => {
  // rows: a (providerMessageId "1"), b ("2"), c ("3"); a fake SMS provider whose status gives delivered / undelivered / sent
  const result = await checkDeliveries(providers, NOW);
  expect(await statuses()).toEqual({ a: "delivered", b: "undelivered", c: "sent" });
  expect(result).toEqual({ checked: 3, failed: 0 });
});

it("leaves SMS older than a day and ones checked in the last two minutes alone", async () => { /* status not called for those ids */ });

it("reads push receipts after 15 minutes and drops dead devices", async () => {
  // push rows at NOW-20min (ticket t-1 ok, t-2 DeviceNotRegistered with recipient "dev-dead…") and NOW-5min (t-3)
  // → t-1 delivered, t-2 undelivered, device deleted, t-3 untouched (receipts called with ["t-1","t-2"] only)
});

it("keeps checking when one request fails", async () => {
  // status throws for "2" only → a delivered, c checked; result.failed === 1
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @stroybazaar/message-api test delivery-check`
Expected: FAIL (module missing).

- [ ] **Step 3: Implement `checkDeliveries` and `startDeliveryLoop`, and call the loop from `index.ts`**

- [ ] **Step 4: Run the suite**

Run: `pnpm --filter @stroybazaar/message-api test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/message-api/src/delivery-check.ts apps/message-api/src/index.ts apps/message-api/test/delivery-check.test.ts
git commit -m "message-api: fill in delivery from OsonSMS states and Expo receipts"
```

---

### Task 6: Admin routes in message-api

**Files:**
- Create: `apps/message-api/src/routes/admin.ts`, `apps/message-api/test/admin.test.ts`
- Modify: `apps/message-api/src/app.ts`, `apps/message-api/src/schemas.ts`

**Interfaces:**
- **Consumes:** `sendMessage`, `loadMessageSettings`, `saveMessageSettings` and `Providers`.
- **Produces, routes** (`access: ["admin"]`, tag `Admin`):
  - `GET /v1/admin/overview` answers:
    - `channels: { channel: "sms" | "email" | "push"; provider: string; logOnly: boolean; month: { count: number; failed: number; cost: number } }[]`. The month is the calendar month in Tajik time (UTC+5).
    - `balance: { provider: string; amount: number } | null`. It is null when the SMS provider has no `balance`, or the balance request fails.
  - `GET /v1/admin/messages` takes the query `page` (default 1), `pageSize` (default 50, max 200), `channel?`, `status?`, `purpose?`, `from?` and `to?` (YYYY-MM-DD, Tajik days, inclusive), and `q?` (part of a phone or email).
    - It answers `{ items, total, page, pageSize }`, newest first.
    - An item has `id`, `createdAt`, `channel`, `provider`, `purpose`, `caller`, `userId`, `recipient`, `text`, `subject`, `title`, `status`, `parts`, `cost` (number), `errorCode` and `errorMessage`.
  - `GET /v1/admin/settings` answers `{ smsPartPrice, emailPrice, updatedAt, updatedBy: { id, name, phone } | null }`. `PUT /v1/admin/settings` takes `{ smsPartPrice: number ≥ 0, emailPrice: number ≥ 0 }` and returns the same shape.
  - `POST /v1/admin/test` takes:
    - `{ channel: "sms", phone, text } | { channel: "email", email, text } | { channel: "push", userId, text }`;
    - it sends with purpose `test` and caller `admin:<adminId>`, the email subject `StroyBazaar test` and the push title `StroyBazaar`;
    - it answers `201 { messages: MessageSummary[] }`, or passes on `sendMessage`'s errors.

- [ ] **Step 1: Write the failing tests**

```ts
it("is for admins only", async () => {
  await http().get("/v1/admin/overview").expect(401);
  await http().get("/v1/admin/overview").set(bearer(buyerToken)).expect(403);
});

it("totals this month's messages, failures and cost per channel, and says which provider each uses", async () => {
  // rows this month: 2 sms sent (cost 0.05 each), 1 sms failed, 1 email sent; one sms row from last month
  const res = await http().get("/v1/admin/overview").set(bearer(adminToken)).expect(200);
  expect(res.body.channels).toEqual([
    { channel: "sms", provider: "fake", logOnly: false, month: { count: 3, failed: 1, cost: 0.1 } },
    { channel: "email", provider: "fake", logOnly: false, month: { count: 1, failed: 0, cost: 0 } },
    { channel: "push", provider: "fake", logOnly: false, month: { count: 0, failed: 0, cost: 0 } },
  ]);
});

it("reports log only for console providers, and the balance when the SMS provider has one", async () => {
  // an app built with consoleSms → sms.logOnly true, balance null; fakeSms with balance() → 42 → balance { provider: "fake", amount: 42 }
});

it("lists messages newest first, filtered and searched", async () => { /* channel=sms&status=failed; q=5550101; from/to as Tajik days; total and paging */ });

it("saves prices, and later sends cost the new price", async () => {
  await http().put("/v1/admin/settings").set(bearer(adminToken)).send({ smsPartPrice: 0.07, emailPrice: 0.01 }).expect(200);
  // send an SMS through POST /v1/messages → Number(row.cost) === 0.07; GET settings → updatedBy.id === admin.id
});

it("sends a test SMS as the admin", async () => {
  const res = await http().post("/v1/admin/test").set(bearer(adminToken)).send({ channel: "sms", phone: "+992925550101", text: "Hello" }).expect(201);
  expect(await prisma.message.findUniqueOrThrow({ where: { id: res.body.messages[0].id } })).toMatchObject({ purpose: "test", caller: `admin:${admin.id}` });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @stroybazaar/message-api test admin`
Expected: FAIL (404s).

- [ ] **Step 3: Implement the routes**

`logOnly` is `provider.name === "console"`. Turn day bounds into instants with the Tajik offset: a day `D` runs from `D` 00:00 at UTC+5 to `D+1` 00:00 at UTC+5. `addDays` from `@stroybazaar/shared` helps.

- [ ] **Step 4: Run the suite**

Run: `pnpm --filter @stroybazaar/message-api test && pnpm --filter @stroybazaar/message-api typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/message-api/src/routes/admin.ts apps/message-api/src/app.ts apps/message-api/src/schemas.ts apps/message-api/test/admin.test.ts
git commit -m "message-api: admin overview, log, prices and test send"
```

---

### Task 7: Admin site Messages page

**Files:**
- **Modify, API client:**
  - `packages/api-client/scripts/generate.mjs`: add the target `{ name: "message", pkg: "@stroybazaar/message-api" }`;
  - `packages/api-client/src/index.ts`: `MessageApi` and `createMessageClient`.
- **Create, generated:** `packages/api-client/src/generated/message.ts` (by `pnpm api:types`).
- **Modify, admin-app:**
  - `apps/admin-app/src/lib/config.ts` (`MESSAGE_API_URL`) and `lib/api.ts` (`messages()`);
  - `lib/actions.ts` (`saveMessagePrices` and `sendTestMessage`);
  - `lib/dictionaries.ts` (the keys below, in en, ru and tj);
  - `components/shell.tsx` (the nav item);
  - `app/admin/settings/page.tsx` (the SMS warning's source).
- **Create, admin-app:** `apps/admin-app/src/app/admin/messages/page.tsx`.
- **Modify, admin-api:**
  - `apps/admin-api/src/routes/settings.ts` and `apps/admin-api/src/schemas.ts`: remove `smsDelivery`;
  - `apps/admin-api/test/admin.test.ts:304`: drop it from the expectation;
  - regenerated `packages/api-client/src/generated/admin.ts`.

**Interfaces:**
- **Consumes:** Task 6's routes.
- **Produces, API client:**
  - `export type MessageApi = MessageComponents["schemas"]`;
  - `export function createMessageClient(baseUrl: string, token?: string)`.
- **Produces, admin-app:**
  - `export async function messages()` returns a `createMessageClient(MESSAGE_API_URL, await getToken())`;
  - `MESSAGE_API_URL = process.env.MESSAGE_API_URL ?? "http://localhost:4005/v1"`.
- **Produces, dictionary keys:**
  - `nav.messages`;
  - `messages.title`, `messages.intro`, `messages.logOnly`, `messages.balance`, `messages.balanceUnknown`, `messages.month`, `messages.failed`, `messages.cost`;
  - `messages.prices`, `messages.smsPartPrice`, `messages.emailPrice`;
  - `messages.test`, `messages.testSend`, `messages.to`, `messages.text`;
  - `messages.filters`, `messages.empty`;
  - `messageStatus.sent`, `messageStatus.failed`, `messageStatus.delivered`, `messageStatus.undelivered`;
  - `channel.sms`, `channel.email`, `channel.push`.

- [ ] **Step 1: Write the failing test (admin-api)**

At `apps/admin-api/test/admin.test.ts:304`, drop `smsDelivery: "log"` from the `toMatchObject` and add `expect(res.body).not.toHaveProperty("smsDelivery");`.

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @stroybazaar/admin-api test admin`
Expected: FAIL (it still answers `smsDelivery`).

- [ ] **Step 3: Remove `smsDelivery` from admin-api, add the generate target, regenerate, and add the client**

Run: `pnpm --filter @stroybazaar/admin-api test admin && pnpm api:types`
Expected: PASS. `src/generated/message.ts` is written; `admin.ts` loses `smsDelivery`.

- [ ] **Step 4: Build the page and the warning**

- **Messages page.** `/admin/messages` (`requireRole(["admin"], "/admin/messages")`) reads `GET /admin/overview`, `/admin/settings` and `/admin/messages` (searchParams passed through as the query). In order:
  1. One card per channel: the provider name and this month's count, failures and cost. Use `Alert tone="warning"` with `messages.logOnly` when `logOnly`.
  2. The OsonSMS balance, or `messages.balanceUnknown`.
  3. The prices form, through `saveMessagePrices`.
  4. The test-send form: channel select, recipient, text, through `sendTestMessage`. It shows the result or the error message.
  5. The filter form (GET), then the log table with paging like `/admin/users`. Codes already arrive masked.
- **Navigation.** Add `{ href: "/admin/messages", label: "nav.messages", icon: <Send className={ICON} /> }` after Settings' neighbours, before `/admin/settings`.
- **Settings page.** Show its warning when `(await messages()).GET("/admin/overview")` gives `channels` with `sms.logOnly`. If message-api can't be reached, show the warning too: codes may not be going out.
- **Dictionaries.** Write all three languages, in the tone of the existing `settings.smsLog` text.

- [ ] **Step 5: Typecheck and look at it**

Run: `pnpm --filter @stroybazaar/admin-app typecheck && pnpm --filter @stroybazaar/admin-api test`
Expected: PASS. Then, with the dev servers running (message-api on 4005):
- a logged-out GET of `http://localhost:3001/admin/messages` answers 307 to `/login`;
- signed in as an admin, the page shows three channel cards marked log only.

- [ ] **Step 6: Commit**

```bash
git add packages/api-client/scripts/generate.mjs packages/api-client/src/index.ts packages/api-client/src/generated/message.ts packages/api-client/src/generated/admin.ts apps/admin-app/src apps/admin-api/src/routes/settings.ts apps/admin-api/src/schemas.ts apps/admin-api/test/admin.test.ts
git commit -m "admin-app: Messages page (log, costs, providers, balance, prices, test send)"
```

---

### Task 8: auth-api sends every code through message-api

**Files:**
- Create: `apps/auth-api/src/message-api.ts`, `apps/auth-api/test/message-api.test.ts`
- Modify: `apps/auth-api/src/sms.ts`, `apps/auth-api/src/email.ts` (interfaces take a third `meta` argument)
- Modify: `apps/auth-api/src/otp.ts` (`withdrawCode`, `deliverCode`)
- Modify: `apps/auth-api/src/app.ts` (`defaultOptions`), `apps/auth-api/src/routes/{signup,auth,password,email}.ts` (six send sites)
- Modify: `apps/auth-api/test/helpers.ts` (capture senders record `meta` too), `apps/auth-api/package.json` (no new dependency: uses global fetch)

**Interfaces:**
- **Consumes:** `MessagePurpose` (Task 2); message-api's `POST /v1/messages` contract (Task 2).
- **Produces, sender interfaces:**
  - `export interface CodeMeta { purpose: MessagePurpose; userId?: string }`;
  - `SmsSender.send(phone: string, message: string, meta: CodeMeta): Promise<void>`;
  - `EmailSender.send(to: string, subject: string, text: string, meta: CodeMeta): Promise<void>`.
- **Produces, client:**
  - `createMessageApiSenders(settings: { url: string; key: string; timeoutMs?: number }, fetchImpl: typeof fetch = fetch): { sms: SmsSender; email: EmailSender }`;
  - it POSTs `{ channel, to, purpose, text[, subject], confidential: true[, userId] }` with `X-Service-Key` and a `timeoutMs` default of 30_000;
  - a non-2xx answer or a network error throws `MessageNotSent` (an `Error` carrying `code`).
- **Produces, from `otp.ts`:**
  - `withdrawCode(which: CodeFor, code: string): Promise<void>` deletes the unconsumed OtpCode row with that target, channel, purpose and code hash;
  - `deliverCode(which: CodeFor, code: string, send: () => Promise<void>): Promise<void>` calls `send`; on any error it withdraws the code, logs `[auth] code not sent purpose=… error=…` (never the code), and throws `new ApiError(503, "CODE_NOT_SENT", "We couldn't send the code. Try again in a minute.")`.
- **Produces, `defaultOptions`:**
  - message-api senders when `MESSAGE_API_URL` and `MESSAGE_API_KEY` are both set;
  - otherwise the console senders, with a production warning `MESSAGE_API_URL is not set: codes only go to the log`.
- **Purposes by send site:**

  | Send site | Purpose |
  | --- | --- |
  | `signup.ts` | `signup_code` |
  | `auth.ts` `/auth/otp/request` | `password_setup_code` |
  | `password.ts` `sendLoginCode` | `login_code` |
  | `password.ts` reset | `password_reset_code` |
  | `email.ts` sign-in | `email_login_code` |
  | `email.ts` link | `email_link_code` |

  Pass `userId` wherever the route has the user.

- [ ] **Step 1: Write the failing tests**

```ts
// test/message-api.test.ts
it("posts a confidential SMS with the service key", async () => {
  const { fetch, calls } = reply(201, { messages: [] });
  await createMessageApiSenders({ url: "http://m/v1", key: "k-auth" }, fetch).sms.send("+992925550101", "StroyBazaar code: 123456", { purpose: "signup_code" });
  expect(calls[0].url).toBe("http://m/v1/messages");
  expect(calls[0].headers.get("x-service-key")).toBe("k-auth");
  expect(JSON.parse(calls[0].body)).toEqual({ channel: "sms", to: { phone: "+992925550101" }, purpose: "signup_code", text: "StroyBazaar code: 123456", confidential: true });
});

it("throws when message-api refuses or can't be reached", async () => { /* reply(502, { code: "NOT_SENT" }) → rejects code "NOT_SENT"; fetch that throws → rejects */ });

it("answers CODE_NOT_SENT and withdraws the code when sending fails, so trying again works", async () => {
  // an app built with an SMS sender that throws once, then captures
  const res = await failingHttp().post("/v1/auth/signup/request").send({ phone: NEW }).expect(503);
  expect(res.body).toEqual({ code: "CODE_NOT_SENT", message: "We couldn't send the code. Try again in a minute." });
  expect(await prisma.otpCode.count({ where: { target: NEW } })).toBe(0);
  await failingHttp().post("/v1/auth/signup/request").send({ phone: NEW }).expect(200);
});

it("answers CODE_NOT_SENT when message-api isn't running", async () => {
  // createApp({ ...senders from createMessageApiSenders({ url: "http://127.0.0.1:9/v1", key: "k", timeoutMs: 2000 }) })
  // → signup request 503 CODE_NOT_SENT; otpCode count 0
});

it("tells message-api what each code is for", async () => {
  // existing helpers' capture senders now record meta: run sign-up, password reset (SMS), login code, setup code, email sign-in, email link
  // → the purposes, in order, as in the table above; reset carries userId
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm --filter @stroybazaar/auth-api test`
Expected: the new tests FAIL. The others still pass.

- [ ] **Step 3: Implement**

- Wrap each of the six send sites in `deliverCode(which, code, () => sender.send(..., { purpose, userId }))`. The `which` must be the same `CodeFor` that `issueCode` got.
- Add `CODE_NOT_SENT` (503) to each of those routes' documented `errors`.

- [ ] **Step 4: Run the suite, and regenerate the types**

Run: `pnpm --filter @stroybazaar/auth-api test && pnpm api:types && git diff --ignore-cr-at-eol --stat packages/api-client/src/generated`
Expected: PASS. `auth.ts` shows real changes (the 503s).

- [ ] **Step 5: Commit**

```bash
git add apps/auth-api packages/api-client/src/generated/auth.ts
git commit -m "auth-api: send every code through message-api; a code that can't be sent says so"
```

---

### Task 9: Both mobile apps record their device

**Files:**
- **Modify, packages:** `apps/mobile-app/package.json` and `apps/supplier-mobile/package.json`. Add `expo-notifications`, `expo-device` and `expo-crypto` with `npx expo install` in each app, so the versions match SDK 51.
- **Create, Expo config:** `apps/mobile-app/app.config.ts` and `apps/supplier-mobile/app.config.ts`. Each takes `app.json`'s config and returns `{ ...config, plugins: [...(config.plugins ?? []), "expo-notifications"], extra: { ...config.extra, eas: { projectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID } } }`. `app.json` stays as it is.
- **Create:** `apps/supplier-mobile/src/lib/pushDevice.ts` and `pushDevice.test.ts`; `apps/mobile-app/src/utils/pushDevice.ts` (the same module).
- **Modify, startup and sign-out:**
  - `apps/supplier-mobile/src/api/client.ts` (`MESSAGE_API_URL`, sign-out);
  - `apps/mobile-app/src/api/client.ts` (the same);
  - each app's root component (`App.tsx` or `src/navigation/index.tsx`), to run the registration;
  - `apps/supplier-mobile/src/env.d.ts` and `apps/mobile-app/src/env.d.ts` (`EXPO_PUBLIC_MESSAGE_API_URL`, `EXPO_PUBLIC_EAS_PROJECT_ID`).

**Interfaces:**
- **Consumes:** `POST /v1/devices` and `DELETE /v1/devices/{deviceId}` (Task 4).
- **Produces** (each app's module):
  - `getDeviceId(): Promise<string>` makes `Crypto.randomUUID()` once and keeps it in AsyncStorage under `stroybazaar-device-id`;
  - `showNotifications(): void`, called once at startup. It calls `Notifications.setNotificationHandler`, so a push also shows while the app is open (alert on, sound off, badge off).
  - `registerDevice(token: string, app: "buyer" | "supplier"): Promise<void>`. It returns quietly when it isn't a real device (`Device.isDevice`), when there's no project id (`Constants.expoConfig?.extra?.eas?.projectId`), or when permission is denied.
    - On Android it first creates the `default` notification channel with `setNotificationChannelAsync`.
    - It asks permission only if it hasn't been asked before: `getPermissionsAsync`, then `requestPermissionsAsync` once.
    - It gets `getExpoPushTokenAsync({ projectId })` and POSTs `{ deviceId, app, platform: Platform.OS, pushToken, appVersion }`.
    - Errors are caught and logged, never shown.
  - `unregisterDevice(token: string): Promise<void>` calls `DELETE` for this device and ignores failures.
- **Produces, wiring:**
  - `showNotifications()` is called once when the root component loads;
  - registration runs whenever the session token changes to a non-null value (sign-in, renewal, password change), through a `useEffect` on the token in the root component;
  - `logOut()` calls `await unregisterDevice(token)` before the auth-api logout, while the token is still valid.

- [ ] **Step 1: Write the failing test (supplier-mobile)**

The test mocks `expo-notifications`, `expo-device`, `expo-crypto`, `react-native` (`Platform.OS = "android"`), AsyncStorage and `fetch`, in the style of the existing `client.test.ts`:

```ts
it("asks once, then records the device with its push address", async () => {
  await registerDevice("tok", "supplier");
  expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  expect(fetchCalls[0]).toMatchObject({ url: "http://localhost:4005/v1/devices", method: "POST" });
  expect(JSON.parse(fetchCalls[0].body)).toMatchObject({ app: "supplier", platform: "android", pushToken: "ExponentPushToken[x]", deviceId: "uuid-1" });
  await registerDevice("tok", "supplier");
  expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  expect(JSON.parse(fetchCalls[1].body).deviceId).toBe("uuid-1");
});

it("does nothing when permission is denied or it isn't a real device", async () => { /* status "denied" → no fetch; Device.isDevice false → no fetch */ });

it("removes the device on sign-out and ignores failures", async () => { /* DELETE /v1/devices/uuid-1 with Bearer tok; fetch rejecting → resolves */ });
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @stroybazaar/supplier-mobile test pushDevice`
Expected: FAIL (module missing).

- [ ] **Step 3: Implement the module in both apps and wire it in**

The buyer app has no test runner. Its copy of the module is the same code as supplier-mobile's, which the test covers; only the import paths differ.

- [ ] **Step 4: Run the tests and typecheck both apps**

Run: `pnpm --filter @stroybazaar/supplier-mobile test && pnpm --filter @stroybazaar/supplier-mobile typecheck && pnpm --filter @stroybazaar/mobile-app typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/mobile-app apps/supplier-mobile pnpm-lock.yaml
git commit -m "Mobile apps record the phone for push after sign-in, and remove it on sign-out"
```

---

### Task 10: Deploy, development docs and the full check

**Files:**
- Modify: `deploy/compose.prod.yaml` (the `message-api` service; settings for auth-api and admin-app)
- Modify: `deploy/README.md` (the "SMS and email" section, rewritten as "Messages: SMS, email and push")
- Modify: `docs/development.md` (ports table: message-api 4005; environment table: the new variables)
- Modify: `.env.example` (the development defaults below)

**Interfaces:**
- **Compose:**
  - **`message-api`:** `<<: *app`, working dir `/repo/apps/message-api`, command `["node", "dist/index.js"]`.
    - Environment: `<<: *api-env`, `PORT: "4005"`, `PUBLIC_URL: https://message-api.${BASE_DOMAIN}`, `MESSAGE_API_KEYS: auth-api=${MESSAGE_API_KEY_AUTH}`.
    - Providers: `SMS_PROVIDER: ${SMS_PROVIDER:-console}`, `OSONSMS_LOGIN`, `OSONSMS_TOKEN`, `OSONSMS_SENDER`, `EMAIL_PROVIDER: ${EMAIL_PROVIDER:-console}`, the `SMTP_*` and `EMAIL_FROM` settings, `PUSH_PROVIDER: ${PUSH_PROVIDER:-console}`, `EXPO_ACCESS_TOKEN`. Each is passed as `${NAME:-}`.
    - Traefik labels as for `api`, with router `sb-message-api`, host `message-api.${BASE_DOMAIN}` and port 4005.
  - **auth-api** gets `MESSAGE_API_URL: http://message-api:4005/v1` and `MESSAGE_API_KEY: ${MESSAGE_API_KEY_AUTH}`.
  - **`x-web-env`** gets `MESSAGE_API_URL: http://message-api:4005/v1`.
- **`.env.example`:**
  - `MESSAGE_API_URL=http://localhost:4005/v1`, `MESSAGE_API_KEY=dev-auth-api-key`, `MESSAGE_API_KEYS=auth-api=dev-auth-api-key`;
  - `EXPO_PUBLIC_MESSAGE_API_URL=http://localhost:4005/v1`, `EXPO_PUBLIC_EAS_PROJECT_ID=`;
  - the provider settings commented out.

- [ ] **Step 1: Write the deploy, docs and example changes**

The README section covers:
- **Keys:** generating `MESSAGE_API_KEY_AUTH` with the existing `randomBytes` command and adding it to `deploy/.env`.
- **OsonSMS:** the login, token and sender name go in `deploy/.env` as `OSONSMS_*` with `SMS_PROVIDER=osonsms`. Add the server IP 187.77.6.137 to OsonSMS's allow list; error 114 means it's missing.
- **SMTP:** the `SMTP_*` settings, `EMAIL_FROM` and `EMAIL_PROVIDER=smtp`.
- **Expo:** an Expo account, `eas init` in each app, and the project id as `EXPO_PUBLIC_EAS_PROJECT_ID` for builds. Optionally `PUSH_PROVIDER=expo` and an `EXPO_ACCESS_TOKEN`.
- **Reading codes:** while a channel is still console, read codes with `docker compose -f compose.prod.yaml logs message-api | grep -E "\[(sms|email)\]"`.

- [ ] **Step 2: Check the compose file**

Run: `docker compose -f deploy/compose.prod.yaml config --quiet` (needs Docker; it reads `deploy/.env` if present).
Expected: no output and exit 0. Without Docker, ledger that this check was skipped, and check the YAML with `node -e "require('yaml').parse(require('fs').readFileSync('deploy/compose.prod.yaml','utf8'))"` from a package that has `yaml`.

- [ ] **Step 3: Run the full check**

Run: `pnpm -r --no-bail typecheck && pnpm -r --workspace-concurrency=1 test`
Expected: every package passes, message-api's suites included.

- [ ] **Step 4: Run it locally end to end**

Don't edit the user's `.env` and don't restart their dev servers. Start your own two processes, with the settings inline, and stop them by their ids afterwards:
- message-api: `PORT=4005 MESSAGE_API_KEYS=auth-api=e2e-key`;
- a second auth-api: `PORT=4014 MESSAGE_API_URL=http://localhost:4005/v1 MESSAGE_API_KEY=e2e-key`.

Each runs with `pnpm --filter <pkg> dev` and reads the root `.env` for the database. If port 4005 is taken (for example by the user's own turbo dev picking up message-api), use 4015 for both. Then:
- **Sign-up:** POST `http://localhost:4014/v1/auth/signup/request` with a new `+992` number. Expect 200, the code in message-api's console output, and a Message row with the code masked.
- **Logged out:** `http://localhost:4005/v1/admin/overview` without a token answers 401.

The sign-up check leaves an unconfirmed code row in the dev database, which is harmless and expires in 5 minutes.

- [ ] **Step 5: Commit**

```bash
git add deploy/compose.prod.yaml deploy/README.md docs/development.md .env.example
git commit -m "Deploy message-api behind Traefik; docs for OsonSMS, SMTP and Expo"
```
