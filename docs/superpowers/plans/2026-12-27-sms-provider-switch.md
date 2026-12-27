# SMS Provider Switch in admin-app Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admins switch the SMS provider (OsonSMS, Twilio, Telnyx) on admin-app's Messages page, effective with the next SMS, without editing `.env` or restarting.

**Architecture:** message-api builds every SMS provider whose settings are complete at start (`smsOptions`), stores the admins' choice in a one-row `SmsProviderChoice` table, and resolves the active provider per SMS (`activeSms`). `SMS_PROVIDER` stays the starting choice and the fallback. The delivery check asks every ready provider about its own rows.

**Tech Stack:** as the backup-providers plan: Express 5 + zod 4, Prisma 6 / Postgres 17, vitest + supertest, Next.js 16.

**Spec:** `docs/superpowers/specs/2026-12-27-sms-backup-providers-design.md`, section "Switch in the admin site". Builds on `docs/superpowers/plans/2026-12-27-sms-backup-providers.md` (done, same branch).

## Global Constraints

- Only `osonsms`, `twilio`, `telnyx` can be chosen; `console` is never offered. Only admins switch.
- A provider's missing settings are reported by **name only**, never a value.
- `SMS_PROVIDER` naming a provider whose settings are incomplete still stops message-api at start with the existing messages (`SMS_PROVIDER=<v> needs <all required>`, `TELNYX_FROM is a sender name: it needs TELNYX_MESSAGING_PROFILE_ID`). Any other incomplete provider does not.
- Switching must not touch `MessageSettings` (the prices card's "updated by" stays the prices').
- The migration is generated with `prisma migrate diff` from the previous schema, never `migrate dev`; applied locally with `db:deploy`.
- Keep each file's newline style. Restore generated files that differ only in line endings.
- Typecheck the touched packages after every task. The full checks go one package at a time: `pnpm -r --no-bail --workspace-concurrency=1 typecheck` and `pnpm -r --workspace-concurrency=1 test`.
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Commit by path. No push.

## Review Focus

1. The chosen provider's settings are removed from `.env` and message-api restarts: SMS falls back to `SMS_PROVIDER`'s provider with a warning; no crash, no failed codes (Task 2).
2. A half-filled backup in `.env` (say only `TWILIO_AUTH_TOKEN`) never stops message-api when `SMS_PROVIDER` is another provider (Task 1).
3. A switch leaves the prices card's `updatedAt` / `updatedBy` alone (Task 2).
4. One provider's balance call failing still lists every provider, with that balance null (Task 2).
5. After switching from Twilio back to OsonSMS, Twilio's earlier SMS still get their delivery reports (Task 3).

---

### Task 1: Every SMS provider is ready or says what it lacks

**Files:**
- Modify: `apps/message-api/src/providers/types.ts`, `apps/message-api/src/config.ts`
- Test: `apps/message-api/test/sms-options.test.ts` (new)

**Interfaces:**
- Produces, in `types.ts`: `SMS_PROVIDER_NAMES = ["osonsms", "twilio", "telnyx"] as const`, `type SmsProviderName`, `type SmsOption = { name: SmsProviderName; provider: SmsProvider | null; missing: string[] }`. `Providers` gains `smsOptions?: SmsOption[]` (in `SMS_PROVIDER_NAMES` order; `provider` null when `missing` is not empty).
- `readProviders(env, fetchImpl)` returns `smsOptions` too. `sms` is `SMS_PROVIDER`'s provider and the **same instance** as its option's `provider`. `console` stays `consoleSms`.

- [ ] **Step 1: Write the failing tests** in `test/sms-options.test.ts`. `options(p) = p.smsOptions!.map(o => ({ name: o.name, ready: o.provider !== null, missing: o.missing }))`.
  - "lists each SMS provider, ready or with the settings it lacks": env with complete OsonSMS and Twilio settings, `TELNYX_API_KEY` only, and `SMS_PROVIDER=osonsms`. `options` equals `[{ name: "osonsms", ready: true, missing: [] }, { name: "twilio", ready: true, missing: [] }, { name: "telnyx", ready: false, missing: ["TELNYX_FROM"] }]`, and `p.sms` is the osonsms option's `provider` (`toBe`).
  - "a half set-up provider doesn't stop message-api unless SMS_PROVIDER names it": complete OsonSMS settings, `SMS_PROVIDER=osonsms`, `TWILIO_AUTH_TOKEN: "secret-tw"` alone. It does not throw. Twilio's `missing` is `["TWILIO_ACCOUNT_SID", "TWILIO_FROM"]`. `JSON.stringify(options(p))` does not contain `"secret-tw"`.
  - "a Telnyx sender name without a profile id is not ready": `TELNYX_API_KEY`, `TELNYX_FROM: "StroyBazaar"` gives Telnyx's `missing` `["TELNYX_MESSAGING_PROFILE_ID"]`.
  - "starts on the console with every provider listed": `{}` gives `p.sms.name` `"console"` and three not-ready options, OsonSMS's `missing` being `["OSONSMS_LOGIN", "OSONSMS_TOKEN", "OSONSMS_SENDER"]`.

