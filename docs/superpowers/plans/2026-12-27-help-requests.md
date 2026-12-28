# Help requests Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One inbox on the admin site for requests from a Telegram bot, the buyer and supplier websites and the two apps, with replies going back the way each request came in.

**Architecture:** A new service, `apps/help-api` (port 4006), built like `apps/message-api`: Express 5 with the shared `ApiRouter`, the shared Postgres through `@stroybazaar/db`, the same sign-in tokens. It holds the request tables' routes for people and admins, and the Telegram bot (`node-telegram-bot-api` 2.5.1) on a webhook at `/telegram`. Replies to website and app requests push through message-api; replies to Telegram requests go out through the bot.

**Tech Stack:** pnpm + turbo, Prisma 6 / Postgres, Express 5 + zod 4 (`@stroybazaar/server`), vitest + supertest, Next.js 16 (admin-app, app, supplier-app), Expo (mobile-app, supplier-mobile), `node-telegram-bot-api` 2.5.1.

**Spec:** `docs/superpowers/specs/2026-12-27-help-requests-design.md`

## Global Constraints

- `node-telegram-bot-api` pinned to exactly `2.5.1` (no caret). Its API is version 2's: `new Bot(token, { fetch, apiRoot })`, `bot.command`, `bot.on("message" | "callback_query")`, `ctx.reply({ text, reply_markup })`, `ctx.answerCallbackQuery()`, `InlineKeyboardBuilder().text(label, data).row().build()`, `ReplyKeyboardBuilder().requestContact(label).build({ resize_keyboard: true, one_time_keyboard: true })`, `registerExpressWebhook(bot, app, { path, secretToken })`, `bot.api.setWebhook({ url, secret_token })`, `bot.api.sendMessage({ chat_id, text })`, `bot.startPolling()`, `bot.handleUpdate(update)`, errors `TelegramApiError { errorCode, description }`.
- help-api: port `4006`, host `help-api.<BASE_DOMAIN>`, routes under `/v1`, `/health` answers `{ status: "ok", service: "help-api" }`.
- Text of every request and message: trimmed, 1–4000 characters. At most 10 new requests per account, and per Telegram chat, in any 24 hours; the 11th answers 429 `TOO_MANY_REQUESTS`.
- Values: topics `order | account | products | other`; statuses `new | open | waiting | closed`; sources `telegram | website | app`; authors `person | admin`. Message purpose `help_reply`.
- Status rules: created → `new`; a person's message turns `waiting` or `closed` into `open`, leaves `new` and `open`; an admin's reply sets the status the admin chose, `waiting` by default.
- Every text people or admins read exists in en, ru and tj.
- `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET` and `MESSAGE_API_KEY` are never logged, returned, committed or printed; errors name settings, never values.
- Line endings: edit existing files with the plan workspace's `edit.py` (asserts the match count, keeps CRLF/LF). Never run `prisma format` or `prisma migrate dev`; make migrations with `prisma migrate diff` and apply them with `pnpm --filter @stroybazaar/db db:deploy`.
- After `pnpm api:types`, restore generated clients that only changed line endings (`git checkout -- packages/api-client/src/generated/<name>.ts`).
- Commit by path on branch `help-requests`, one or more commits per task, messages ending with the Co-Authored-By line.

## Review Focus

1. Two Telegram messages from a chat with no open request arriving at the same moment: one request, not two (Task 4 test "two messages at once open one request").
2. An admin replies to someone who blocked the bot: the reply is saved, and the admin sees that it wasn't delivered (Task 3 test "a blocked bot is marked on the message").
3. A Telegram user shares someone else's contact card: it must not link the chat to that account (Task 4 test "someone else's contact is refused").
4. A staff member removed from a supplier: they no longer see its requests (Task 2 test "a removed staff member loses the supplier's requests").
5. help-api down or unreachable: the websites' Help pages still show the FAQs and links, with the requests block showing an error (Task 6, checked by rendering `/help` with help-api stopped).

---

### Task 1: Tables and shared helpers

