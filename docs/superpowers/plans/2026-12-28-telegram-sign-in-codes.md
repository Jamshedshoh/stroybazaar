# Sign-in codes in Telegram — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A person can connect Telegram on their profile, and from then on every phone + password sign-in asks for a code that the StroyBazaar bot sends to Telegram, with SMS as the fallback.

**Architecture:** The database gets a connection per account and one-time link tokens. message-api gets a `telegram` channel that sends through the Bot API. auth-api makes link tokens, reports and removes the connection, and routes the sign-in code to Telegram or SMS. help-api's bot turns `/start <token>` into a connection. The five sign-in screens learn the Telegram code step, and the five profile/settings pages get a Telegram section.

**Tech Stack:** Prisma 6.19 on Postgres; Express + zod services (`@stroybazaar/server` ApiRouter); node-telegram-bot-api 2.5.1 in help-api; Next.js 16 server actions; Expo apps with @tanstack/react-query 5; vitest + supertest.

**Spec:** `docs/superpowers/specs/2026-12-28-telegram-sign-in-codes-design.md`

## Global Constraints

- Never print, log, commit or return the bot token, service keys or any code in clear text. Report missing settings by name only.
- Prisma: write the migration SQL with `prisma migrate diff --from-schema-datamodel <old> --to-schema-datamodel <new> --script`, apply it with `prisma migrate deploy`. Never `migrate dev`, `migrate reset` or `prisma format`.
- Codes: 6 digits, valid 300 s (`OTP_TTL_SECONDS`), at most 3 per target, way and purpose per 10 minutes, 5 tries each, as today.
- Link tokens: valid 600 s, used once, only their SHA-256 hash stored. They're 32 characters of base64url (Telegram's start payload allows 64 characters of `A-Za-z0-9_-`).
- The code text stays `StroyBazaar code: <code>` on both ways.
- A Telegram code never sets `phoneVerifiedAt`.
- Every new text in English, Russian and Tajik. supplier-app's new keys are copied to supplier-mobile's dictionaries (its parity test).
- Files use CRLF (git autocrlf): edit without changing line endings; no reformatting of whole files (no Prettier config).
- The owner's dev servers may be running from this folder; don't stop them, and ask before using them.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. A connected person is never signed in without a code. If Telegram refuses, an SMS goes. If SMS also fails, the answer is 503 `CODE_NOT_SENT`, never a session. (Task 4 test "Telegram and SMS both failing: 503, no session".)
2. A link connects only the account that made it, once. Two presses of the same link, or two chats racing with it, connect one chat; an expired link connects nothing. (Task 5 tests "a link works once, even pressed twice" and "an expired link connects nothing".)
3. No code in clear text: message-api's log masks Telegram codes, and auth-api's and the bot's console lines never print one. (Task 2 test "a Telegram code is logged masked, free, by provider telegram".)
4. People without Telegram sign in exactly as today. (Task 4: every existing `login-code.test.ts` and `password.test.ts` test passes unchanged.)
5. The sign-in that proves a never-verified phone goes by SMS even when connected, and a Telegram code leaves the phone unverified. (Task 4 tests "the sign-in that proves a phone goes by SMS even when connected" and "a Telegram code signs in and leaves the phone unverified".)

---

### Task 1: Database

**Files:**
- Modify: `packages/db/prisma/schema.prisma` (enums `OtpChannel`, `MessageChannel`; model `User`; two new models)
- Create: `packages/db/prisma/migrations/20261228120000_telegram_sign_in/migration.sql`
- Modify: `packages/shared/src/messages.ts` (`MESSAGE_PURPOSES`)

