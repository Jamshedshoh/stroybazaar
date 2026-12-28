# Help requests: Telegram bot, website and app forms, answered on the admin site

Approved by the owner on 2026-12-27 as the short plan "support requests from Telegram, the websites and the apps,
answered on the admin site", with the service named help-api and the bot built on `node-telegram-bot-api`.
Details marked *(my call)* were settled while writing this down.

## Intent

The Help pages (FAQs and Telegram community links) let buyers and suppliers solve problems themselves. When they
can't, they need to reach StroyBazaar, and the team needs one place to answer them: the admin site. People write
from where they already are: Telegram (popular in Tajikistan, free and instant replies) or the website and apps.

## Goals

- One inbox on the admin site for every request: from the Telegram bot, the buyer and supplier websites, and the
  buyer and supplier apps.
- A reply goes back the way the request came in: through the bot for Telegram, or into the person's thread under
  Help → My requests for the websites and apps, with a free push to their app.
- The bot offers the FAQs before taking a request, keeping the self-serve aim.
- A Telegram chat can be linked to a StroyBazaar account by sharing the phone number, so admins see the account
  and its orders.

## Non-goals (this version)

Photos and files; admins replying from Telegram; SMS alerts about replies; closing quiet requests automatically;
rating the support; a search over requests; email.

## Anti-goals

- A reply that never reaches the person without anyone knowing. A Telegram reply that fails (the person blocked
  the bot) is marked on the message for the admin.
- The bot's token leaking: it lives only in help-api's environment, never in a log, a response or the repository.
- One person seeing another's requests, or a request linked to someone else's order.

## Decided by the owner

- Option 1: website and app requests are answered in the person's thread (Help → My requests), plus a push in
  the apps. No SMS. The form needs a signed-in account; people without one write to the bot.