**Files:**
- Modify: `packages/db/prisma/schema.prisma` (enums and models below; back-relations on `User`, `Supplier`, `Order`)
- Create: `packages/db/prisma/migrations/20261227170000_help_requests/migration.sql`
- Create: `packages/shared/src/help-requests.ts`, `packages/shared/src/help-requests.test.ts`
- Modify: `packages/shared/src/index.ts`, `packages/shared/src/messages.ts` (add `"help_reply"`), `apps/admin-app/src/lib/dictionaries.ts` (`purpose.help_reply`: "Help reply" / "Ответ на обращение" / "Ҷавоб ба дархост")

**Interfaces:**
- Produces (Prisma): enums `HelpTopic`, `HelpRequestStatus`, `HelpRequestSource`, `HelpAuthor`; models
  - `HelpRequest { id cuid, number Int @unique @default(autoincrement()), audience HelpAudience, topic, status @default(new), source, userId?, supplierId?, orderId?, telegramContactId?, assigneeId?, personSeenAt?, lastMessageAt @default(now()), createdAt, updatedAt, messages }`, relations `onDelete: SetNull` (named `"HelpRequestPerson"` and `"HelpRequestAssignee"` on `User`); indexes `[status, lastMessageAt]`, `[userId, lastMessageAt]`, `[supplierId, lastMessageAt]`, `[telegramContactId, createdAt]`.
  - `HelpRequestMessage { id, requestId → HelpRequest onDelete Cascade, author HelpAuthor, authorId? → User ("HelpMessageAuthor", SetNull), text, deliveryError?, createdAt; @@index([requestId, createdAt]) }`.
  - `TelegramContact { id, chatId String @unique, name, username?, language Language?, audience HelpAudience?, phone?, userId? → User (SetNull), blockedAt?, createdAt, updatedAt, requests; @@index([userId]) }`.
  - `TelegramUpdate { updateId BigInt @id, createdAt @default(now()); @@index([createdAt]) }`.
- Produces (`@stroybazaar/shared`): `HELP_TOPICS`, `HELP_REQUEST_STATUSES`, `HELP_REQUEST_SOURCES` (as const tuples) and their types; `HELP_TEXT_MAX = 4000`; `HELP_DAILY_NEW_LIMIT = 10`; `maskPhone(phone: string): string`; `normalizeTelegramPhone(raw: string): string | null`; `statusAfterPersonMessage(status: HelpRequestStatus): HelpRequestStatus`.

- [ ] **Step 1: Write the failing tests** in `packages/shared/src/help-requests.test.ts`:

```ts
it("masks all but the country code and the last four digits", () => {
  expect(maskPhone("+992925550101")).toBe("+992 ••• 0101");
});
it("normalises the phone Telegram shares, with or without the plus", () => {
  expect(normalizeTelegramPhone("992925550101")).toBe("+992925550101");
  expect(normalizeTelegramPhone("+992 92 555-01-01")).toBe("+992925550101");
  expect(normalizeTelegramPhone("12")).toBeNull();
  expect(normalizeTelegramPhone("not a phone")).toBeNull();
});
it("reopens a waiting or closed request when the person writes", () => {
  expect(statusAfterPersonMessage("waiting")).toBe("open");
  expect(statusAfterPersonMessage("closed")).toBe("open");
  expect(statusAfterPersonMessage("new")).toBe("new");
  expect(statusAfterPersonMessage("open")).toBe("open");
});
it("has the topics, statuses, sources and limits the spec names", () => {
  expect(HELP_TOPICS).toEqual(["order", "account", "products", "other"]);
  expect(HELP_REQUEST_STATUSES).toEqual(["new", "open", "waiting", "closed"]);
  expect(HELP_REQUEST_SOURCES).toEqual(["telegram", "website", "app"]);
  expect([HELP_TEXT_MAX, HELP_DAILY_NEW_LIMIT]).toEqual([4000, 10]);
});
```