**Interfaces:**
- Produces:
  - `OtpChannel` and `MessageChannel` each gain `telegram`.
  - `model TelegramSignIn { id; userId @unique (cascade); chatId String; name String; language Language; connectedAt DateTime @default(now()); @@index([chatId]) }`.
  - `model TelegramLinkToken { id; tokenHash String @unique; userId (cascade); language Language; expiresAt DateTime; usedAt DateTime?; createdAt DateTime @default(now()); @@index([userId, createdAt]) }`.
  - `User.telegramSignIn TelegramSignIn?`, `User.telegramLinkTokens TelegramLinkToken[]`.
  - `MESSAGE_PURPOSES` gains `"telegram_notice"`.

- [ ] **Step 1: Edit the schema and purposes** as above, with `///` comments in the file's style.
- [ ] **Step 2: Write the migration** with `migrate diff` from `git show HEAD:packages/db/prisma/schema.prisma` to the new schema, into the folder above.
- [ ] **Step 3: Apply and generate**

Run: `pnpm --filter @stroybazaar/db exec prisma migrate deploy` on the test schema (`DATABASE_URL` with `schema=test`), then `pnpm db:generate`.
Expected: "1 migration applied"; the client generates. If Windows locks the engine file because the owner's dev servers hold it, stop and ask.

- [ ] **Step 4: Typecheck and test**

Run: `pnpm -r --no-bail --workspace-concurrency=1 typecheck && pnpm --filter @stroybazaar/shared test`
Expected: no errors. Exhaustive `Record<MessageChannel, …>` maps that break get a `telegram` entry; admin-app's Messages page names it "Telegram" in en/ru/tj.

- [ ] **Step 5: Commit** — "Telegram sign-in codes: database".

### Task 2: message-api's Telegram channel

**Files:**
- Create: `apps/message-api/src/providers/telegram.ts`, `apps/message-api/test/telegram.test.ts`
- Modify: `apps/message-api/src/providers/types.ts`, `config.ts`, `schemas.ts`, `send.ts`; `apps/message-api/test/messages.test.ts`; `deploy/compose.prod.yaml` (message-api env), `deploy/README.md`, `.env.example`

**Interfaces:**
- Consumes: `MessageChannel.telegram`, `"telegram_notice"` (Task 1).
- Produces:
  - `interface TelegramProvider { name: "telegram"; send(m: { id: string; chatId: string; text: string }): Promise<SendResult> }`; `Providers.telegram: TelegramProvider`.
  - `telegramProvider(token: string, fetchImpl?: typeof fetch, apiUrl?: string): TelegramProvider`. It POSTs JSON `{ chat_id, text }` to `${apiUrl ?? "https://api.telegram.org"}/bot<token>/sendMessage` and returns `{ providerMessageId: String(message_id), parts: 1 }`.
  - Its errors:
    - Telegram 403 → `ProviderError("TELEGRAM_BLOCKED", description, false)`;
    - other 4xx → `ProviderError("TELEGRAM_REFUSED", …, false)`;
    - 429 and 5xx → `ProviderError("TELEGRAM_UNAVAILABLE", …, true)`.
  - `notConfiguredTelegram`: every send throws `ProviderError("NOT_CONFIGURED", "TELEGRAM_BOT_TOKEN is not set.", false)`.
  - `readProviders` builds it from `TELEGRAM_BOT_TOKEN` and the optional `TELEGRAM_API_URL`, which the browser check in Task 7 points at a local fake.
  - `POST /v1/messages` accepts `{ channel: "telegram", to: { chatId: string /^-?\d{1,20}$/ }, purpose, text (1..1000), confidential?, userId? }`. It records a row (`recipient` = chat id, `provider` = "telegram", cost 0) and answers like SMS. The `Channel` enum includes `"telegram"`.

- [ ] **Step 1: Write the failing tests**
  - `telegram.test.ts` with a fake fetch:
    - "sends to the chat with the bot token"
    - "a blocked bot is not retried" (403 → `TELEGRAM_BLOCKED`, `retriable` false)
    - "a busy Telegram may be retried" (429 → retriable)
  - `messages.test.ts`:
    - "a Telegram code is logged masked, free, by provider telegram": the stored text is `StroyBazaar code: ••••`, cost 0, status sent.
    - "no bot token: 502 NOT_SENT, not retriable".