- [ ] **Step 2: Run them to see them fail**

Run: `cd apps/message-api && npx vitest run test/sms-options.test.ts`
Expected: FAIL. `smsOptions` is undefined; the half set-up case passes but the others fail.

- [ ] **Step 3: Implement**
  - In `config.ts`, one builder per provider returns `SmsOption`: the required names, then `missing` = the required ones that are empty, plus Telnyx's profile-id rule.
  - `smsProvider()` becomes: `console` → `consoleSms`; a name in `SMS_PROVIDER_NAMES` → its option's provider, else throw with the existing message (all required names, or the Telnyx sender-name message); anything else → `Unknown SMS_PROVIDER`.
  - Keep `settings()` if still used by email; otherwise fold it in.

- [ ] **Step 4: Run them to see them pass**

Run: `cd apps/message-api && npx tsc --noEmit && npx vitest run test/sms-options.test.ts test/osonsms.test.ts test/twilio.test.ts test/telnyx.test.ts`
Expected: PASS, including every existing config test.

- [ ] **Step 5: Commit**: `git add apps/message-api/src/providers/types.ts apps/message-api/src/config.ts apps/message-api/test/sms-options.test.ts`, message "message-api: every SMS provider is built when its settings are complete".

### Task 2: The admins' choice, used for every SMS

**Files:**
- Modify: `packages/db/prisma/schema.prisma` (new model); Create: `packages/db/prisma/migrations/20261227130000_sms_provider_choice/migration.sql`
- Create: `apps/message-api/src/sms-choice.ts`
- Modify: `apps/message-api/src/send.ts`, `apps/message-api/src/schemas.ts`, `apps/message-api/src/routes/admin.ts`
- Regenerate: `packages/api-client/src/generated/message.ts`
- Test: `apps/message-api/test/admin.test.ts`