- [ ] **Step 2: Run it** — `cd packages/shared && npx vitest run src/help-requests.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `packages/shared/src/help-requests.ts` and export it from the index; add `"help_reply"` to `MESSAGE_PURPOSES` and the admin label in en/ru/tj. `normalizeTelegramPhone` keeps digits only, requires 8–15 of them, and prefixes `+`.
- [ ] **Step 4: Run it** — same command. Expected: PASS (4 tests).
- [ ] **Step 5: Schema and migration.** Add the enums and models; copy the old schema to the workspace first, then `cd packages/db && npx prisma migrate diff --from-schema-datamodel <old copy> --to-schema-datamodel prisma/schema.prisma --script 2>/dev/null > prisma/migrations/20261227170000_help_requests/migration.sql`; apply with `pnpm --filter @stroybazaar/db db:deploy`; `pnpm --filter @stroybazaar/db db:generate` (EPERM on the engine DLL is expected while dev servers run: the types are written; delete only this run's new `.tmp` file). Expected: the migration creates 4 enums, 4 tables, the indexes and foreign keys, and nothing else.
- [ ] **Step 6: Typecheck** — `pnpm --filter @stroybazaar/shared typecheck && pnpm --filter @stroybazaar/db typecheck && pnpm --filter admin-app typecheck`. Expected: clean.
- [ ] **Step 7: Commit** the schema, migration, shared files and dictionary.

### Task 2: help-api, with the routes for buyers and suppliers

**Files:**
- Create: `apps/help-api/{package.json, tsconfig.json, tsup.config.ts, vitest.config.ts}` (copied from message-api; dependencies: `@stroybazaar/{db,server,shared}`, `@asteasolutions/zod-to-openapi`, `@prisma/client`, `cors`, `express`, `helmet`, `swagger-ui-express`, `yaml`, `zod`, and `node-telegram-bot-api` `2.5.1`; dev dependencies as message-api's minus nodemailer)
- Create: `apps/help-api/src/{index.ts, app.ts, schemas.ts, requests.ts, export-openapi.ts}`, `apps/help-api/src/routes/requests.ts`
- Create: `apps/help-api/test/{database-url.ts, global-setup.ts, helpers.ts, requests.test.ts}` (the first two copied from message-api)
- Modify: `packages/api-client/scripts/generate.mjs` (target `{ name: "help", pkg: "@stroybazaar/help-api" }`), `packages/api-client/src/index.ts`; create `packages/api-client/src/generated/help.ts` (generated)

**Interfaces:**
- Consumes: Task 1's models and shared helpers; `activeSupplierId`/`supplierIdOf` and `SupplierHeader` from `@stroybazaar/server`.
- Produces: `createApp(overrides?: AppOptions)`, `resolveOptions`, `buildApi`, `buildDocument` (as message-api); `AppOptions { publicUrl?: string }`, which Tasks 3 and 4 extend.
- Produces (`src/requests.ts`): `openRequest(input: { audience; topic; source; text; userId?; supplierId?; orderId?; telegramContactId? }): Promise<HelpRequest>` (enforces the daily limit per `userId`, or per `telegramContactId` when there is no account; throws `ApiError(429, "TOO_MANY_REQUESTS", …)`), `addPersonMessage(request: HelpRequest, text: string, authorId: string | null): Promise<HelpRequestMessage>` (status by `statusAfterPersonMessage`, sets `lastMessageAt`).
- Produces (routes): `POST/GET /v1/requests`, `GET /v1/requests/{requestId}`, `POST /v1/requests/{requestId}/messages`, and the same four under `/v1/supplier/requests` with `X-Supplier-Id`. Schemas `HelpTopic`, `HelpRequestStatus`, `HelpRequestSource`, `CreateHelpRequest { topic, text, orderId?, source: "website" | "app" }`, `AddHelpMessage { text }`, `MyHelpRequest { id, number, topic, status, source, order: { id, total, createdAt } | null, createdAt, lastMessageAt, unread }`, `MyHelpRequestThread` (= MyHelpRequest + `messages: { id, author: "person" | "admin", text, createdAt }[]`; people never see admins' names). `unread` = an admin message newer than `personSeenAt`; `GET` of one sets `personSeenAt`.
- Produces (`@stroybazaar/api-client`): `createHelpClient(baseUrl: string, token?: string, supplierId?: string)`, `type HelpApi`, `type HelpClient`.

- [ ] **Step 1: Write the failing tests** in `apps/help-api/test/requests.test.ts` (tokens from `signAccessToken`, users and staff memberships made with `prisma`):
  - "a buyer opens a request, reads it and writes again": `POST /v1/requests` `{ topic: "order", text: "  Where is my order?  ", source: "website" }` → 201 with `{ number: 1, status: "new", topic: "order", source: "website", unread: false }` and the text trimmed; it is in `GET /v1/requests`; `POST …/messages` → 201; the thread has 2 `person` messages and the status is still `new`.
  - "needs a sign-in": each of the 8 routes answers 401 without a token.
  - "another buyer's request answers 404": for `GET` and `POST …/messages`.
  - "an order must be the person's own": another buyer's order → 422 `ORDER_NOT_YOURS`; their own → 201 with `order.id`; on the supplier routes the order must be the supplier's.
  - "the 11th new request in a day is refused": 10 succeed, the 11th → 429 `TOO_MANY_REQUESTS`; after moving the 10 back 25 hours, one more succeeds.
  - "a reply makes it unread until opened": an `admin` message inserted with `prisma` → `unread: true` in the list; `GET` of the request → `unread: false`.
  - "a waiting or closed request reopens when the person writes": `waiting` → `open`; `closed` → `open`.
  - "supplier staff share their supplier's requests": A opens one with `X-Supplier-Id: S1`; B (staff of S1) lists and reads it; C (staff of S2) gets 404; the buyer list of A doesn't include it; staff of two suppliers without the header → 409 `SUPPLIER_REQUIRED`.
  - "a removed staff member loses the supplier's requests": B's membership deleted → B's `GET` → 403 `NOT_STAFF_OF_SUPPLIER`.
  - "text is 1 to 4000 characters": `"   "` and 4001 characters → 422; 4000 → 201.
- [ ] **Step 2: Run them** — `cd apps/help-api && npx vitest run test/requests.test.ts`. Expected: FAIL (no app yet).
- [ ] **Step 3: Implement** the package, the app (helmet, cors, `express.json({ limit: "20kb" })`, `/health`, docs, `/v1` behind `authenticate`) and the routes. `pnpm install` after adding the package.
- [ ] **Step 4: Run them** — same command. Expected: PASS (10 tests).
- [ ] **Step 5: Generate the client** — add the target and `createHelpClient`; `pnpm api:types`; restore the other generated files if only their line endings changed. `pnpm --filter @stroybazaar/help-api typecheck && pnpm --filter @stroybazaar/api-client typecheck`. Expected: clean; `generated/help.ts` has the 8 paths.
- [ ] **Step 6: Commit.**

### Task 3: Admin routes and replies that go back the way they came

**Files:**
- Create: `apps/help-api/src/{delivery.ts, message-api.ts, admin.ts}`, `apps/help-api/src/routes/admin.ts`, `apps/help-api/test/{admin.test.ts, message-api.test.ts}`
- Modify: `apps/help-api/src/{app.ts, schemas.ts}`, `apps/help-api/test/helpers.ts`; regenerate `packages/api-client/src/generated/help.ts`

**Interfaces:**
- Produces: `interface TelegramSender { send(chatId: string, text: string): Promise<void> }`, throwing `class TelegramUndelivered extends Error { constructor(reason: string, readonly blocked: boolean) }`; `interface PushSender { send(input: { userId: string; app: "buyer" | "supplier"; title: string; text: string; data: Record<string, unknown> }): Promise<void> }`; `createPushSender(settings: { url: string; key: string }, fetchImpl?: typeof fetch): PushSender` (posts `{ channel: "push", to: { userId, app }, purpose: "help_reply", title, text, data }` to `${url}/messages` with `X-Service-Key`; non-2xx throws); `deliverReply(request, message, senders): Promise<string | null>` (the delivery error, or null).
- `AppOptions` gains `telegram?: TelegramSender | null` (Task 4 fills it from the bot) and `push?: PushSender | null` (from `MESSAGE_API_URL` + `MESSAGE_API_KEY`; when unset, pushes are only logged by request number, never with text).
- Routes (admins only): `GET /v1/admin/requests?group=needs_answer|waiting|closed|all&audience&source&page&pageSize` (default `needs_answer` = new + open; newest `lastMessageAt` first; `{ items, total, page, pageSize, counts: { new, open, waiting, closed } }`; person phone masked), `GET /v1/admin/requests/{requestId}` (person: account `{ id, name, phone, suppliers }` and Telegram `{ name, username, phone, blocked }`; supplier; order `{ id, status, total, supplierName, createdAt }`; messages with `authorName` and `deliveryError`), `POST /v1/admin/requests/{requestId}/messages` `{ text, status? = "waiting" }` → 201 message, `PATCH /v1/admin/requests/{requestId}` `{ status?, assigneeId?: string | null }`, `GET /v1/admin/assignees` (`{ id, name, phone }[]` of admins).
- Push text in the person's `User.language`: en "Reply to your request #12", ru "Ответ на ваше обращение №12", tj "Ҷавоб ба дархости шумо №12"; title "StroyBazaar"; data `{ type: "help_reply", requestId }`.

- [ ] **Step 1: Write the failing tests** (`test/admin.test.ts`, with fake senders in `helpers.ts` that record calls and can be set to throw):
  - "only admins": 401 without a token, 403 for a buyer, on all five routes.
  - "lists a group with counts": requests in each status → `needs_answer` returns the new and open ones, newest activity first; `counts` match; `audience=supplier` filters; the phone reads `+992 ••• 0101`.
  - "a reply to a website request goes into the thread and pushes to the person's app": → 201; status `waiting`; one push `{ userId, app: "buyer", text: "Ответ на ваше обращение №1", data: { type: "help_reply", requestId } }`; no Telegram send; the buyer's list shows `unread: true`.
  - "a reply to a Telegram request goes through the bot": one Telegram send `(chatId, text)`; no push.
  - "a blocked bot is marked on the message": the fake throws `TelegramUndelivered("blocked", true)` → 201 with `deliveryError` set; the contact's `blockedAt` is set; the detail shows both.
  - "the admin chooses the status after a reply": `status: "closed"` → closed.
  - "PATCH sets the status and an admin assignee": a buyer's id as assignee → 422 `NOT_AN_ADMIN`; `null` unassigns.
  - "the request page shows the person, their suppliers and the order".
  - `test/message-api.test.ts` "sends a push through message-api with help-api's key": a fake fetch receives the URL, header and body above; a 503 answer throws.
- [ ] **Step 2: Run them** — `cd apps/help-api && npx vitest run test/admin.test.ts test/message-api.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** A push failure is logged (request number and error code only) and doesn't fail the reply.
- [ ] **Step 4: Run them**, then the whole help-api suite — `npx vitest run`. Expected: PASS.
- [ ] **Step 5:** `pnpm api:types` (restore unchanged clients); `pnpm --filter @stroybazaar/help-api typecheck`. Expected: clean.
- [ ] **Step 6: Commit.**