- [ ] **Step 2: Run them and watch them fail** — `pnpm --filter @stroybazaar/message-api test` — Expected: the new tests fail (no provider, 400 for the unknown channel).
- [ ] **Step 3: Implement** the provider, the types, the config, the schema and the `send.ts` branch, following the SMS branch. Wire it in compose.prod.yaml as `TELEGRAM_BOT_TOKEN: ${TELEGRAM_BOT_TOKEN:-}` for message-api, and add one line each to the README and `.env.example`.
- [ ] **Step 4: Run them and watch them pass** — same command — Expected: all message-api tests pass.
- [ ] **Step 5: Commit** — "message-api: a Telegram channel".

### Task 3: auth-api's connection routes

**Files:**
- Create: `packages/server/src/telegram-link.ts` (exported from the package index), `apps/auth-api/src/telegram.ts`, `apps/auth-api/src/routes/telegram.ts`, `apps/auth-api/test/telegram.test.ts`
- Modify: `apps/auth-api/src/message-api.ts`, `app.ts`, `schemas.ts`; `apps/auth-api/test/helpers.ts`; `deploy/compose.prod.yaml` (auth-api env), `deploy/README.md`, `.env.example`

**Interfaces:**
- Consumes: the Task 1 models; the Task 2 `telegram` channel.
- Produces:
  - `telegramLinkHash(token: string): string` (SHA-256 hex) and `newTelegramLinkToken(): string` (32 base64url characters) in `@stroybazaar/server`.
  - `interface TelegramSender { send(chatId: string, text: string, meta: CodeMeta & { confidential?: boolean }): Promise<void> }`.
    - `createMessageApiSenders` returns `{ sms, telegram }`; codes are sent confidential, notices not.
    - `notConfiguredSenders` fails both.
    - `consoleTelegramSender` covers local development without message-api.
  - `AppOptions.telegram?: TelegramSender` and `AppOptions.telegramBotUsername?: string | null` (from `TELEGRAM_BOT_USERNAME`; empty means off).
  - Routes, all `access: "authenticated"`:
    - `GET /auth/telegram` → `TelegramStatus { available: boolean; connected: boolean; name: string | null; connectedAt: string | null }`.
    - `POST /auth/telegram/link`, body `{ language: "en" | "ru" | "tj" }`, → `TelegramLink { url: "https://t.me/<username>?start=<token>"; expiresIn: 600 }`. Without a username: 503 `TELEGRAM_OFF`. More than 5 links per account in 10 minutes: 429 `TOO_MANY_LINKS`.
    - `POST /auth/telegram/disconnect` → `TelegramStatus`. It deletes the connection, then sends the chat the disconnected notice in the connection's language: purpose `telegram_notice`, best effort, a failure is only logged.
  - Test helpers: `sentTelegram: { chatId; message; meta }[]`, `captureTelegram` with `failNextTelegram(error)`, and the app built with `telegramBotUsername: "sb_test_bot"`.

- [ ] **Step 1: Write the failing tests** in `telegram.test.ts`:
  - "signed out: 401"
  - "status: available, not connected"
  - "status: unavailable without a bot username" (a second app with `telegramBotUsername: null`)
  - "a link is a t.me URL with a one-time token, and only its hash is stored"
  - "no link without a bot username: 503 TELEGRAM_OFF"
  - "at most 5 links per 10 minutes: 429"
  - "status shows the connected name and date" (seeded row)
  - "disconnect removes the connection and tells the chat in its language"