**Interfaces:**
- Consumes: Task 1's `SmsOption`, `SMS_PROVIDER_NAMES`, `Providers.smsOptions`.
- Produces:
  - Model `SmsProviderChoice { id Int @id @default(1); provider String; changedAt DateTime @updatedAt; changedById String }`.
  - `sms-choice.ts`: `loadSmsChoice(): Promise<{ provider: string; changedAt: Date; changedById: string } | null>`, `saveSmsChoice(provider: SmsProviderName, adminId: string)`, `activeSms(providers: Providers, chosen: string | null | undefined): SmsProvider`. It returns the chosen ready option's provider, else `providers.sms`, warning `[sms] chosen provider <name> isn't ready; using <sms.name>` when a choice is set but not ready.
  - Overview gains `smsProviders: { active: string; options: { name; ready: boolean; missing: string[]; balance: { amount; currency } | null }[]; changedAt: string | null; changedBy: { id; name; phone } | null }`. The SMS channel's `provider`/`logOnly` and the top-level `balance` follow the active provider.
  - `PUT /admin/sms-provider`, body `SmsProviderRequest { provider: enum(SMS_PROVIDER_NAMES) }`, admin only. 200 with `SmsProviderChoice { active, changedAt, changedBy }`. 422 `PROVIDER_NOT_READY` "<Name> isn't set up: it needs A, B." when its option is missing or not ready. Logs `[admin] SMS provider switched to <name> by <adminId>`.

- [ ] **Step 1: Write the failing tests** in `admin.test.ts`, `describe("SMS provider switch")`. Its app has `sms: oson`, where `oson = { ...fakeSms, name: "osonsms", balance: async () => ({ amount: 125.5, currency: "TJS" }) }`, `twilio = { ...fakeSms, name: "twilio", balance: async () => ({ amount: 12.35, currency: "USD" }) }`, and `smsOptions` is `[osonsms → oson, twilio → twilio, telnyx → null with missing ["TELNYX_API_KEY", "TELNYX_FROM"]]`.
  - "lists each provider with its balance": overview `smsProviders` equals `{ active: "osonsms", options: [{ name: "osonsms", ready: true, missing: [], balance: { amount: 125.5, currency: "TJS" } }, { name: "twilio", ready: true, missing: [], balance: { amount: 12.35, currency: "USD" } }, { name: "telnyx", ready: false, missing: ["TELNYX_API_KEY", "TELNYX_FROM"], balance: null }], changedAt: null, changedBy: null }`. With twilio's balance throwing, its balance is null and the others are unchanged.
  - "switches SMS to another ready provider for the next SMS": `PUT /v1/admin/sms-provider { provider: "twilio" }` gives 200 `{ active: "twilio", changedBy: { id: admin.id, name: "Dilnoza" } }` and a `changedAt` string. Then `POST /v1/messages` logs provider `"twilio"`; the overview shows the SMS channel's provider `"twilio"` and `smsProviders.active` `"twilio"`. `GET /v1/admin/settings` still has `updatedAt: null, updatedBy: null`.
  - "refuses a provider that isn't set up, and names that can't be chosen": `telnyx` gives 422 `PROVIDER_NOT_READY` with a message containing `"TELNYX_API_KEY"`; `console` and `"nope"` give 422. After these, the overview's active is still `"osonsms"`.
  - "lets only admins switch": a buyer gets 403, no token gets 401.
  - "falls back to SMS_PROVIDER's provider when the chosen one is no longer ready": switch to twilio, then build a second app with the same `oson`, `sms: oson` and a twilio option with `provider: null, missing: ["TWILIO_FROM"]`. An SMS through it logs provider `"osonsms"`, and its overview says active `"osonsms"`.

- [ ] **Step 2: Run them to see them fail**

Run: `cd apps/message-api && npx vitest run test/admin.test.ts`
Expected: FAIL, 404 on `/admin/sms-provider` and no `smsProviders`.

- [ ] **Step 3: Implement**
  - The model with `///` comments, then the migration. Generate its SQL with `git show HEAD:packages/db/prisma/schema.prisma > <scratchpad>/old.prisma`, then `cd packages/db && npx prisma migrate diff --from-schema-datamodel <scratchpad>/old.prisma --to-schema-datamodel prisma/schema.prisma --script`, with a comment line on top.
  - `pnpm --filter @stroybazaar/db db:generate` (a locked engine DLL is the earlier ruling's case: check that the client's `index.d.ts` has the model), then `pnpm --filter @stroybazaar/db db:deploy`.
  - `sms-choice.ts`, `send.ts` (the SMS branch takes `activeSms(providers, (await loadSmsChoice())?.provider)`), schemas and the admin route.
  - Overview balances run in parallel; a failure is logged and gives null.
  - `pnpm api:types`, restoring files that only changed line endings.

- [ ] **Step 4: Run them to see them pass**

Run: `cd apps/message-api && npx tsc --noEmit && npx vitest run`
Expected: PASS (every message-api test).

- [ ] **Step 5: Commit**: the schema, the migration folder, `sms-choice.ts`, `send.ts`, `schemas.ts`, `routes/admin.ts`, `admin.test.ts`, `generated/message.ts`; message "message-api: admins choose the SMS provider; each SMS uses the choice".

### Task 3: Delivery reports from every ready provider

**Files:**
- Modify: `apps/message-api/src/sms-choice.ts` (add `smsProvidersOf`), `apps/message-api/src/delivery-check.ts`
- Test: `apps/message-api/test/delivery-check.test.ts`

**Interfaces:**
- Produces: `smsProvidersOf(providers: Providers): SmsProvider[]`, which is `providers.sms` plus every ready option's provider, one per name, in that order.

- [ ] **Step 1: Write the failing test** "asks every ready provider about its own SMS, after switching back too". The rows are `"o"` (provider `osonsms`, id `"1"`) and `"t"` (provider `twilio`, id `"2"`). The providers are `sms` = an `osonsms` fake recording `askedOson` and answering delivered, and `smsOptions` with that fake and a `twilio` fake recording `askedTwilio` and answering undelivered. Expect `askedOson` `["1"]`, `askedTwilio` `["2"]`, and statuses `o: "delivered", t: "undelivered"`.

- [ ] **Step 2: Run it to see it fail**

Run: `cd apps/message-api && npx vitest run test/delivery-check.test.ts`
Expected: FAIL, Twilio is never asked.

- [ ] **Step 3: Implement**: `checkSms` runs its current body once per provider of `smsProvidersOf(providers)` that has `status`, each with `provider: <its name>`. Update the top comment.

- [ ] **Step 4: Run it to see it pass**

Run: `cd apps/message-api && npx tsc --noEmit && npx vitest run test/delivery-check.test.ts`
Expected: PASS, including the earlier "after a switch" test.

- [ ] **Step 5: Commit**: `sms-choice.ts`, `delivery-check.ts`, `delivery-check.test.ts`; message "message-api: delivery reports from every ready SMS provider".