### Task 4: The Telegram bot

**Files:**
- Create: `apps/help-api/src/bot/{index.ts, texts.ts, sender.ts, chat-queue.ts}`, `apps/help-api/test/bot.test.ts`
- Modify: `apps/help-api/src/{app.ts, index.ts}`, `apps/help-api/test/helpers.ts`

**Interfaces:**
- Consumes: `loadHelpPage(audience)` from `@stroybazaar/server` (the FAQs); `openRequest`, `addPersonMessage` from Task 2; `TelegramSender`, `TelegramUndelivered` from Task 3.
- Produces: `createHelpBot(token: string, options?: BotOptions): Bot` with the handlers; `telegramSender(bot: Bot): TelegramSender` (`TelegramApiError` 403 → `TelegramUndelivered(description, true)`; others → `TelegramUndelivered(description or code, false)`); `onePerChat(chatId, task)` serialising work per chat; `AppOptions` gains `bot?: Bot | null` and `webhookSecret?: string` (webhook mounted at `/telegram` with `registerExpressWebhook` only when both are set).
- Callback data: `lang:<en|ru|tj>`, `aud:<buyer|supplier>`, `sec:<sectionId>`, `faq:<entryId>`, `menu`, `write`.
- `index.ts`: no token → bot off with a warning naming `TELEGRAM_BOT_TOKEN`; token and secret → `setWebhook({ url: `${PUBLIC_URL}/telegram`, secret_token })`; token without secret → `deleteWebhook()` then `startPolling()`. Commands `/start`, `/menu`, `/language`.