- A separate service, help-api, holds the requests and the bot.
- The bot uses `node-telegram-bot-api`; I pinned it at 2.5.1 (version 2 is a TypeScript rewrite; the webhook
  helper `registerExpressWebhook` checks Telegram's secret header).
- Two bots from @BotFather: one for production, one for local development (Telegram refuses polling for a bot
  that has a webhook).

## The service: help-api

- Port 4006, host `help-api.<BASE_DOMAIN>`, built like message-api: Express 5, the shared `ApiRouter`, the shared
  Postgres through `@stroybazaar/db`, the same sign-in tokens as every API, `/health`, `/docs`, routes under `/v1`.
- Settings: `TELEGRAM_BOT_TOKEN` (bot off when empty: website and app requests still work, Telegram replies are
  marked undelivered), `TELEGRAM_WEBHOOK_SECRET` (set: webhook mode, registered at `${PUBLIC_URL}/telegram` on
  start; empty: polling, for local development) *(my call)*, `MESSAGE_API_URL` + `MESSAGE_API_KEY` (its own key,
  `help-api=` in message-api's `MESSAGE_API_KEYS`) for pushes. Pushes without them only go to the log *(my call)*.

## Data (shared Postgres)

- `HelpRequest`: a human number (`#12`), audience (buyer or supplier: the existing `HelpAudience`), topic,
  status, source (telegram, website, app), the person's account when known, the supplier (supplier requests from
  the website or app), an order, the Telegram contact, the assigned admin, when the person last read it, and the
  time of the last message (for sorting).
- `HelpRequestMessage`: the request, who wrote it (the person or an admin, with the account), the text, the time,
  and `deliveryError` when an admin's reply couldn't reach Telegram.
- `TelegramContact`: chat id (text: Telegram ids pass 2^31), Telegram name and username, language, audience, the
  shared phone and the linked account, and when the bot was blocked.
- `TelegramUpdate`: update ids already handled, so a repeated delivery is dropped *(my call: a table, rows older
  than 7 days removed as new ones arrive)*.
- Topics *(my call)*: `order`, `account`, `products`, `other`. Telegram requests start as `other`.
- Statuses *(my call)*: `new` (nobody answered), `open`, `waiting` (for the person), `closed`. An admin's reply
  sets `waiting` unless the admin picks another status; the person writing sets `open` when it was `waiting` or
  `closed`; `new` stays `new`. Admins can set any status. "Needs an answer" = `new` + `open`.

## Limits

- Text 1–4000 characters (Telegram's own limit is 4096).
- At most 10 new requests a day per account, and per Telegram chat: a later one is refused (429 on the website
  and apps; the bot says so) *(my call)*. Messages inside a request are not limited.
- Phones are masked (`+992 ••• 0101`) in the admin list and shown in full on the request page *(my call)*.

## People's routes (websites and apps)

- Buyers: `POST /requests` (topic, text, optional order id of their own, source website or app), `GET /requests`
  (their own, newest activity first, each with "has an unread reply"), `GET /requests/{id}` (the thread; marks it
  read), `POST /requests/{id}/messages`.
- Supplier staff: the same under `/supplier/requests`, scoped to the supplier they act for (`X-Supplier-Id` as in
  supplier-api). Every staff member of that supplier sees its requests *(my call)*; pushes go to the one who wrote.
- Someone else's request answers 404; an order that isn't theirs answers 422.
- A buyer's "My requests" lists every buyer request on their account, Telegram ones included once the chat is
  linked; linking a chat also sets the account on that chat's requests that had none *(my call)*. Telegram
  requests carry no supplier: the admin's request page lists the linked account's suppliers instead.

## Admin routes and page

- `GET /admin/requests` (filter by status group, audience, source; 20 a page; counts per status),
  `GET /admin/requests/{id}` (thread, person: account and Telegram contact; order: number, status, total,
  supplier), `POST /admin/requests/{id}/messages` (text, status after the reply), `PATCH /admin/requests/{id}`
  (status, assignee), `GET /admin/assignees` (the admins).
- The reply goes out at once: Telegram `sendMessage` for Telegram requests; for website and app requests a push
  "Reply to your request #12" in the person's language through message-api, with `{ type: "help_reply",
  requestId }` as data. A new message purpose `help_reply` labels it in the Messages log.
- admin-app: a **Requests** page after Help in the menu: tabs Needs an answer / Waiting / Closed / All with
  counts, a buyer/supplier filter, and a request page with the thread, the person, the order, the reply box
  (status after the reply: waiting by default), the status and the assignee.

## The bot

- `/start`: choose a language (Русский, Тоҷикӣ, English), then "buyer or supplier". Then a menu: the FAQ sections
  for that audience as buttons (from the Help FAQs), then "Write to us". `/language` changes the language,
  `/menu` shows the menu again *(my call)*.
- A section shows its questions as buttons; a question shows its answer, with "Back".
- "Write to us" asks for the message and offers "Share my phone number" (Telegram's contact button). A shared
  contact counts only when it is the person's own; its phone is normalised to `+…` and linked to the account
  with that phone, if there is one.
- Any text goes into the chat's latest request that isn't closed, or opens a new one (acknowledged once: "We got
  your message and will answer here"). Messages from one chat are handled one at a time, so two quick messages
  never open two requests *(my call)*.
- Photos, files, stickers and voice get "For now I can only read text messages."
- Text before a language and audience are chosen gets the language question.

## Websites and apps

- Buyer and supplier websites: the Help page gets "Write to us" under the links. Signed in: "New request" and
  "My requests"; signed out: "Sign in to write to us" (the bot link from the Help settings stays beside it).
  Pages `/help/requests`, `/help/requests/new`, `/help/requests/{id}`, with a shared thread component in
  `packages/ui`.
- Buyer app (Profile → Help) and supplier app (Settings → Help): "Write to us" and "My requests" screens with the
  same parts, using `EXPO_PUBLIC_HELP_API_URL`.
- Tapping the push opens the app; opening the request from the push is left for later *(my call)*.

## Left to the builder

Layout and wording within the existing styles, three languages everywhere; file layout inside help-api; the
order picker's look on the new-request form.
