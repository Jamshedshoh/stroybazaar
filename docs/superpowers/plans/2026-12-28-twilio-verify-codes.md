# SMS Codes Through Twilio Verify Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When message-api would send a code SMS through Twilio and a Verify service is set up, Twilio Verify makes, sends and checks the code; auth-api keeps its own limits and asks message-api to check codes Twilio holds.

**Architecture:** message-api's Twilio provider gains an optional `verify` (built on the `twilio` package). An SMS marked `oneTimeCode` starts a verification instead of sending our text, and a new `POST /v1/messages/{id}/code-check` checks a typed code. auth-api stores message-api's message id on the code row instead of a hash, and its code checks fall back to message-api for those rows.

**Tech Stack:** TypeScript, Express (`ApiRouter`), zod-openapi, Prisma 6 + Postgres, vitest + supertest, `twilio` npm package (current major, 6.x).

**Spec:** docs/superpowers/specs/2026-12-28-twilio-verify-codes-design.md

## Global Constraints

**Settings and wording**
- New optional setting `TWILIO_VERIFY_SERVICE_SID`. Verify is on only when Twilio is ready (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM`) **and** it is set. No API key/secret pair.
- The log row text for a Verify send is exactly `Twilio Verify code`.

**Errors**
- message-api: 404 `MESSAGE_NOT_FOUND` ("No code to check for this message."), and 502 `CHECK_FAILED` ("The code could not be checked.").
- auth-api: 503 `CODE_NOT_CHECKED` ("We couldn't check the code. Try again in a minute.").

**Limits and boundaries**
- auth-api's limits don't change: `OTP_TTL_SECONDS` 300, 5 wrong tries per code, 3 codes per target, channel and purpose per 10 minutes. auth-api never talks to Twilio.
- The four code sends carry `oneTimeCode: true`; admin test sends never do.
- The Messages-API Twilio sender (`providers/twilio.ts`) is unchanged.

**Tests and data**
- Tests never call Twilio: Verify is always a fake client or a fake provider.
- Prisma: hand-written migration only, applied to the `test` schema by the tests' global setup (`migrate deploy`). Never `migrate dev`, `migrate reset` or `prisma format`.
- The owner's local database is migrated only when the owner says so. Don't edit the owner's `.env`, and don't stop their dev servers.

**Files and commits**
- Files are mostly CRLF: keep each file's line endings.
- Commit by path. Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Trial account, unverified number.** Twilio refuses the start. Expect a failed log row with Twilio's code, then 502 NOT_SENT without `maybeSent` in message-api, then 503 CODE_NOT_SENT in auth-api. (Task 1, Task 2.)
2. **Double submit.** The right code is submitted twice, the first approval uses the row up, and the second answers 401 without asking Twilio. (Task 5.)
3. **Held row, no checker.** A held row is checked by a sender without `check` (auth-api restarted with no `MESSAGE_API_URL`). Expect 503 CODE_NOT_CHECKED, not a crash or a wrong-code count. (Task 5.)
4. **Held row next to a hash row.** A Telegram code with a hash and a held SMS code are both live. Comparing hashes must skip the null hash and never call Twilio when the Telegram code matches. (Task 5.)
5. **Other Twilio statuses.** Twilio answers 2xx with `canceled` or `max_attempts_reached`. Expect `false`, not `CHECK_FAILED`. (Task 1.)

---

### Task 1: Twilio Verify in message-api

**Files:**
- Create: `apps/message-api/src/providers/twilio-verify.ts`
- Modify: `apps/message-api/src/providers/types.ts`. Add `CodeVerifier`, and `verify?: CodeVerifier` on `SmsProvider`.
- Modify: `apps/message-api/src/config.ts`. In `buildSms`, Twilio gets `verify` when `TWILIO_VERIFY_SERVICE_SID` is set.
- Modify: `apps/message-api/package.json`, `pnpm-lock.yaml`. Add `twilio` ^6.4.1 with `pnpm --filter @stroybazaar/message-api add twilio@^6.4.1`.
- Modify: `.env.example`. Add `# TWILIO_VERIFY_SERVICE_SID=` under the Twilio lines, with one comment line saying that codes then go through Twilio Verify. The Verify service's code length must stay 6.
- Test: `apps/message-api/test/twilio-verify.test.ts` (new), `apps/message-api/test/sms-options.test.ts`

**Interfaces:**
- Produces (types.ts):
  ```ts
  export interface CodeVerifier {
    /** Starts a code to `phone` (Twilio repeats the same code within its 10 minutes); providerMessageId is the verification SID. */
    start(phone: string): Promise<SendResult>;
    /** Whether `code` is the code sent to `phone`. Throws ProviderError when the provider can't tell. */
    check(phone: string, code: string): Promise<boolean>;
  }
  // on SmsProvider:  verify?: CodeVerifier;
  ```
- Produces (twilio-verify.ts):
  ```ts
  export type VerifyClient = {
    createVerification(to: string): Promise<{ sid: string }>;
    createCheck(to: string, code: string): Promise<{ status: string }>;
  };
  export function createTwilioVerify(settings: { accountSid: string; authToken: string; serviceSid: string }, client?: VerifyClient): CodeVerifier;
  ```
  - The default client is `twilio(accountSid, authToken, { timeout: 12_000 })`, with `.verify.v2.services(serviceSid).verifications.create({ to, channel: "sms" })` and `.verificationChecks.create({ to, code })`. Check `node_modules/twilio` for the client option names (`timeout`, and `autoRetry`, which stays off).
  - The package's errors are `RestException`, carrying `status` (HTTP), `code` (Twilio's) and `message`.