- [ ] **Step 1: Write the failing tests** (`test/bot.test.ts`): the bot gets a fake `fetch` that records each Telegram method and its params and answers `{ ok: true, result }` (`getMe` with a bot user, `sendMessage` with a message); updates are posted to `/telegram` with `X-Telegram-Bot-Api-Secret-Token`:
  - "refuses an update without the secret": wrong or missing header → not 200, nothing recorded, nothing stored.
  - "/start asks for the language, then buyer or supplier, then shows the FAQ menu": a seeded visible section shows as a `sec:` button and `write` is last; texts in the chosen language.
  - "a question's button shows its answer": `sec:` lists `faq:` buttons; `faq:` sends the answer's paragraphs in the contact's language with a `menu` button.
  - "text opens one request and later text joins it": the first text → a `telegram` request `#1` (`audience` from the contact, topic `other`) and the acknowledgement; the second → the same request, no second acknowledgement.
  - "two messages at once open one request": two updates posted together → one request with two messages.
  - "a repeated update is handled once": the same `update_id` twice → one message.
  - "a shared own contact links the account": `contact.user_id` equal to `from.id`, `phone_number: "992925550101"` → the contact's phone `+992925550101`, `userId` of that user, and the chat's requests without an account get it.
  - "someone else's contact is refused": `contact.user_id` different → nothing linked, a refusal sent.
  - "photos get the text-only answer": nothing stored.
  - "text before choosing a language gets the language question": nothing stored.
  - "after a request is closed, the next text opens a new one".
  - "the 11th request in a day is refused": the bot sends the limit text; no 11th request.
  - "telegramSender marks a blocked chat": the fake answers 403 `Forbidden: bot was blocked by the user` → `TelegramUndelivered` with `blocked: true`.
