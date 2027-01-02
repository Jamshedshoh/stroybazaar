# Local development

How to run StroyBazaar on your machine and work on it day to day.

## 1. Prerequisites

| Tool | Version | Notes |
|---|---|---|
| Node.js | 22.9 or newer (developed on 24) | `node -v` |
| pnpm | 10.x | `corepack enable` picks up the version pinned in `package.json` |
| Podman | 5 or newer, with `podman compose` | Runs Postgres and MongoDB. Docker also works: use `docker compose` instead |

On Windows and macOS, Podman runs inside a VM. Start it once with `podman machine start`.

## 2. First-time setup

```sh
pnpm install
cp .env.example .env          # then edit .env, see section 3
podman compose up -d          # Postgres 17 on localhost:5433, MongoDB 8 on localhost:27018
pnpm db:migrate               # apply migrations
pnpm db:seed                  # the product catalog, demo suppliers and products, admin and supplier users
pnpm dev                      # start every app
```

Check that everything is up:

| App | URL |
|---|---|
| api | http://localhost:4000/health, docs at http://localhost:4000/docs |
| admin-api | http://localhost:4001/health, docs at http://localhost:4001/docs |
| supplier-api | http://localhost:4002/health, docs at http://localhost:4002/docs |
| media-api | http://localhost:4003/health, docs at http://localhost:4003/docs |
| auth-api | http://localhost:4004/health, docs at http://localhost:4004/docs |
| message-api | http://localhost:4005/health, docs at http://localhost:4005/docs |
| help-api | http://localhost:4006/health, docs at http://localhost:4006/docs |
| agent-api | http://localhost:4007/health, docs at http://localhost:4007/docs |
| mcp-server | http://localhost:4008/health |
| delivery-api | http://localhost:4009/health, docs at http://localhost:4009/docs |
| payment-api | http://localhost:4010/health, docs at http://localhost:4010/docs |
| tracker-api | http://localhost:4011/health, docs at http://localhost:4011/docs |
| app | http://localhost:3000 |
| admin-app | http://localhost:3001 |
| supplier-app | http://localhost:3002 |
| delivery-app | http://localhost:3003 |
| mobile-app | Expo/Metro at http://localhost:8081 (Expo Go on a device uses 19000) |
| supplier-mobile | Expo/Metro at http://localhost:8082 |

## 3. Environment variables

All apps read the root `.env`.