- [ ] **Step 1: Write the failing tests** in `twilio-verify.test.ts`. They use a fake `VerifyClient` that records its calls and answers from a queue. `rest(status, code, message)` builds an `Error` carrying `status` and `code`, the way the package's `RestException` does.
  ```ts
  it("starts a code and answers the verification SID as the provider's id", async () => {
    expect(await verifier.start("+12895550101")).toEqual({ providerMessageId: "VE1", parts: 1 });
    expect(calls).toEqual([["start", "+12895550101"]]);
  });
  it("approved is true; pending, canceled and max_attempts_reached are false", ...);   // check() answers per status
  it("Twilio's 404 and its 60202 (max check attempts) mean not approved", ...);       // rest(404, 20404), rest(429, 60202) → false
  it("a check Twilio can't answer throws instead of counting as a wrong code", ...); // rest(500, 20500) → ProviderError code "20500"; plain Error → code "VERIFY_UNREACHABLE"
  it("a refused start says why and isn't retried", ...);                           // rest(400, 60200, "Invalid parameter `To`") → ProviderError { code: "60200", retriable: false }
  it("Twilio's 429 on a start may be retried", ...);                                // rest(429, 20429) → retriable: true
  it("a start that times out or loses its connection isn't 'maybe sent'", ...);    // Error("timeout of 12000ms exceeded") → { code: "VERIFY_UNREACHABLE", retriable: false }
  ```
  In `sms-options.test.ts`:
  ```ts
  it("Twilio gets Verify only when TWILIO_VERIFY_SERVICE_SID is set too", () => {
    // readProviders(env) with the three Twilio settings: the twilio option's provider has no verify;
    // with TWILIO_VERIFY_SERVICE_SID: "VA123" as well, it has one; telnyx never has one.
  });
  ```
- [ ] **Step 2: Run them to see them fail.** Run `pnpm --filter @stroybazaar/message-api test -- twilio-verify sms-options`. Expected: FAIL. The twilio-verify module isn't found, and `verify` is undefined.
- [ ] **Step 3: Implement the code.** Add the package, `CodeVerifier`, `createTwilioVerify` and the config wiring. How errors map:
  - **start:**
    - an error with a numeric `status`: 429 or code 20429 → `ProviderError(String(code ?? 429), message, true)`; anything else → `ProviderError(String(code ?? \`HTTP_${status}\`), message, false)`;
    - an error with no `status` → `ProviderError("VERIFY_UNREACHABLE", message, false)`. That code isn't in send.ts's `MAYBE_SENT`, so nothing is kept as maybe-sent.
  - **check:**
    - `status === "approved"` → true, and any other status → false;
    - an error with `status` 404 or `code` 60202 → false;
    - any other error → the `ProviderError` above, retriable false.