- [ ] **Step 2: Run them** — `cd apps/help-api && npx vitest run test/bot.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the bot and its texts (en, ru, tj), the webhook mount, the start-up modes; dedupe by inserting the `update_id` into `TelegramUpdate` first (a unique violation skips the update) and removing rows older than 7 days.
- [ ] **Step 4: Run** the whole help-api suite — `npx vitest run`. Expected: PASS.
- [ ] **Step 5:** `pnpm --filter @stroybazaar/help-api typecheck && pnpm --filter @stroybazaar/help-api build`. Expected: clean; `dist/index.js` built.
- [ ] **Step 6: Commit.**

### Task 5: The admin site's Requests page

**Files:**
- Modify: `apps/admin-app/src/lib/{config.ts, api.ts}` (`HELP_API_URL`, default `http://localhost:4006/v1`; `helpApi()`), `apps/admin-app/src/components/shell.tsx` (nav item `/admin/requests`, `nav.requests`, after Help), `apps/admin-app/src/app/admin/actions.ts` (`replyToRequest`, `updateRequest`, each revalidating the list and the request), `apps/admin-app/src/lib/dictionaries.ts` (`requests.*` keys, en/ru/tj)
- Create: `apps/admin-app/src/app/admin/requests/page.tsx`, `apps/admin-app/src/app/admin/requests/[requestId]/page.tsx`