- [ ] **Step 2: Run them and watch them fail** — `pnpm --filter @stroybazaar/auth-api test -- telegram` — Expected: 404s and missing helpers.
- [ ] **Step 3: Implement** the helpers, the senders, the options and the routes. Add `TELEGRAM_BOT_USERNAME: ${TELEGRAM_BOT_USERNAME:-}` to auth-api in compose.prod.yaml, plus README lines saying it stays empty until real SMS is live.
- [ ] **Step 4: Run all auth-api tests** — `pnpm --filter @stroybazaar/auth-api test` — Expected: all pass.
- [ ] **Step 5: Commit** — "auth-api: connect and disconnect Telegram".

### Task 4: auth-api's sign-in with Telegram codes

**Files:**
- Modify: `apps/auth-api/src/routes/password.ts`, `otp.ts`, `schemas.ts`; `apps/auth-api/test/login-code.test.ts`

**Interfaces:**
- Consumes: `TelegramSender`, `TelegramSignIn` (Tasks 1 and 3).
- Produces:
  - `CodeRequired` and `LoginCodeResent` gain `channel: "sms" | "telegram"`; `to` stays the masked phone.
  - `LoginCodeResend` gains `channel?: "sms"`, which is "Send by SMS instead".
  - `consumeAnyCode(candidates: CodeFor[], code: string): Promise<CodeFor>` in `otp.ts`. It uses up whichever live candidate matches. A wrong code counts a try against every live candidate. With no match it throws `OTP_INVALID`.
- Rules (spec "How → auth-api"):
  - A code is needed when the sign-in switch is on, when the account is connected, or to prove a never-verified phone (sign-up switch on).
  - The proving sign-in goes by SMS. Otherwise a connected account gets Telegram (target = chat id, channel `telegram`, purpose `login`).
  - If Telegram delivery fails, an SMS is issued and sent, and the answer says `sms`.
  - A resend without `channel` routes the same way.
  - Verify accepts a live login code of either way. Only an SMS code marks the phone verified.

- [ ] **Step 1: Write the failing tests** in a new `describe("Telegram codes")`:
  - "connected, both switches off: the code goes to Telegram, not SMS"
  - "a Telegram code signs in and leaves the phone unverified"
  - "the sign-in that proves a phone goes by SMS even when connected"
  - "Telegram refuses: the code goes by SMS instead"
  - "Telegram and SMS both failing: 503, no session"
  - "Send by SMS instead: an SMS code, and both codes work"
  - "a resend without a way tries Telegram again"
  - "a wrong code counts against both live codes"
- [ ] **Step 2: Run them and watch them fail** — `pnpm --filter @stroybazaar/auth-api test -- login-code` — Expected: the new tests fail; the existing ones pass.
- [ ] **Step 3: Implement** the routing in `password.ts` (a `sendLoginCode` that returns the way used) and `consumeAnyCode`.
- [ ] **Step 4: Run all auth-api tests** — Expected: all pass, the existing ones unchanged.
- [ ] **Step 5: Commit** — "auth-api: sign-in codes go to Telegram when connected".

### Task 5: The bot connects a chat

**Files:**
- Modify: `apps/help-api/src/bot/index.ts`, `apps/help-api/src/bot/texts.ts`, `apps/help-api/test/bot.test.ts`

**Interfaces:**
- Consumes: `telegramLinkHash` (Task 3); `TelegramLinkToken` and `TelegramSignIn` (Task 1).
- Produces:
  - `/start <payload>` with a payload goes to `onSignInLink`; a plain `/start` behaves as today.
  - `onSignInLink` claims the token with `updateMany({ where: { tokenHash, usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } })`; a count of 0 means used or expired.
  - It upserts the account's `TelegramSignIn` with this chat, the sender's name (or @username) and the token's language. If the account's previous connection was another chat, it sends that chat the moved notice.
  - It answers in the token's language without creating or changing the help conversation (no `contactOf`, no language or audience questions).
  - New texts: `signInConnected`, `signInLinkUsed`, `signInLinkExpired`, `signInMoved`.

- [ ] **Step 1: Write the failing tests** in `describe("sign-in link")`:
  - "a link connects this chat to the account, answers in the link's language, and asks no help questions"
  - "an expired link connects nothing"
  - "a link works once, even pressed twice"
  - "connecting from another chat replaces the old one and tells it"
  - "a plain /start still asks the language"