- [ ] **Step 4: Run the tests to see them pass.** Run the same command. Expected: PASS. Then run `pnpm --filter @stroybazaar/message-api typecheck`. Expected: exit 0.
- [ ] **Step 5: Commit.** Add the files above, with the message "message-api: Twilio Verify for codes when TWILIO_VERIFY_SERVICE_SID is set".

### Task 2: Codes go through Verify when sent (database + message-api)

**Files:**
- Modify: `packages/db/prisma/schema.prisma`.
  - `Message.providerCode Boolean @default(false)`, with the doc comment "The provider sent its own code (Twilio Verify) instead of the text; check it with POST /messages/{id}/code-check."
  - `OtpCode.messageId String?`, with the doc comment "message-api's message id when the provider holds the code (Twilio Verify); codeHash is then null."
  - `OtpCode.codeHash String?`.
- Create: `packages/db/prisma/migrations/20261228190000_twilio_verify_codes/migration.sql`:
  ```sql
  ALTER TABLE "Message" ADD COLUMN "providerCode" BOOLEAN NOT NULL DEFAULT false;
  ALTER TABLE "OtpCode" ADD COLUMN "messageId" TEXT;
  ALTER TABLE "OtpCode" ALTER COLUMN "codeHash" DROP NOT NULL;
  ```
- Modify: `apps/auth-api/src/otp.ts`. Only the hash compare in `consumeAnyCode` changes: skip rows whose `codeHash` is null, so auth-api still typechecks. No behaviour changes: no such rows exist yet.
- Modify: `apps/message-api/src/schemas.ts`.
  - `SmsRequest` gets `oneTimeCode: z.boolean().optional()`, described as "This SMS carries a one-time code: a provider that sends its own codes (Twilio Verify) sends its code instead of `text`."
  - `MessageSummary` gets `providerCode: z.boolean()`, described as "The provider sent its own code instead of the text: check what the person types with `POST /messages/{id}/code-check`."
- Modify: `apps/message-api/src/send.ts`.
  - `SendInput`'s sms variant gets `oneTimeCode?: boolean`, and `MessageSummary` gets `providerCode: boolean`.
  - `record` takes and selects `providerCode`.
  - In the SMS branch, `const verify = input.oneTimeCode ? sms.verify : undefined`. When set, the row has text `Twilio Verify code`, `confidential: true` and `providerCode: true`, and the send is `verify.start(phone)`, priced like any SMS of that provider.
- Modify: `apps/message-api/src/delivery-check.ts`. `checkSmsOf`'s query adds `providerCode: false`.
- Modify: `apps/message-api/src/routes/messages.ts`. Its description mentions `oneTimeCode` and `providerCode`.
- Test: `apps/message-api/test/helpers.ts`, `messages.test.ts`, `delivery-check.test.ts`

**Interfaces:**
- Consumes: `CodeVerifier`, `SmsProvider.verify` (Task 1).
- Produces:
  - the migration;
  - `Message.providerCode`;
  - `OtpCode.messageId` / nullable `codeHash` (used by Tasks 3–5);
  - message summaries with `providerCode`;
  - in helpers.ts, `fakeTwilio` (name `"twilio"`, serves every number, with `verify: fakeVerify`), `verifyStarted: string[]`, `verifyChecks: { phone: string; code: string }[]`, `fakeVerify.nextError` / `fakeVerify.answer: boolean | Error`, and `verifyApp` (`createApp` with `sms: fakeTwilio`). `resetDatabase` clears them.