**Interfaces:**
- Consumes: Task 3's admin routes through `createHelpClient`.
- The list: tabs Needs an answer / Waiting / Closed / All with counts, buyer/supplier filter, rows with number, person, topic, source, status, assignee, last activity; paging as the other admin lists.
- The request page: the thread (admins' names, "not delivered: …" on failed Telegram replies), the person (account link to the Users page, phone, Telegram name/username, "blocked the bot"), the order and supplier, the reply form (textarea `maxLength` 4000, status after the reply: waiting by default), status and assignee forms.

- [ ] **Step 1:** Implement the pages, actions, nav and dictionary keys.
- [ ] **Step 2: Typecheck** — `pnpm --filter admin-app typecheck` (run `npx next typegen` first if `.next/types` is stale). Expected: clean.
- [ ] **Step 3: Commit.**

### Task 6: The websites

**Files:**
- Create: `packages/ui/src/help-requests.tsx` (`RequestList({ requests, locale, t, hrefFor })`, `RequestThread({ request, locale, t })`), export from the ui index
- Modify: `apps/app/src/lib/{config.ts, api.ts}` (`HELP_API_URL`, `helpApi(token)`), `apps/app/src/app/help/page.tsx` ("Write to us" block), dictionaries
- Create: `apps/app/src/app/help/requests/{page.tsx, actions.ts}`, `apps/app/src/app/help/requests/new/page.tsx`, `apps/app/src/app/help/requests/[requestId]/page.tsx`
- The same in `apps/supplier-app` under `src/app/(dashboard)/help/requests/…`, with `requireSupplier` and the supplier routes

**Interfaces:**
- Consumes: Task 2's people's routes through `createHelpClient` (supplier-app passes the active supplier id).
- The Help page: signed in → "New request" and "My requests"; signed out → "Sign in to write to us". When help-api can't be reached, the block says the requests can't be shown right now and the FAQs and links still render.
- New request: topic select, the person's recent orders as an optional select, text (`maxLength` 4000), `source: "website"`; on success go to the request page; on 429 show the limit message.

- [ ] **Step 1:** Implement the shared components, the pages, actions and dictionary keys (en/ru/tj).
- [ ] **Step 2: Typecheck** — `pnpm --filter @stroybazaar/ui typecheck && pnpm --filter app typecheck && pnpm --filter supplier-app typecheck`. Expected: clean.
- [ ] **Step 3: Check the down case:** with help-api not running, `curl -s http://localhost:3000/help` → 200, the FAQ questions present, the requests block's error text present, no error page.
- [ ] **Step 4: Commit.**

### Task 7: The apps

**Files:**
- Modify: `apps/mobile-app/src/{env.d.ts, navigation/*, screens/HelpScreen.tsx, i18n/translations.ts, types/index.ts}`, `apps/mobile-app/src/api/client.ts` (`HELP_API_URL` from `EXPO_PUBLIC_HELP_API_URL`, default `http://localhost:4006/v1` on the dev host; `fetchMyRequests`, `fetchRequest`, `openHelpRequest`, `addHelpMessage`)
- Create: `apps/mobile-app/src/screens/{HelpRequestsScreen.tsx, NewHelpRequestScreen.tsx, HelpRequestScreen.tsx}`
- The same in `apps/supplier-mobile` (`src/api/client.ts`, screens, navigation, `SettingsScreen` Help card, dictionaries with the same texts as supplier-app)

**Interfaces:**
- Consumes: Task 2's routes with `source: "app"`; supplier-mobile sends `X-Supplier-Id` as it does for supplier-api.
- HelpScreen gets "Write to us" and "My requests" buttons; the thread screen refetches on focus and on pull-to-refresh, and has a reply box.

- [ ] **Step 1:** Implement the screens, navigation and texts.
- [ ] **Step 2: Typecheck and test** — `pnpm --filter mobile-app typecheck && pnpm --filter supplier-mobile typecheck && pnpm --filter supplier-mobile test`. Expected: clean; the dictionary test passes with the texts identical to supplier-app's.
- [ ] **Step 3: Commit.**

### Task 8: Deploy wiring and docs

**Files:**
- Modify: `deploy/compose.prod.yaml` (service `help-api`: `<<: *app`, working dir `/repo/apps/help-api`, `node dist/index.js`, `PORT: "4006"`, `PUBLIC_URL: https://help-api.${BASE_DOMAIN}`, `TELEGRAM_BOT_TOKEN: ${TELEGRAM_BOT_TOKEN:-}`, `TELEGRAM_WEBHOOK_SECRET: ${TELEGRAM_WEBHOOK_SECRET:-}`, `MESSAGE_API_URL: http://message-api:4005/v1`, `MESSAGE_API_KEY: ${MESSAGE_API_KEY_HELP:-}`, Traefik router `sb-help-api` on port 4006; message-api `MESSAGE_API_KEYS: auth-api=${MESSAGE_API_KEY_AUTH:-},help-api=${MESSAGE_API_KEY_HELP:-}`; web-env `HELP_API_URL: http://help-api:4006/v1`)
- Modify: `deploy/README.md` (host row; "Help requests and the Telegram bot": create the bot with @BotFather, the three settings, the webhook registered on start, a second bot for development), `.env.example`, `docs/development.md` (port row, settings rows, the bot in development), `README.md` (service row), and each app's `eas.json` if it lists API URLs (`EXPO_PUBLIC_HELP_API_URL`)

- [ ] **Step 1:** Make the changes.
- [ ] **Step 2: Check the compose file** — `python -c "import yaml,sys; d=yaml.safe_load(open('deploy/compose.prod.yaml')); s=d['services']['help-api']; assert s['environment']['PORT']=='4006'; print(sorted(s['environment']))"`. Expected: the settings above, the anchors resolved.
- [ ] **Step 3: Full checks** — `pnpm -r --no-bail --workspace-concurrency=1 typecheck` and `pnpm -r --workspace-concurrency=1 test`. Expected: every package clean and green.
- [ ] **Step 4: Commit.**