### Task 4: The SMS provider card on the Messages page

**Files:**
- Modify: `apps/admin-app/src/app/admin/messages/page.tsx`, `apps/admin-app/src/lib/actions.ts`, `apps/admin-app/src/lib/dictionaries.ts`

**Interfaces:**
- Consumes: Task 2's overview `smsProviders` and `PUT /admin/sms-provider`.
- Produces: `switchSmsProvider(_prev: ActionState, form: FormData): Promise<ActionState>`, which sends `form.provider` and revalidates `/admin/messages` and `/admin/settings`.

- [ ] **Step 1: Implement**
  - `page.tsx`:
    - The "SMS balance" card leaves the overview grid. Below the grid, when `smsProviders.options` is not empty, a full-width card holds an `ActionForm` for `switchSmsProvider`.
    - The form lists one radio per option: `name="provider"`, `value={o.name}`, `disabled={!o.ready}`, `defaultChecked={o.name === active}`. Each label shows `t(\`provider.${o.name}\`)`, an "In use" badge on the active one, and one line: ready → "Ready · " plus `money(balance.amount, balance.currency)` or `messages.balanceUnknown`; not ready → `messages.providerMissing` with `{ names: o.missing.join(", ") }`.
    - Then the Switch submit button, and `messages.switched` when `changedBy` is set.
  - `actions.ts`: `switchSmsProvider`, its `provider` narrowed to `MessageApi["SmsProviderRequest"]["provider"]`.
  - Dictionaries, en / ru / tj:
    - `messages.smsProvider`: "SMS provider" / "SMS-провайдер" / "Провайдери SMS".
    - `messages.smsProviderIntro`: "Which provider sends SMS, codes included. A switch takes effect with the next SMS. Passwords and keys stay in the server's settings." / "Какой провайдер отправляет SMS, в том числе коды. Переключение действует со следующего SMS. Пароли и ключи остаются в настройках сервера." / "Кадом провайдер SMS-ро, аз ҷумла рамзҳоро мефиристад. Иваз аз SMS-и навбатӣ амал мекунад. Паролҳо ва калидҳо дар танзимоти сервер мемонанд."
    - `messages.providerActive`: "In use" / "Используется" / "Истифода мешавад".
    - `messages.providerReady`: "Ready" / "Готов" / "Омода".
    - `messages.providerMissing`: "Not set up: needs {names}" / "Не настроен: нужны {names}" / "Танзим нашудааст: {names} лозим аст".
    - `messages.switch`: "Switch" / "Переключить" / "Иваз кардан".
    - `messages.switched`: "Switched to {name} by {who}, {when}" / "Переключил на {name}: {who}, {when}" / "Ба {name} иваз кард: {who}, {when}".
    - `provider.osonsms` / `provider.twilio` / `provider.telnyx`: "OsonSMS" / "Twilio" / "Telnyx" in every language.
    - Remove `messages.balance`, which is no longer used.

- [ ] **Step 2: Verify**

Run: `pnpm --filter @stroybazaar/admin-app typecheck`
Expected: clean. If local admin-app (3001) and message-api (4005) dev servers are already running with the new code and an admin session can be had without the production password, screenshot `/admin/messages`; otherwise say it was not rendered.

- [ ] **Step 3: Commit**: the three admin-app files; message "admin-app: switch the SMS provider on the Messages page".

### Task 5: Docs, and the whole branch

**Files:**
- Modify: `deploy/README.md` (backup section), `docs/development.md` (`SMS_PROVIDER` row)

- [ ] **Step 1: Docs**
  - In `deploy/README.md`, switching now happens on the Messages page's SMS provider card, effective with the next SMS. `.env` still holds each provider's settings; after adding them, run `docker compose -f compose.prod.yaml up -d` once, and the card shows the provider as ready or names what it lacks. `SMS_PROVIDER` is the starting choice, and the fallback if the chosen provider's settings are removed.
  - Keep the dry run (switch on the card, send a test, switch back) and the price advice. Drop the "edit `.env` and restart to switch" steps.
  - `docs/development.md`: the same, in one sentence.

- [ ] **Step 2: Verify the whole branch**

Run: `pnpm -r --no-bail --workspace-concurrency=1 typecheck` and `pnpm -r --workspace-concurrency=1 test`
Expected: every package clean; every test passes. message-api's count grows; the others stay as before (shared 37, api-client 26, supplier-mobile 63, admin-api 48, api 149, auth-api 74, media-api 17, supplier-api 55).

- [ ] **Step 3: Commit**: `deploy/README.md`, `docs/development.md`, the spec and this plan; message "SMS provider switch: docs".