- [ ] **Step 1: Write the failing tests.** In `messages.test.ts`, under `describe("codes through Twilio Verify")`, all on `verifyApp`:
  ```ts
  it("an SMS marked oneTimeCode goes through Verify when the number's provider has it", async () => {
    // POST { channel: "sms", to: { phone: "+12895550101" }, purpose: "login_code", text: "StroyBazaar code: 123456", confidential: true, oneTimeCode: true } → 201
    expect(res.body.messages).toEqual([expect.objectContaining({ provider: "twilio", status: "sent", providerCode: true })]);
    expect(verifyStarted).toEqual(["+12895550101"]);
    expect(smsSent).toEqual([]);
    // row: { text: "Twilio Verify code", confidential: true, providerMessageId: "VE1", providerCode: true, parts: 1, status: "sent" }
  });
  it("without oneTimeCode the text is sent, even through Twilio", ...);              // smsSent has the text, providerCode false, verifyStarted []
  it("oneTimeCode through a provider without Verify sends the text", ...);           // default app (fakeSms), +992 number → providerCode false
  it("Twilio's 429 on a Verify start is tried once more", ...);                      // nextError = new ProviderError("20429", "Too many requests", true) → 201, verifyStarted.length 2
  it("a Verify start that can't reach Twilio is not sent and not maybe sent", ...);  // ProviderError("VERIFY_UNREACHABLE", …, false) → 502 NOT_SENT, details { retriable: false, maybeSent: false }, row errorCode "VERIFY_UNREACHABLE"
  it("a refused Verify start is logged with Twilio's error", ...);                   // ProviderError("60200", "Invalid parameter `To`", false) → 502, row { status: "failed", errorCode: "60200" }
  ```
  Extend the existing email test so it also expects `providerCode: false`. In `delivery-check.test.ts`:
  ```ts
  it("doesn't ask a provider about Verify sends", ...); // a sent providerCode:true row of a provider with status(): status not called for it, deliveryCheckedAt stays null; an ordinary row beside it is checked
  ```
- [ ] **Step 2: Run them to see them fail.** Run `pnpm --filter @stroybazaar/message-api test -- messages delivery-check`. Expected: FAIL. `providerCode` is missing, and the Verify start is never called.
- [ ] **Step 3: Implement the code.** Write the schema change and the migration, then run `pnpm --filter @stroybazaar/db db:generate`.
  - If generate fails with EPERM because the owner's running servers hold the engine file, don't stop their servers. Tell the owner and ask them to stop or restart those servers.
  - Then add the guard in otp.ts and make the message-api changes above.
- [ ] **Step 4: Run the tests and typechecks.**
  - Run `pnpm --filter @stroybazaar/message-api test`. Expected: all pass.
  - Run `pnpm --filter @stroybazaar/message-api typecheck` and `pnpm --filter @stroybazaar/auth-api typecheck`. Expected: exit 0.
  - Tell the owner that their running message-api will fail SMS on the new column until their local database is migrated. Don't migrate it.
- [ ] **Step 5: Commit.** Add the files above, with the message "message-api: one-time codes go through Twilio Verify when Twilio has it".

### Task 3: Checking a code Twilio holds (message-api)

**Files:**
- Create: `apps/message-api/src/code-check.ts`
- Modify: `apps/message-api/src/schemas.ts`. Add `MessageParams` (`{ id: z.string().min(1).max(100) }`), `CodeCheckRequest` (`{ code: z.string().regex(/^\d{4,10}$/) }`) and `CodeCheckResult` (`{ approved: z.boolean() }`).
- Modify: `apps/message-api/src/routes/messages.ts`. Add `POST /messages/{id}/code-check`: public with `S.ServiceKeyHeaders`, 200 `CodeCheckResult`, errors `[401, 404, 422, 502]`. The description gives the spec's rules: who can check, which settings, results.
- Modify: `docs/api-integration.md`, message-api section. Cover `oneTimeCode`, `providerCode` and the code-check endpoint.
- Test: `apps/message-api/test/code-check.test.ts` (new)

**Interfaces:**
- Consumes: `Message.providerCode` and the helpers' `fakeTwilio` / `fakeVerify` / `verifyChecks` / `verifyApp` (Task 2); `smsProvidersOf` (sms-choice.ts).
- Produces: `checkProviderCode(id: string, code: string, caller: string, providers: Providers): Promise<{ approved: boolean }>`, and the endpoint that Task 4's client calls: `POST {MESSAGE_API_URL}/messages/{id}/code-check` with `{ code }` → `{ approved }`.
- How it works:
  1. It finds the row with `{ id, channel: "sms", providerCode: true, caller }`. If there's none, it throws 404 `MESSAGE_NOT_FOUND`.
  2. The verifier is `smsProvidersOf(providers).find((p) => p.name === row.provider)?.verify`. If there's none, it throws 502 `CHECK_FAILED`.
  3. It calls `verify.check(row.recipient, code)`. A thrown error is logged as `[message] code check failed id=… error=<code>` and answers 502 `CHECK_FAILED`.