- [ ] **Step 2: Run them and watch them fail** — `pnpm --filter @stroybazaar/help-api test -- bot` — Expected: the new tests fail.
- [ ] **Step 3: Implement** the handler and the texts.
- [ ] **Step 4: Run all help-api tests** — Expected: all pass.
- [ ] **Step 5: Commit** — "Help bot: connect a chat for sign-in codes".

### Task 6: The code step on all five sign-in screens

**Files:**
- Modify:
  - `packages/api-client/src/generated/auth.ts` (via `pnpm api:types`), `packages/api-client/src/sign-in.ts`, `sign-in.test.ts`;
  - `packages/ui/src/sign-in.tsx`; the three websites' `src/lib/dictionaries.ts`;
  - `apps/mobile-app/src/api/client.ts`, `components/SignIn.tsx`, `i18n/translations.ts`;
  - `apps/supplier-mobile/src/api/client.ts`, `client.test.ts`, `screens/SignInScreen.tsx`, `i18n/dictionaries.ts`

**Interfaces:**
- Consumes: `CodeRequired.channel`, `LoginCodeResend.channel` (Task 4).
- Produces:
  - `SignInState.codeChannel?: "sms" | "telegram"`, carried in the form like `sentTo`.
  - A new intent `loginSms` resends with `{ channel: "sms" }` and moves the step to SMS.
  - The text keys:
    - websites: `login.codeSentTelegram`, `login.sendSmsInstead`;
    - mobile-app: `auth.codeSentTelegram`, `auth.sendSmsInstead`;
    - supplier-mobile: `login.codeSentTelegram`, `login.sendSmsInstead`.
  - supplier-mobile's `auth.resendLoginCode(challengeToken, channel?)`.

- [ ] **Step 1: Write the failing tests**
  - `sign-in.test.ts`:
    - "a Telegram code step says so"
    - "Send by SMS instead asks for an SMS and moves the step to SMS"
  - supplier-mobile `client.test.ts`: "resendLoginCode can ask for an SMS".
- [ ] **Step 2: Run them and watch them fail** — `pnpm --filter @stroybazaar/api-client test && pnpm --filter supplier-mobile test` — Expected: the new tests fail.
- [ ] **Step 3: Implement**
  - Regenerate the types.
  - The state machine.
  - `sign-in.tsx`: the code step text by `codeChannel`, and a "Send by SMS instead" button only for Telegram.
  - The two apps' code steps.
  - The texts in en, ru and tj.
- [ ] **Step 4: Run tests and typechecks** — `pnpm --filter @stroybazaar/api-client test && pnpm --filter supplier-mobile test && pnpm -r --no-bail --workspace-concurrency=1 typecheck` — Expected: all pass.
- [ ] **Step 5: Commit** — "Sign-in: the Telegram code step and Send by SMS instead".

### Task 7: The Telegram section on the three websites