| Variable | Used by | Default | Purpose |
|---|---|---|---|
| `DATABASE_URL` | db, all APIs | none | Postgres connection. Port **5433** (see Troubleshooting) |
| `MONGO_URL` | media-api, api, supplier-api | `mongodb://127.0.0.1:27018/stroybazaar` | MongoDB holding product images (GridFS) and their captions and descriptions |
| `TEST_MONGO_URL` | tests | `MONGO_URL` with database `stroybazaar_test_<app>` | MongoDB used by `pnpm test` |
| `JWT_SECRET` | all APIs | insecure dev value | auth-api signs login tokens with it and the other APIs check them, so it must be the same for all APIs. **Required in production** |
| `DEMO_ENDPOINTS` | api | `true` outside production | Enables `POST /rfqs/{rfqId}/quotes/simulate` |
| `OTP_RATE_LIMIT` | auth-api | `10` | Requests that send an SMS code per IP per 15 minutes |
| `LOGIN_RATE_LIMIT` | auth-api | `30` | Password and code checks per IP per 15 minutes |
| `PUBLIC_URL` | all APIs | `http://localhost:<port>` | Server URL shown in the OpenAPI document |
| `ADMIN_APP_ORIGIN` | admin-api | `http://localhost:3001` | Allowed CORS origin |
| `SUPPLIER_APP_ORIGIN` | supplier-api | `http://localhost:3002,http://localhost:8082` | Comma-separated allowed CORS origins (the supplier website, and supplier-mobile's web build) |
| `ADMIN_PHONE` | seed | none | `pnpm db:seed` makes this phone number an admin |
| `SUPPLIER_PHONE` | seed | none | `pnpm db:seed` links this phone number to the first demo supplier |
| `TEST_DATABASE_URL` | tests | `DATABASE_URL` with `schema=test` | Database used by `pnpm test` |
| `EXPO_PUBLIC_API_URL` | mobile-app | `http://localhost:4000/v1` | API base URL for the Expo app (also reads `apps/mobile-app/.env`). On a phone (Expo Go) localhost, also in image URLs, becomes the computer the app was loaded from |
| `EXPO_PUBLIC_AUTH_API_URL` | mobile-app, supplier-mobile | `http://localhost:4004/v1` | auth-api base URL for sign-in; same on a phone |
| `EXPO_PUBLIC_SUPPLIER_API_URL` | supplier-mobile | `http://localhost:4002/v1` | supplier-api base URL (also reads `apps/supplier-mobile/.env`); same on a phone |
| `EXPO_PUBLIC_MEDIA_API_URL` | supplier-mobile | `http://localhost:4003/v1` | media-api base URL; same on a phone |
| `API_URL` | app, admin-app | `http://localhost:4000/v1` | api base URL, called from the Next.js server only |
| `AUTH_API_URL` | app, admin-app, supplier-app | `http://localhost:4004/v1` | auth-api base URL for sign-in, called from the Next.js server only |
| `ADMIN_API_URL` | admin-app | `http://localhost:4001/v1` | admin-api base URL, called from the Next.js server only |
| `SUPPLIER_API_URL` | supplier-app | `http://localhost:4002/v1` | supplier-api base URL, called from the Next.js server only |
| `MEDIA_API_URL` | supplier-app, admin-app | `http://localhost:4003/v1` | media-api base URL, called from the Next.js server only |
| `MEDIA_PUBLIC_URL` | api, supplier-api, media-api | `http://localhost:4003` | Where browsers load images from; image URLs in API responses start with it |
| `MEDIA_CORS_ORIGINS` | media-api | the three web apps' origins and supplier-mobile's web build (8082) | Comma-separated allowed CORS origins |
| `MESSAGE_API_URL` | auth-api, admin-app | `http://localhost:4005/v1` (admin-app) | message-api base URL. auth-api sends codes through it with `MESSAGE_API_KEY`; set without the key, every code fails with 503. Unset, auth-api prints codes itself |
| `MESSAGE_API_KEY` | auth-api, help-api, delivery-api, payment-api, tracker-api | none | The service's key for message-api (one of `MESSAGE_API_KEYS`). In development both read the root `.env`, so they share `dev-auth-api-key`; help-api without `MESSAGE_API_URL` and the key only logs its pushes |
| `MESSAGE_API_KEYS` | message-api | none | Services allowed to send, as `name=key,name=key` |
| `SMS_PROVIDER` | message-api | `console` | `osonsms` sends SMS through OsonSMS (needs `OSONSMS_LOGIN`, `OSONSMS_TOKEN`, `OSONSMS_SENDER`). The backup: `twilio` (needs `TWILIO_ACCOUNT_SID`, `TWILIO_FROM`, and `TWILIO_AUTH_TOKEN` or an API key: `TWILIO_API_KEY` (`SK…`) with `TWILIO_API_SECRET`, used instead of the auth token when either is set). Admins switch between the providers whose settings are complete on the admin site's Messages page, effective with the next SMS; this value is the starting choice and the fallback |
| `TWILIO_VERIFY_SERVICE_SID` | message-api | — | A Twilio Verify service (`VA…`). With it, codes sent through Twilio go through Twilio Verify: Twilio makes, sends and checks them, in its own wording ("Your <service name> verification code is: …"), so a trial account can send them to its verified numbers. Keep the service's code length at 6. Admin test sends still use Twilio's Messages API |
| `EMAIL_PROVIDER` | message-api | `console` | `smtp` sends email (needs `SMTP_HOST`, `SMTP_PORT`, `EMAIL_FROM`; optional `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`) |
| `PUSH_PROVIDER` | message-api | `console` | `expo` sends pushes through Expo (optional `EXPO_ACCESS_TOKEN`) |
| `EXPO_PUBLIC_MESSAGE_API_URL` | mobile-app, supplier-mobile | `http://localhost:4005/v1` | message-api base URL, where the app records the phone for push (read from `apps/<app>/.env`); same on a phone |
| `EXPO_PUBLIC_HELP_API_URL` | mobile-app, supplier-mobile | `http://localhost:4006/v1` | help-api base URL for Help → Write to us and My requests; same on a phone |
| `HELP_API_URL` | app, admin-app, supplier-app | `http://localhost:4006/v1` | help-api base URL, called from the Next.js server only |
| `ANTHROPIC_API_KEY` | agent-api | none | The key the suppliers' assistant works with, from platform.claude.com. Unset: the assistant says it isn't available. **Every message costs money**, in development too |
| `MCP_URL` | agent-api | `http://localhost:4008/mcp` | mcp-server, the assistant's tools |
| `AGENT_API_URL` | supplier-app, admin-app | `http://localhost:4007/v1` | agent-api base URL, called from the Next.js server only |
| `DELIVERY_API_URL` | app, admin-app, supplier-app, delivery-app | `http://localhost:4009/v1` | delivery-api base URL, called from the Next.js server only. Order pages open without it |
| `EXPO_PUBLIC_DELIVERY_API_URL` | mobile-app, supplier-mobile | `http://localhost:4009/v1` | delivery-api base URL for the driver on an order; same on a phone |
| `PAYMENT_API_URL` | supplier-app, admin-app | `http://localhost:4010/v1` | payment-api base URL, called from the Next.js server only. The other pages open without it |
| `TRACKER_API_URL` | app, supplier-app, delivery-app | `http://localhost:4011/v1` | tracker-api base URL, called from the Next.js servers only. Pages open without it |
| `EXPO_PUBLIC_TRACKER_API_URL` | mobile-app, supplier-mobile | `http://localhost:4011/v1` | tracker-api base URL; same on a phone |
| `EXPO_PUBLIC_PAYMENT_API_URL` | supplier-mobile | `http://localhost:4010/v1` | payment-api base URL for "Payments"; same on a phone |
| `EXPO_PUBLIC_ASSISTANT_PASS` | supplier-mobile | none | `off`: this build hides the assistant while suppliers pay for it (see "Payments") |
| `ALIF_TERMINAL_ID`, `ALIF_TERMINAL_PASSWORD` | payment-api | none | The terminal Alif gave us. Unset in development: payment-api plays Alif itself. Unset in production: nothing can be paid |
| `ALIF_URL` | payment-api | `https://test-web.alif.tj` | Alif's address. Production takes only `https://web.alif.tj` |
| `SUPPLIER_APP_URL` | payment-api, admin-app | `http://localhost:3002` | The supplier website: where Alif sends people back to |
| `EXPO_PUBLIC_AGENT_API_URL` | supplier-mobile | `http://localhost:4007/v1` | agent-api base URL for the assistant; same on a phone |
| `TELEGRAM_BOT_TOKEN` | help-api | none | The help bot's token from @BotFather. Unset: the bot is off, and replies to Telegram requests are marked undelivered |
| `TELEGRAM_WEBHOOK_SECRET` | help-api | none | Set (production): help-api registers `PUBLIC_URL/telegram` as the bot's webhook and refuses updates without this secret. Unset: the bot polls Telegram, for development |
| `EXPO_PUBLIC_EAS_PROJECT_ID` | mobile-app, supplier-mobile | none | The app's EAS project (`npx eas init`). Read by `app.config.ts` from `apps/<app>/.env` or the EAS build. Push addresses need it: without it the app records no device |

The four web apps read their own `apps/<app>/.env.local` if present (see each app's `.env.example`).
The defaults work for local development.

Generate a secret with:

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## 4. Running apps

```sh
pnpm dev                                    # everything
pnpm dev --filter=@stroybazaar/api          # one app
pnpm dev --filter=@stroybazaar/api --filter=@stroybazaar/admin-api   # both APIs
pnpm dev --filter=@stroybazaar/mobile-app  # Expo/Metro for the mobile app
pnpm dev --filter=@stroybazaar/supplier-mobile  # Expo/Metro for the supplier mobile app (8082)
```

The APIs restart on save (`tsx watch`), the Next.js apps hot-reload, and Metro
serves the Expo app. Stop with `Ctrl+C`.
Postgres keeps running until you stop it with `podman compose down`. Your data is kept in the
`pgdata` volume, and MongoDB's (product images) in `mongodata`. `podman compose down -v` deletes both.

## 5. Logging in during development

Everyone signs in with **phone + password**: no SMS. Codes are sent only to sign up, to set a
password once on an account that has none, and to reset a forgotten password. There is no SMS
provider in development: message-api's providers are `console`, so it prints codes to its own
console (auth-api prints them itself when `MESSAGE_API_URL` isn't set):

```
[sms] to +992900000000: StroyBazaar code: 896514
```

Passwords need at least 12 characters with at least one special character (`! ? - # @` …;
letters, digits and spaces don't count). Five wrong passwords lock the account for 15 minutes.

- **New buyers** sign up on the buyer website (**Sign up** under the login form) or in the buyer
  app (**No account? Sign up**): phone, one SMS code, then a password.
- **Sign-in settings** in admin-app has two switches: **Code at sign-up** (on by default) and
  **Code at every sign-in** (off by default). With the sign-up code off, sign-up skips the code and
  the account's phone stays unverified. Once it's back on, such accounts get one code at their next
  sign-in. With the every-sign-in code on, each phone sign-in asks for a code after the password.
  The codes come from the message-api console, like every other code.
- **Existing accounts without a password** (the seeded `ADMIN_PHONE` and `SUPPLIER_PHONE`
  accounts, and anyone who signed in before passwords): enter the phone and any password. The login
  form says the account has no password yet and offers **Text me a code**; type the code from the
  message-api console and choose a password. This happens once.
- **Forgot password?** on the login form texts a code to the phone, then asks for a new password.
- **Change password** is under **Account** (buyer website), **Settings** (supplier website and
  supplier app) and **Profile** (buyer app).

Logging out, changing or resetting the password signs the account out everywhere. Otherwise a
sign-in lasts 30 days and renews itself while the app or website is in use (once a day), so
regular users never sign in again.

Sign-in is **by phone only** in every app: there is no email sign-in.

Users are **multirole**: one phone number can be a buyer, staff of any number of suppliers and a
moderator at once. Each app lets in only the people it is for, and every login is recorded with its app:

- **app** (http://localhost:3000/login): any number, including staff and moderators, who buy as
  themselves. New numbers sign up on the **Sign up** page.
- **admin-app** (http://localhost:3001/login): moderators (`admin` role) only. Other numbers get an
  error on the login form.
- **supplier-app** (http://localhost:3002/login): supplier staff (users with at least one supplier
  membership) only. Use the `SUPPLIER_PHONE` number from your `.env`. Other numbers get an error on
  the login form. Staff of one supplier go straight to its dashboard; staff of several suppliers
  pick one on a **Choose a supplier** page after login and can switch from the sidebar. The choice
  is kept in the `sb_supplier_id` cookie and sent to supplier-api as the `X-Supplier-Id` header.

Moderators see every user in admin-app under **Users**: when they registered, their last login and
which app, and their roles. A user's page shows their login history and has a switch to make them a
moderator.

To call the APIs directly instead:

1. Open auth-api's docs at http://localhost:4004/docs.
2. Call `POST /auth/password/login` with `{ "phone", "password", "app" }` (`app` is `buyer`,
   `supplier` or `admin`). An account without a password answers `409 PASSWORD_NOT_SET`: call
   `POST /auth/otp/request` with `{ "phone", "app" }`, then `POST /auth/otp/verify` with the code
   from the console, then `POST /auth/password/setup` with the returned `setupToken` and a password.
3. Open the docs of the API you want (api at http://localhost:4000/docs, and so on), click
   **Authorize** and paste the `token` from the response. Every API accepts it.

For the other roles:

- **Admin:** log in with the `ADMIN_PHONE` number from your `.env` (created by the seed).
  The same token works on admin-api (http://localhost:4001/docs).
- **Supplier staff:** log in with the `SUPPLIER_PHONE` number from your `.env` (linked to the first
  demo supplier by the seed). The same token works on supplier-api (http://localhost:4002/docs).
  Each supplier has one or more **masters**, who add and remove its staff on supplier-app's **Staff** page or in the
  phone app (**Settings** → **Staff**; `/staff` on supplier-api, 403 `NOT_MASTER` for others). Staff can do everything
  else. A master can make others masters; the last one can't step down (409 `LAST_MASTER`). The first staff login an
  admin adds is the master; admins add more, and choose masters, in admin-app (**Suppliers** → the supplier →
  **Staff logins**) or with `POST` and `PATCH /v1/suppliers/{supplierId}/staff` on admin-api. Adding a number only
  adds a membership for that supplier: the same number can be staff of several suppliers, can
  still buy, and a moderator can be staff too. Removing it from one supplier keeps the others.
  On supplier-api, staff of several suppliers send `X-Supplier-Id` with every request (409
  `SUPPLIER_REQUIRED` without it, 403 `NOT_STAFF_OF_SUPPLIER` for a supplier that isn't theirs);
  `GET /me` works without it and lists their suppliers.
  Only suppliers with status `verified` can submit quotes.

Each phone number gets at most 3 codes per 10 minutes. Each IP address gets at most
`OTP_RATE_LIMIT` requests that send a code and `LOGIN_RATE_LIMIT` password or code checks per 15
minutes. These counters are kept in memory, so restarting auth-api resets them; the account lock
after five wrong passwords is in the database.

## 6. Database workflow

The schema is in `packages/db/prisma/schema.prisma`.

| Command | What it does |
|---|---|
| `pnpm db:migrate` | After editing the schema: creates a migration and applies it (asks for a name) |
| `pnpm db:generate` | Regenerates the Prisma client (also runs before `dev`, `build`, `test`) |
| `pnpm db:seed` | Imports the product catalog (as `pnpm db:catalog` does), then adds the starting vehicle sizes with their prices and demo data. Safe to re-run: demo suppliers are only created into an empty database |
| `pnpm db:demo` | Adds the demo suppliers and products (`packages/db/src/demo-data.ts`: two in every category, sold in Dushanbe and Khujand) that are missing, on any database. Products whose catalog batch is not imported yet are skipped; run it again after importing them. Running it twice adds nothing |
| `pnpm db:catalog` | Imports the product catalog from `packages/db/catalog` (see below); add `--all-batches` to import unapproved batches too |
| `pnpm db:vehicle-sizes` | Adds the vehicle sizes delivery starts with, and their prices (`packages/db/src/vehicle-sizes.ts`), where they are missing; never changes what admins edited. Also runs on every deploy |
| `pnpm db:reset` | **Deletes all data**, re-applies migrations and re-seeds |
| `pnpm db:studio` | Opens Prisma Studio to browse and edit data |

Commit the generated folder in `packages/db/prisma/migrations/` together with the schema change.

### The product catalog

The catalog (three levels: categories, groups and subgroups; the labels and values each subgroup asks
for; and the selling units) is written in YAML in `packages/db/catalog/`, one file per category plus
`order.yaml` (the categories' order), `labels.yaml`, `units.yaml` and `manifest.yaml`. A product sits in
one subgroup; what kind of product it is within the subgroup is a field (a `…-kind` label), not a level. `CHANGELOG.md` there records how the categorization brief's source
categories were placed and the batch plan. Admins change names, icons and labels in admin-app
afterwards; the files are where new content comes from.

- **Batches.** Each category file names its content batch (`batch: N`). `manifest.yaml` lists the batches the
  owner has approved (`approved: [1]`); only those are imported, here and on deploy. An entry added
  to a category in a later batch carries its own `batch: N` (a group, subgroup or shortcut; never
  earlier than the level above it) and stays out, with everything under it, until that batch
  is approved. A shortcut may point at its own batch or an earlier one; approving a batch whose
  shortcuts lead into an unapproved one fails the import, so approve them together.
- **Add-only imports.** `pnpm db:catalog` adds what is new and changes nothing already in the
  database, so admin edits are never overwritten: editing a name in a file does not change an
  existing node, and a removed entry is not deleted. Each import also gives products from before
  the catalog a subgroup and a selling unit. Running it twice changes nothing.
- **Review documents.** `pnpm catalog:docs` writes the catalog as documents to `docs/catalog/`
  (the tree, the label catalog, each subgroup's specification table, the buyer filter mapping, the
  brief's supplier examples, coverage). It needs no database. Run it after changing the catalog
  files and commit the result. To review a new batch before approving it, run
  `pnpm catalog:docs --batches 1,2` (or `--all-batches`), read the output, then add the batch's
  number to `manifest.yaml` and run it again without the flag.
- **Checks.** `apps/api/test/catalog-content.test.ts` reads the real catalog files: unique keys,
  names in all three languages, units and icons that exist, every source category placed. Run it
  with `pnpm --filter @stroybazaar/api exec vitest run test/catalog-content.test.ts`.

### The Help pages

Buyers and suppliers each have a Help page (buyer website `/help` and the Profile tab of the buyer app; supplier
website `/help` and the Settings tab of the supplier app): FAQ sections in three languages and up to three Telegram
links (the news channel, that audience's group, the support account). Admins write them in admin-app under Help,
which also holds the links; answers are plain text, with a blank line between paragraphs, and links must be
`https://t.me/…`.

- The buyer API serves `GET /help` to anyone; supplier-api serves the suppliers' version only to supplier staff,
  since it carries the suppliers' group link. Both leave out hidden sections and questions, and sections with no
  visible question.
- The first drafts come from the migration `20261227160000_help_drafts` (fixed ids `faq-b-…` and `faq-s-…`), which
  inserts them once; editing them in admin-app afterwards is what changes them. `apps/api/test/help-drafts.test.ts`
  checks them: both audiences, all three languages, and nothing about subscriptions or cancelling.

### Help requests

Buyers and supplier staff write to StroyBazaar from Help → Write to us on the websites and in the apps, or through
the Telegram bot; admins answer on admin-app's Requests page. help-api (port 4006) holds the requests: website and
app ones are the signed-in person's (a supplier's are shared by its staff), Telegram ones belong to the chat until the
person shares their phone and it matches an account. A reply goes back through the bot, or into the person's thread
with a push.

To try the bot locally, create a bot of your own with @BotFather and put its token in the root `.env` as
`TELEGRAM_BOT_TOKEN`, without `TELEGRAM_WEBHOOK_SECRET`: help-api then polls Telegram (and drops the bot's webhook if
it had one). Never use the production bot's token: polling would take its messages away from production.

### Delivery

The supplier always chooses the driver and pays them, outside StroyBazaar. An order says how it arrives (`way`): `supplier`
(free for the buyer), `supplier_priced` (the buyer pays) or `pickup`. `buyer_driver` is only on orders from the old load board.

- **Covered or not:** suppliers say on their dashboard who pays for delivery. A buyer is offered one of `supplier` and
  `supplier_priced`, and `pickup` wherever the supplier has a pickup address (`offeredWays` in `packages/server/src/delivery.ts`).
- **The price:** for a `supplier_priced` order the supplier agrees with a driver, then enters the delivery price on the Orders
  page. The buyer accepts or declines the total; until they accept, the order can't be sent, and either side can cancel it. An
  answer carries the price that was shown, so a changed price is never accepted unseen. The usual prices by vehicle and city
  (admin-app → **Delivery**) only give the range people see.
- **Drivers:** suppliers add their own on the Delivery page. A driver signs in on http://localhost:3003 with that phone number,
  proves it with a code, and sees the orders they were given, what to collect in cash, and two buttons ("I have the goods",
  "The buyer has the goods"). Without a proved number they see no order: anyone could have signed up with it.
- **Old loads:** loads that were running when the board closed can be finished or dropped; nothing new goes on it.

`pnpm --filter @stroybazaar/db db:demo-delivery` adds the usual prices, and for the first two demo suppliers pickup addresses and a
driver (`+992900000011`, `+992900000012`; set a password with "Forgot password", the code is in message-api's console). The second
supplier doesn't cover delivery.

An order's steps are in `OrderEvent`; admins see them on the order's page. An order and its old load change in one transaction, order
locked first: the order's side is in `packages/server/src/delivery.ts`, the load's in `apps/delivery-api/src/loads.ts`.
supplier-api and api never need delivery-api to be running. Buyers hear about their order by push, in the phone app only.

### Payments

Suppliers pay StroyBazaar through Alif (Korti Milli, the Alif wallet; Visa and Mastercard have a switch) for ads and for 30 days of
the assistant (a "pass"). All switches are off at first: admin-app → **Payments** → **Settings**. Set a price there, switch something on,
and pay on http://localhost:3002/spots or /payments. Without a terminal in `.env`, payment-api shows a page of its own
instead of Alif's, with **Paid** and **Declined**; no money moves. It forgets its payments when payment-api restarts.

- `apps/payment-api/src/alif` is the only code that knows Alif. What isn't confirmed by Alif yet is marked "TO CONFIRM WITH ALIF".
- **Only Alif's status counts.** Neither coming back from Alif's page nor Alif's call marks a payment as paid: payment-api then asks Alif.
  It also asks by itself, each minute for 30 minutes, then each 15 minutes for a day.
- What a payment switches on is in `packages/server/src/payments.ts`, in the transaction that marks it paid. Lock order:
  `lockPayments(supplier)`, then `lockSpot`, then rows.
- An unpaid ad holds its places for 30 minutes (`Booking.payBy`). Money that comes later books it again if the places are still free;
  otherwise it goes back.
- Refunds of a full Korti Milli or wallet payment go through Alif. All others, and those Alif refuses, wait for an admin under
  **Refunds to do**. A refund Alif didn't answer isn't asked again: its status decides, and after an hour an admin
  does. The admin first presses **I'll send it now**, which asks Alif once more and tells the other admins; Alif goes on being asked meanwhile.
- One payment goes back once. Part of an ad's payment can go back only when the ad is over; before that, cancelling the booking returns what is left.
- The free days start with a supplier's first message after premium is switched on. With a pass, the limit per pass
  counts instead of everyone's monthly limit; that one then counts free use only.
- supplier-api and agent-api read the same tables and never need payment-api to be running.
- The phone app sells nothing and names no price or website: Google Play and the App Store want their own payment for features used in an app.
  Whether Apple lets it open what was bought on the website has to be asked before a release; until then build it with
  `EXPO_PUBLIC_ASSISTANT_PASS=off`.

### The suppliers' assistant

Suppliers open it from a button on supplier-app (a panel on the right) and in the supplier app's header (its own
screen). A message goes to agent-api, which asks Claude; Claude looks things up and prepares products and order steps
through mcp-server, which calls supplier-api as the signed-in supplier. What it prepares is shown as a card, and only
the supplier's tap saves it, through supplier-api again. mcp-server has no tool that saves anything.

- Put `ANTHROPIC_API_KEY` in the root `.env` to try it. The tests never call Claude: they use a scripted one.
- What each answer cost is in `AssistantUsage`; the model, the limits and the daily tokens of one person (with a freeze until the next day) are on admin-app's Settings.
- `pnpm --filter @stroybazaar/agent-api reading-test <folder> --max-usd <amount>` reads a folder of photos and its
  `expected.csv` (the right answers, one row a photo) with the real models and writes what each understood to a CSV. **It costs money.** Run it with real photos (price tags, sacks,
  handwriting, Tajik) before changing the model or the prompt in `src/prompt.ts`.
- Chats and their photos are deleted 90 days after the last message.

To open a SQL shell:

```sh
podman exec -it stroybazaar-postgres psql -U postgres -d stroybazaar
```

## 7. Working on the APIs

Both APIs use the `ApiRouter` from `packages/server`. A route is declared once, and that one
declaration does four things:

- validates the request with Zod
- checks the caller's role
- trims the response to the documented shape
- adds the route to the OpenAPI document at `/openapi.json`

```ts
api.route({
  method: "get",
  path: "/suppliers/{supplierId}",
  tags: ["Suppliers"],
  summary: "Get a supplier profile",
  access: "public",                 // or "authenticated", or ["buyer"], ["supplier", "admin"], ...
  params: S.SupplierParams,         // also: query, headers, body
  response: { status: 200, description: "OK.", schema: S.Supplier },
  errors: [404],                    // 401/403/422/500 are added automatically
  handler: async ({ params, user }) => serializeSupplier(await findSupplier(params.supplierId)),
});
```

Where things live in `apps/api/src`:

| File | Contents |
|---|---|
| `schemas.ts` | Request and response schemas. `.openapi("Name")` makes a named component |
| `serializers.ts` | Converts database rows into response shapes |
| `routes/*.ts` | Route handlers, grouped by area |
| `pricing.ts` | Wholesale tier pricing |
| `sms.ts` | SMS sender. Replace `consoleSmsSender` with a real provider |

Throw errors with the helpers in `@stroybazaar/server` (`notFound`, `forbidden`, `conflict`,
`unprocessable`, or `new ApiError(...)`). They produce the standard
`{ code, message, details }` body. Import `z` from `@stroybazaar/server`, not from `zod`, so
`.openapi()` is available.

After changing a route, check the result at `/docs` and run `pnpm validate:api`. To give the
mobile team a snapshot for code generation:

```sh
pnpm --filter @stroybazaar/api openapi:export openapi.yaml
```

The mobile app integration is described in [api-integration.md](./api-integration.md).

## 8. Working on the web apps

All three are Next.js App Router apps that never call the APIs from the browser. Server components
and server actions call them with the typed client from `packages/api-client`, and the login
token lives in an httpOnly cookie (`sb_session` for app, `sb_console_session` for admin-app,
`sb_supplier_session` for supplier-app;
the names differ because cookies on localhost are shared across ports).

| Path | Contents |
|---|---|
| `apps/*/src/app/` | Routes. admin-app's `/admin/*` and supplier-app's pages are each guarded by their layout |
| `apps/*/src/lib/actions.ts` | Server actions (login, mutations) |
| `apps/*/src/lib/api.ts` | API clients for the current user, `getViewer()`, role guards |
| `apps/*/src/lib/dictionaries.ts` | UI text in Tajik, Russian and English. TypeScript flags missing keys |
| `packages/ui` | Shared buttons, inputs, cards, alerts and the Tailwind theme (`@stroybazaar/ui/theme.css`) |
| `packages/api-client` | `createApiClient`, `createAdminClient`, `createSupplierClient`, `unwrap()` and the generated types |

The client types are generated from the live OpenAPI documents. After changing an API's
request or response shapes, regenerate them and fix any type errors:

```sh
pnpm api:types
pnpm typecheck
```

The cart is kept in the browser (`localStorage`); checkout places one order per supplier.

## 9. Tests and checks

```sh
pnpm test            # integration tests for api, admin-api and supplier-api
pnpm validate:api    # OpenAPI document tests only
pnpm typecheck       # TypeScript across the monorepo (including the mobile app)
pnpm build           # production builds (Expo export writes to apps/mobile-app/dist)
```

These are Turbo tasks. To run one just for the mobile app, add
`--filter=@stroybazaar/mobile-app`. Expo's `EXPO_PUBLIC_*` variables (e.g.
`EXPO_PUBLIC_API_URL`) are declared in `turbo.json` so changing them invalidates
the build cache.

The tests run against your local Postgres in a separate `test` schema, so they never touch your
dev data. They apply migrations themselves and empty the tables before each test, so Postgres
must be running. Image tests (media-api, and product images in api and supplier-api) use their own
MongoDB databases, `stroybazaar_test_<app>`, so MongoDB must be running too. Test files are in `apps/*/test/`. `apps/api/test/helpers.ts` has fixtures and a
`login()` helper that runs the real OTP flow.

Run a single file or test:

```sh
pnpm --filter @stroybazaar/api exec vitest run test/rfq-orders.test.ts
pnpm --filter @stroybazaar/api exec vitest run -t "finishes an order on receipt confirmation"
```

## 10. Troubleshooting

**`EADDRINUSE` on port 3000, 3001 or 3002.** An earlier `pnpm dev` left a Next.js server running.
Stop it (Task Manager, or `Get-Process node | Stop-Process` in PowerShell) and start again.

**A web app shows `Can't resolve '@stroybazaar/...'` after adding a package.** Run
`pnpm install`, stop `pnpm dev`, delete `apps/<app>/.next/dev`, and start again. The Next.js dev
cache can keep the old resolution.

**`netavark ... nftables error` when starting Postgres.** Podman's bridge networking doesn't
work on some WSL kernels. `compose.yaml` uses `network_mode: pasta` to avoid it. Keep that line.

**MongoDB on 27018, not 27017.** Like Postgres, the container uses an uncommon port so it doesn't
collide with a MongoDB already installed on your machine. To use your own MongoDB instead, set
`MONGO_URL` in `.env`.

**Port 5432 is already in use.** Many machines already run a Postgres on 5432, so the container
uses **5433**. Make sure `DATABASE_URL` in `.env` uses 5433.

**`EPERM: operation not permitted, rename ... query_engine` on Windows.** A running dev server
is holding the Prisma engine file. Stop `pnpm dev`, run the command again, then restart.

**`Authentication failed against database server`.** You are probably connecting to a different
Postgres. Check the port in `DATABASE_URL`, and check the container is up with `podman ps`.

**Prisma asks for consent before `db:reset`.** Prisma asks for confirmation when an AI assistant
runs destructive commands. Run `pnpm db:reset` yourself in a terminal.

**`401 OTP_INVALID` with the right code.** Codes expire after 5 minutes and lock after 5 wrong
attempts. Request a new code.

**Endpoints fail after pulling new code.** Run `pnpm install` and `pnpm db:migrate`, then
restart `pnpm dev`.

## Following a delivery

`apps/tracker-api` lets a buyer follow an order its supplier brings. Design: `docs/superpowers/specs/2027-01-02-tracker-design.md` (part 1;
positions and the map come with a driver phone app).

- It reads an order's steps and never moves them. It keeps only `Tracking`: the supplier's choice, the time, the turn, and what the buyer was told.
- An order's own choice wins over the supplier's "every delivery" (`isTracked` in `packages/server/src/tracking.ts`).
- "Next" is per driver, across suppliers and whether or not an order is tracked (`nextOrders` in `apps/tracker-api/src/orders.ts`).
- Three services move orders, so a check every 30 seconds finds what buyers should hear (`src/notices.ts`). A notice is claimed before it is sent.
- Lock order: `Order`, then `Tracking`.