- [ ] **Step 1: Write the failing tests** in `code-check.test.ts`. Each one sends a code through `verifyApp` first (as in Task 2), then checks it.
  ```ts
  it("approves the right code for the number the code went to", ...);          // fakeVerify.answer = true → 200 { approved: true }; verifyChecks == [{ phone: "+12895550101", code: "123456" }]
  it("a wrong, expired or used-up code is not approved", ...);                  // answer false → 200 { approved: false }
  it("a check Twilio can't answer is 502 CHECK_FAILED, not a wrong code", ...); // answer = new ProviderError("20500", "Internal error", false) → 502 { code: "CHECK_FAILED" }
  it("only the service that sent the code can check it", ...);                  // an app with keys k-auth→auth-api and k-help→help-api; k-help → 404 MESSAGE_NOT_FOUND, verifyChecks []
  it("an ordinary SMS, an email or an unknown id has no code to check", ...);   // each → 404 MESSAGE_NOT_FOUND
  it("a code sent through Twilio can still be checked after the SMS provider changes", ...);
    // check through an app whose sms is fakeSms and whose smsOptions list { name: "twilio", provider: fakeTwilio, missing: [] } → approved
  it("refuses a request without a valid service key", ...);                     // 401
  ```
- [ ] **Step 2: Run them to see them fail.** Run `pnpm --filter @stroybazaar/message-api test -- code-check`. Expected: FAIL with 404 from the router (no such route).
- [ ] **Step 3: Implement** `code-check.ts`, the schemas, the route and the docs.
- [ ] **Step 4: Run the tests and typecheck.** Run `pnpm --filter @stroybazaar/message-api test` and `pnpm --filter @stroybazaar/message-api typecheck`. Expected: all pass, exit 0.
- [ ] **Step 5: Commit.** Message: "message-api: check a code Twilio Verify holds".

### Task 4: auth-api sends codes that Twilio may hold

**Files:**
- Modify: `apps/auth-api/src/sms.ts`. Add `SmsSent`, and `SmsSender.send` now resolves `SmsSent | void`. Add optional `check`.
- Modify: `apps/auth-api/src/message-api.ts`.
  - The SMS post adds `oneTimeCode: true` and reads the answer's `messages[0]`. When `providerCode` is true, it resolves `{ providerCodeId: messages[0].id }`.
  - Add `sms.check`, and `export class CodeNotChecked extends Error { constructor(readonly code: string, message: string) }`.
- Modify: `apps/auth-api/src/otp.ts`. When `send` resolves a `providerCodeId`, `deliverCode` updates the row (same target, channel, purpose, `userId ?? null`, `codeHash` and `consumedAt: null` as `withdrawCode` matches): it sets `codeHash: null` and `messageId: providerCodeId`.
- Modify: `apps/auth-api/test/helpers.ts`.
  - `captureSms` gets a hold mode: `holdSmsCodes(on: boolean)`. While it's on, `send` resolves `{ providerCodeId: \`held-${sent.length}\` }`.
  - `captureSms.check` records into `checkedCodes: { id: string; code: string }[]` and answers `heldAnswer: boolean | Error`, which `setHeldAnswer` sets. The default is `true`.
  - `resetDatabase` resets both.
- Test: `apps/auth-api/test/message-api.test.ts`, `apps/auth-api/test/held-codes.test.ts` (new)

**Interfaces:**
- Consumes: message-api's answer `messages[].providerCode` (Task 2) and `POST /messages/{id}/code-check` (Task 3).
- Produces:
  ```ts
  export interface SmsSent { /** message-api's message id when the provider sent its own code (Twilio Verify) instead of the text. */ providerCodeId?: string }
  export interface SmsSender {
    send(phone: string, message: string, meta: CodeMeta): Promise<SmsSent | void>;
    /** Whether `code` is the provider's code in message `providerCodeId`; throws CodeNotChecked when message-api can't tell. */
    check?(providerCodeId: string, code: string): Promise<boolean>;
  }
  export async function deliverCode(which: CodeFor, code: string, send: () => Promise<SmsSent | void>): Promise<void>;
  ```
  - `check` POSTs `${url}/messages/${encodeURIComponent(id)}/code-check` with `{ code }`, the same headers and the same timeout as sends.
  - A 2xx answer resolves `approved === true`.
  - A non-2xx answer throws `CodeNotChecked(answer.code ?? \`HTTP_${status}\`, …)`. A fetch error throws `CodeNotChecked("UNREACHABLE" | "TIMEOUT", …)`.