**Files:**
- Create: `packages/shared/src/telegram-connect.ts` and its test; `packages/ui/src/telegram-section.tsx` (exported)
- Modify:
  - buyer site: `apps/app/src/app/account/page.tsx`, `src/lib/actions.ts`, `src/lib/dictionaries.ts`;
  - supplier site: `apps/supplier-app/src/app/(dashboard)/settings/page.tsx`, `src/lib/actions.ts`, `src/lib/dictionaries.ts`;
  - admin site: `apps/admin-app/src/app/admin/settings/page.tsx`, `src/lib/actions.ts`, `src/lib/dictionaries.ts` (plus the switch's description);
  - `apps/supplier-mobile/src/i18n/dictionaries.ts` (parity copies).

**Interfaces:**
- Consumes: the Task 3 routes (through regenerated types).
- Produces:
  - `waitForConnection(o: { intervalMs: number; timeoutMs: number; check: () => Promise<boolean>; onConnected: () => void; onTimeout: () => void }): { stop(): void }`. It checks every `intervalMs`, never two at once; a failed check keeps waiting; it stops on connection or timeout.
  - `TelegramSection({ status, link, check, disconnect, locale, labels })`, a client piece. Its states are unavailable, not connected, waiting and connected (name and date), with Disconnect behind a confirmation.
    - Connect opens a new tab within the click and points it at the link once the action returns. If the tab was blocked, the waiting state shows an "Open Telegram" link.
    - It waits 3 s between checks, for up to 10 minutes.
  - Per site, server actions `telegramStatus()`, `telegramLink()` (with the site's locale) and `telegramDisconnect()`, calling auth-api with the session token.

- [ ] **Step 1: Write the failing tests** for `waitForConnection`:
  - "checks every 3 seconds until connected"
  - "gives up after 10 minutes"
  - "a failed check keeps waiting"
  - "stop ends the checks"
- [ ] **Step 2: Run them and watch them fail** — `pnpm --filter @stroybazaar/shared test` — Expected: the module is missing.
- [ ] **Step 3: Implement** the helper, the piece, the actions, the three pages and the texts.
- [ ] **Step 4: Run tests and typechecks** — shared, supplier-mobile tests, and every typecheck — Expected: all pass.
- [ ] **Step 5: Browser check.** Use my own servers on the test schema, or ask first if the owner's dev servers hold the ports. The outside pieces are stood in:
  - message-api's `TELEGRAM_API_URL` points at a local fake that records messages;
  - pressing Start is done by posting the bot's update, or by the bot handler's own test.

  On the buyer site, supplier site and admin site:
  - the section shows "not available" without a username;
  - Connect gives a t.me link and then waits;
  - after Start, it shows connected without a reload;
  - signing out and in asks for the Telegram code, which works;
  - "Send by SMS instead" texts one;
  - Disconnect returns the section to "not connected", and the next sign-in has no code;
  - no hydration warnings.
- [ ] **Step 6: Commit** — "Websites: connect Telegram for sign-in codes".

### Task 8: The Telegram section in the two apps

**Files:**
- Create: `apps/mobile-app/src/components/TelegramCard.tsx`, `apps/supplier-mobile/src/components/TelegramCard.tsx`
- Modify: `apps/mobile-app/src/api/client.ts`, `screens/ProfileScreen.tsx`, `i18n/translations.ts`; `apps/supplier-mobile/src/api/client.ts`, `client.test.ts`, `screens/SettingsScreen.tsx`, `i18n/dictionaries.ts`

**Interfaces:**
- Consumes: the Task 3 routes.
- Produces:
  - Client calls `telegramStatus()`, `telegramLink(language)` and `telegramDisconnect()` in both apps.
  - Each `TelegramCard` has the same states as the web piece. It opens the link with `Linking.openURL` and, while waiting, refetches the status every 3 s (react-query `refetchInterval`) for up to 10 minutes.

- [ ] **Step 1: Write the failing test** — supplier-mobile `client.test.ts`: "telegramLink sends the app's language and returns the link".
- [ ] **Step 2: Run it and watch it fail** — `pnpm --filter supplier-mobile test`.
- [ ] **Step 3: Implement** the client calls, both cards, the screens and the texts.
- [ ] **Step 4: Typecheck and test** — `pnpm --filter mobile-app typecheck && pnpm --filter supplier-mobile typecheck && pnpm --filter supplier-mobile test` — Expected: no errors; tests pass. Not run on a phone.
- [ ] **Step 5: Commit** — "Apps: connect Telegram for sign-in codes".

## Finish

- Run every package's typecheck and tests, then the whole-branch review, then one fix pass. Pushing, merging and deploying stay the owner's call.
- The release steps, which are the owner's: a real SMS provider in production, the bot token for help-api and message-api, then the bot's username for auth-api.