- [ ] **Step 1: Write the failing tests.**
  - In `message-api.test.ts`, extend "posts a confidential SMS with the service key" to expect `oneTimeCode: true` in the body, and add:
    ```ts
    it("an answer with providerCode gives its message id", ...);  // reply(201, { messages: [{ id: "m1", providerCode: true, … }] }) → resolves { providerCodeId: "m1" }
    it("an ordinary answer holds nothing", ...);                  // providerCode false → (await send())?.providerCodeId is undefined
    it("checks a held code with the service key", ...);           // reply(200, { approved: true }) → true; url "http://m/v1/messages/m1/code-check", body { code: "123456" }, X-Service-Key k-auth
    it("a check message-api refuses or can't answer throws CodeNotChecked", ...); // reply(502, { code: "CHECK_FAILED" }) → rejects { code: "CHECK_FAILED" }; throwing fetch → { code: "UNREACHABLE" }
    ```
  - In `held-codes.test.ts`:
    ```ts
    it("a code Twilio holds is stored by its message id, not a hash", ...);
      // holdSmsCodes(true); sign up request for a new number → OtpCode { channel: "sms", purpose: "signup", codeHash: null, messageId: "held-1" }
    it("a held code still counts toward 3 per 10 minutes", ...);  // 4 sign-up requests → 3 sends (sent.length 3)
    ```
- [ ] **Step 2: Run them to see them fail.** Run `pnpm --filter @stroybazaar/auth-api test -- message-api held-codes`. Expected: FAIL. There's no `oneTimeCode`, no `providerCodeId`, `check` is undefined, and `codeHash` isn't null.
- [ ] **Step 3: Implement** sms.ts, message-api.ts, `deliverCode` and the helpers.
- [ ] **Step 4: Run the tests and typecheck.** Run `pnpm --filter @stroybazaar/auth-api test` and `pnpm --filter @stroybazaar/auth-api typecheck`. Expected: all pass, exit 0.
- [ ] **Step 5: Commit.** Message: "auth-api: codes Twilio Verify holds are stored by message id".

### Task 5: auth-api checks codes Twilio holds

**Files:**
- Modify: `apps/auth-api/src/otp.ts`. Add `codeNotChecked`, and `consumeCode` / `consumeAnyCode` take the SMS sender.
- Modify: `apps/auth-api/src/routes/auth.ts` (`/auth/otp/verify`), `routes/signup.ts` (`/auth/signup/confirm`) and `routes/password.ts` (`/auth/password/login/verify`, `/auth/password/reset/confirm`).
  - Pass `sms`, add 503 to `errors`, and add one sentence to each description: "503 `CODE_NOT_CHECKED` when an SMS code Twilio Verify sent couldn't be checked (try again)."
- Modify: `docs/api-integration.md`. Cover `CODE_NOT_CHECKED` and the behaviour while Verify is on (Twilio's wording, the same code within 10 minutes).
- Modify: `deploy/README.md`. In the SMS providers / Twilio section, add Twilio Verify:
  - the setup steps from the spec, with code length 6;
  - that the trial reaches verified numbers only;
  - that admin test sends still use Twilio's Messages API.
- Test: `apps/auth-api/test/held-codes.test.ts`

**Interfaces:**
- Consumes: `SmsSender.check`, `SmsSent`, and the helpers' `holdSmsCodes` / `setHeldAnswer` / `checkedCodes` (Task 4).
- Produces:
  ```ts
  export const codeNotChecked = () => new ApiError(503, "CODE_NOT_CHECKED", "We couldn't check the code. Try again in a minute.");
  export async function consumeCode(which: CodeFor, code: string, sms: Pick<SmsSender, "check">): Promise<void>;
  export async function consumeAnyCode(candidates: CodeFor[], code: string, sms: Pick<SmsSender, "check">): Promise<CodeFor>;
  ```
- `consumeAnyCode` keeps today's lookup: the newest live row per candidate with fewer than 5 attempts. Then:
  1. Rows with a `codeHash` are compared locally. On a match, the row is used up atomically and returned, as today, without asking message-api.
  2. Rows with a null `codeHash` and a `messageId` are held. They are asked about newest first, through `sms.check(messageId, code)`.
     - If `sms.check` is missing or throws, that row's check failed. The error is logged as `[auth] code check failed purpose=… error=<code>`.
     - An approval uses that row up atomically (if the update count is 0 → `invalidCode()`) and returns it.
  3. **No approval, and some check failed:** increment `attempts` on the hash rows and on the held rows that answered false, then throw `codeNotChecked()`.
  4. **No approval, and no check failed:** increment every live row, then throw `invalidCode()`, as today.

- [ ] **Step 1: Write the failing tests** in `held-codes.test.ts`, with `holdSmsCodes(true)` in a `beforeEach`. Accounts and passwords come from the existing helpers (`seedAccounts`, `setPassword`, `TEST_PASSWORD`).
  ```ts
  it("the code Twilio holds finishes a sign-up", ...);         // /auth/signup/request then /auth/signup/confirm with "123456" → success; checkedCodes == [{ id: "held-1", code: "123456" }]
  it("the code Twilio holds sets a first password", ...);      // /auth/otp/request → /auth/otp/verify → setup token
  it("the code Twilio holds finishes a sign-in", ...);         // /auth/password/login (no Telegram) → /auth/password/login/verify → session
  it("the code Twilio holds resets a password", ...);          // /auth/password/reset/request → /auth/password/reset/confirm → success
  it("a wrong held code is 401 OTP_INVALID and counts a try", ...);        // setHeldAnswer(false) → 401, row attempts 1
  it("a held code that can't be checked is 503 CODE_NOT_CHECKED and counts nothing", ...); // setHeldAnswer(new CodeNotChecked("CHECK_FAILED", "x")) → 503, attempts 0
  it("after 5 wrong tries a held code is locked without asking Twilio", ...); // 5 × false, 6th → 401, checkedCodes.length 5
  it("an expired held code is refused without asking Twilio", ...);       // expiresAt moved into the past → 401, checkedCodes []
  it("a held code works once, even if Twilio would approve it again", ...); // second verify with the same token → 401 (or CHALLENGE_INVALID for sign-in), checkedCodes.length 1
  it("a sender without check can't check a held code: 503", ...);         // consumeCode(which, "123456", {}) on a held row → rejects { status: 503, code: "CODE_NOT_CHECKED" }
  describe("sign-in with Telegram and a held SMS code", () => {
    // connectBuyer (as in auth.test.ts); Telegram code first, then "Send by SMS instead" → both rows live
    it("the Telegram code works without asking Twilio", ...);    // checkedCodes []
    it("the held SMS code works too", ...);
    it("a wrong guess counts on both", ...);                     // setHeldAnswer(false) → 401; both rows attempts 1
    it("a failed check counts a try on the Telegram code only", ...); // setHeldAnswer(error) → 503; telegram row attempts 1, sms row 0
  });
  ```
- [ ] **Step 2: Run them to see them fail.** Run `pnpm --filter @stroybazaar/auth-api test -- held-codes`. Expected: FAIL. Held rows answer 401 because nothing checks them.
- [ ] **Step 3: Implement** the otp.ts changes, the four routes, and the docs.
- [ ] **Step 4: Run the tests and typecheck.** Run `pnpm --filter @stroybazaar/auth-api test` and `pnpm --filter @stroybazaar/auth-api typecheck`. Expected: all pass, exit 0. Then run `pnpm api:types`; keep only `packages/api-client/src/generated/auth.ts` changes beyond line endings (`git checkout --` the rest).
- [ ] **Step 5: Commit.** Message: "auth-api: check codes Twilio Verify holds; 503 when they can't be checked".

### After the last task

- Whole branch: `pnpm -r --no-bail --workspace-concurrency=1 typecheck` (18 packages, exit 0) and `pnpm -r --no-bail --workspace-concurrency=1 test` (all pass). Run them in the foreground and send the output to a file in the job's tmp folder.
- Final review per superpowers:executing-plans.
- Report to the owner. Their setup:
  1. Create the Verify service.
  2. Put `TWILIO_VERIFY_SERVICE_SID` in `.env`.
  3. Let me migrate their local database, with their consent.
  4. Restart message-api and auth-api.
  5. Try "By SMS" to their verified number.
