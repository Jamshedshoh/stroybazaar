# Production deploy (Hostinger VPS)

The stack runs on the KVM 2 VPS `srv1349257` (187.77.6.137) in `/opt/stroybazaar`, beside the n8n project.
n8n's Traefik (`/docker/n8n`) terminates HTTPS with Let's Encrypt and routes by host name to these containers
over the `n8n_default` network. Postgres and MongoDB are reachable only on the stack's internal network.

| Host | Service |
|---|---|
| `app.<BASE_DOMAIN>` | buyer website |
| `admin.<BASE_DOMAIN>` | admin website |
| `supplier.<BASE_DOMAIN>` | supplier website |
| `delivery.<BASE_DOMAIN>` | drivers' website |
| `api.` / `admin-api.` / `supplier-api.` / `media-api.` / `auth-api.` / `message-api.` / `help-api.` / `agent-api.` / `delivery-api.` / `payment-api.` / `tracker-api.<BASE_DOMAIN>` | APIs (`/health`, `/docs`); help-api also serves the Telegram bot's webhook at `/telegram` |

`BASE_DOMAIN` is `187-77-6-137.sslip.io` until a real domain is pointed at the server.

## Secrets

`/opt/stroybazaar/deploy/.env` (mode 600, only on the server) holds `BASE_DOMAIN`, `POSTGRES_PASSWORD`,
`JWT_SECRET`, `DEMO_ENDPOINTS`, the message settings below (`MESSAGE_API_KEY_AUTH` and each provider's) and the
help requests' (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `MESSAGE_API_KEY_HELP`) and the assistant's
(`ANTHROPIC_API_KEY`), `MESSAGE_API_KEY_DELIVERY`, delivery-api's key for message-api, and the payments'
(`ALIF_URL`, `ALIF_TERMINAL_ID`, `ALIF_TERMINAL_PASSWORD`, `MESSAGE_API_KEY_PAYMENT`) and `MESSAGE_API_KEY_TRACKER`, tracker-api's key for message-api.
It is never copied into the image or the repository.

## Redeploy

From the repository root on your machine:

```sh
git ls-files -co --exclude-standard -z | tar --null -T - -czf - | ssh root@187.77.6.137 \
  'cd /opt/stroybazaar && find . -mindepth 1 -maxdepth 1 ! -name deploy -exec rm -rf {} + && tar xzf -'
ssh root@187.77.6.137 'cd /opt/stroybazaar && docker build -t stroybazaar:latest . \
  && cd deploy && docker compose -f compose.prod.yaml up -d'
```

The upload keeps `deploy/.env`, because the `find` skips the `deploy` folder. The `migrate` service applies
Prisma migrations and then imports the product catalog, before the apps start. The import is add-only: it
adds the nodes, labels, values and units of the batches approved in `packages/db/catalog/manifest.yaml` that
the database lacks, never changes what admins edited, and gives products from before the catalog a type and
a selling unit. Its result is in the service's log:

```sh
ssh root@187.77.6.137 'cd /opt/stroybazaar/deploy && docker compose -f compose.prod.yaml logs migrate | tail -5'
```

It then adds the vehicle sizes delivery starts with, and their prices (`packages/db/src/vehicle-sizes.ts`), where the
database lacks them; sizes and prices admins changed stay as they are.

To approve a new content batch, add its number to `manifest.yaml` and redeploy.

After the first deploy with the catalog, an admin picks the home screen's cards in admin-app (**Catalog**,
tick **On the home page** on a node): the catalog files can't mark them, and until then the home screen shows the
departments.

Rolling back past quote requests with items that aren't in the catalog (migration `20261229120000_rfq_custom_items`):
once buyers have posted such items, an older `api` or `supplier-api` fails to show those requests. Fix forward
instead, or keep those two on this version.

Removing Telnyx (migration `20261229150000_remove_telnyx`): before deploying, check that `SMS_PROVIDER` in
`deploy/.env` isn't `telnyx`, or message-api won't start, and delete the `TELNYX_` lines. The migration drops a
price column that an older message-api needs to send anything, so to go back past it, add the column again
first: `ALTER TABLE "MessageSettings" ADD COLUMN "telnyxSmsPartPrice" DECIMAL(12,4) NOT NULL DEFAULT 0;`

## Seed (once)

```sh
ssh root@187.77.6.137 'cd /opt/stroybazaar/deploy && docker compose -f compose.prod.yaml run --rm \
  -e ADMIN_PHONE=+992900000000 -e SUPPLIER_PHONE=+992900000001 migrate npx prisma db seed'
```

## Messages: SMS, email and push

auth-api sends every code through message-api, which sends it by SMS (OsonSMS), email (SMTP) or push (Expo)
and keeps a log of each message with its cost and delivery: admin-app's **Messages** page. A channel stays
`console` until its provider is set: its messages are then only written to message-api's log, and the
Messages page marks it **log only**. After changing `deploy/.env`, run `docker compose -f compose.prod.yaml up -d`
in `/opt/stroybazaar/deploy`: it recreates the services whose settings changed.

**Key for auth-api.** Generate one and add it to `deploy/.env` as `MESSAGE_API_KEY_AUTH=<key>`:

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Compose gives it to both services. Without it no code can be sent: sign-up and every other code request answer
"We couldn't send the code", and auth-api warns `MESSAGE_API_KEY is not set` at start.

**SMS (OsonSMS).** In `deploy/.env`: `SMS_PROVIDER=osonsms`, `OSONSMS_LOGIN`, `OSONSMS_TOKEN` (the API token
from the OsonSMS account) and `OSONSMS_SENDER` (the sender name OsonSMS registered for us). Add the server's
IP, 187.77.6.137, to the allow list in the OsonSMS account: without it every SMS fails with error 114 in the
Messages log. The page also shows the OsonSMS balance. OsonSMS reaches Tajik numbers only: the other
countries admins allow go through the provider chosen "For other countries" (see "Countries that can sign
in" below).

**Backup SMS (Twilio).** When OsonSMS can't send (it is down, the balance is used up, the IP left
its allow list), an admin switches SMS to Twilio on the Messages page. Nothing switches by itself. Put its
settings in `deploy/.env` ahead of time; they do nothing until an admin switches to it.

- **Twilio:** `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_FROM` (a Twilio number of the account, or
  a sender name of at most 11 letters and digits). Instead of the auth token, an API key (Twilio Console →
  Account → API keys, Standard): `TWILIO_API_KEY` (its `SK…` id) and `TWILIO_API_SECRET`; when either is set,
  message-api signs in with the key and needs both. In the Twilio account: a paid account (trial accounts can't
  send from a sender name), Tajikistan and every other country admins allow turned on in Messaging Geo
  Permissions (else error 21408 in the Messages log), and a sender name Twilio accepts in each (else 21212
  or 21606).
- **Twilio Verify (optional):** with `TWILIO_VERIFY_SERVICE_SID` as well, every code sent through Twilio
  (sign-up, sign-in, first password, reset) goes through Twilio Verify: Twilio makes the code, texts it in its
  own English wording ("Your StroyBazaar verification code is: 123456") and checks it; auth-api keeps its own
  limits. Asking again within 10 minutes resends the same code. To set it up: in the Twilio Console, Verify →
  Services → Create, friendly name "StroyBazaar", code length 6 (the default; the sites only take 6 digits);
  put its Service SID (`VA…`) in `deploy/.env` as `TWILIO_VERIFY_SERVICE_SID` and run
  `docker compose -f compose.prod.yaml up -d` (a plain restart doesn't read `deploy/.env` again). A trial
  account can send Verify codes, but only to its verified numbers (Phone Numbers → Verified Caller IDs). The
  Messages page's test send still uses Twilio's Messages API, which a trial account refuses (error 572006).

After adding or changing a provider's settings, run `docker compose -f compose.prod.yaml up -d` once. Then
the SMS provider card on the Messages page shows it as ready, with its balance in the account's currency
(usually US dollars for a backup), or names the settings it still lacks (never their values). A half set-up
backup doesn't stop message-api.

To switch, pick the provider on the card and press Switch: the next SMS goes through it, with no restart.
Switch back the same way. The card says who switched last, and when. A backup that reaches every country
also carries the numbers of other countries while it is the main provider. Set the backup's price per SMS part
on the Messages page before switching, so the log's costs stay right (it is 0 until set).

`SMS_PROVIDER` is the starting choice, before anyone switches, and the fallback when the chosen provider's
settings are later removed from `deploy/.env`. It must name a provider whose settings are complete: a missing
setting there stops message-api at start, naming the setting. Check after changing it:
`docker compose -f compose.prod.yaml ps message-api` and `docker compose -f compose.prod.yaml logs --tail 20 message-api`.
While message-api is down, no code, email or push goes out.

Try each backup once before it is needed: switch to it on the card, send a test SMS to your own phone from the
Messages page, check that it arrived and that the log shows it sent, then switch back.

**Email (SMTP).** In `deploy/.env`: `EMAIL_PROVIDER=smtp`, `SMTP_HOST`, `SMTP_PORT` (465 with
`SMTP_SECURE=true`, or 587), `SMTP_USER`, `SMTP_PASSWORD` and `EMAIL_FROM` (for example
`StroyBazaar <no-reply@example.tj>`).

**Push (Expo).** The mobile apps record the phone with message-api after every sign-in, once they have an EAS
project:

1. With an Expo account, run `npx eas init` in `apps/mobile-app` and in `apps/supplier-mobile`. Each app gets its
   own project id.
2. Build each app with `EXPO_PUBLIC_EAS_PROJECT_ID=<its project id>` and
   `EXPO_PUBLIC_MESSAGE_API_URL=https://message-api.<BASE_DOMAIN>/v1` and
   `EXPO_PUBLIC_HELP_API_URL=https://help-api.<BASE_DOMAIN>/v1` (the supplier app also
   `EXPO_PUBLIC_AGENT_API_URL=https://agent-api.<BASE_DOMAIN>/v1` and
   `EXPO_PUBLIC_PAYMENT_API_URL=https://payment-api.<BASE_DOMAIN>/v1`; both
   `EXPO_PUBLIC_DELIVERY_API_URL=https://delivery-api.<BASE_DOMAIN>/v1`, `EXPO_PUBLIC_TRACKER_API_URL=https://tracker-api.<BASE_DOMAIN>/v1`; in its `eas.json` build profile, or
   `apps/<app>/.env`). Without a project id the app records no device. Android pushes also need the app's
   Firebase (FCM) key, and iOS an APNs key: add them with `npx eas credentials`.
3. To really send pushes, set `PUSH_PROVIDER=expo` in `deploy/.env`, plus `EXPO_ACCESS_TOKEN` if the Expo
   project has enhanced push security turned on.

**Reading codes while a channel is console:**

```sh
ssh root@187.77.6.137 'cd /opt/stroybazaar/deploy && docker compose -f compose.prod.yaml logs message-api | grep -E "\[(sms|email)\]"'
```

Until SMS is really sent, admins can also turn the SMS code steps off in admin-app (**Sign-in settings**); the
page warns while SMS only goes to the log.

**Countries that can sign in.** Admins choose on admin-app's Settings which countries' phone numbers can
sign up, sign in and be added as staff. Tajikistan is always on, and an admin can't turn off the country of
their own number. Turning a country off signs its people out until it is back on. A country can be ticked
only while an SMS reaches it: through the main provider, or the one picked under **For other countries** on
the Messages page (Twilio; OsonSMS and the log-only console in production reach Tajik numbers only).
Twilio counts every well-formed number as reachable, so the page can't tell whether the account
allows a country. Before turning a country on:

1. Allow the country in the provider's account (Twilio's Messaging Geo Permissions).
2. Send a test SMS from the Messages page to a real number there, and check it arrived and the log shows
   it sent.
3. Edit the Help answers that say only Tajik numbers can be used.

Before the first deploy of this feature (migration `20261228150000_sign_in_countries`), run the read-only
check of production accounts from the repository root:

```sh
ssh root@187.77.6.137 'cd /opt/stroybazaar/deploy && docker compose -f compose.prod.yaml exec -T postgres \
  psql -U stroybazaar -d stroybazaar' < deploy/check-sign-in-countries.sql
```

It lists the accounts whose number fits no country of `packages/shared` `countries.ts` (a country not in the
table, or the wrong length, such as a Tajik number without 9 digits): after the deploy they couldn't sign
in. `(0 rows)` means nobody is locked out. Otherwise put their country or rule into the table (and the
migration's matching list) first. The migration turns on Tajikistan plus the country of every existing
account, so nobody else is locked out on the day it ships.

## Help requests and the Telegram bot

help-api takes requests to StroyBazaar from a Telegram bot and from "Write to us" on the websites and in the apps;
admins answer them on admin-app's **Requests** page. A reply goes back the way the request came: through the bot
for Telegram requests, and under Help → My requests (plus a push to the app) for the others.

1. **Create the bot.** In Telegram, message [@BotFather](https://t.me/BotFather): `/newbot`, a name and a username
   ending in `bot`. BotFather answers with the bot's token. Create a second bot the same way for development:
   Telegram sends a bot's messages either to a webhook or to polling, never both, so one bot can't serve
   production and a developer's machine.
2. **Settings** in `deploy/.env` (never in the repository):
   - `TELEGRAM_BOT_TOKEN=<the production bot's token>`
   - `TELEGRAM_WEBHOOK_SECRET=<a random string>`: Telegram sends it with every update, and help-api refuses updates
     without it. Generate one with the `node -e` line above (letters, digits, `_` and `-` only).
   - `MESSAGE_API_KEY_HELP=<another generated key>`: help-api's key for message-api, for the "you have a reply"
     pushes. Compose gives it to both services. Without it the pushes are only written to help-api's log.
3. `docker compose -f compose.prod.yaml up -d`. On start help-api registers `https://help-api.<BASE_DOMAIN>/telegram`
   as the bot's webhook and sets its commands (`/start`, `/menu`, `/language`); its log says
   `Telegram webhook set to …`. Without `TELEGRAM_BOT_TOKEN` the bot is off and help-api warns at start.
4. On admin-app's **Help** page, point the **Support** link at the bot (`https://t.me/<bot username>`).

Check it: `docker compose -f compose.prod.yaml logs --tail 20 help-api`, then send `/start` to the bot. A reply that
couldn't be delivered (for example, the person blocked the bot) is marked on the request in admin-app.

## Sign-in codes in Telegram

People can connect Telegram on their profile; from then on every sign-in asks for a code. After the password they
choose where it goes, Telegram or SMS, and SMS is the fallback when Telegram refuses. App builds from before this
choice show the code step with nothing sent until the person presses "Send the code again", which goes to
Telegram: update the apps before many people connect Telegram. message-api sends through the same bot: compose gives it
`TELEGRAM_BOT_TOKEN` too, and its Messages page counts Telegram messages (free). Without the token every Telegram
send fails, and the code goes by SMS.

**Turn it on only once SMS really sends.** Every way around a Telegram failure (the automatic SMS, "Send by SMS
instead", password reset) ends in an SMS, so while SMS only goes to the log a connected person could be locked out.
Once admins have chosen a real SMS provider on the Messages page:

1. In `deploy/.env`: `TELEGRAM_BOT_USERNAME=<the production bot's username, without @>` (the bot token is already
   there for help-api).
2. `docker compose -f compose.prod.yaml up -d auth-api message-api`.

Until then the Telegram sections on the profile pages say connecting isn't available yet.

## The suppliers' assistant

agent-api answers suppliers' messages with Claude (Anthropic), paid by use. mcp-server holds its tools; it has no public
address and no secrets. Nothing the assistant prepares is saved until the supplier taps it.

**Before suppliers get it**, run the reading test on about ten real photos (price tags, sacks, handwriting, Tajik): see
"The suppliers' assistant" in `docs/development.md`. Until `ANTHROPIC_API_KEY` is set the button is there, and the
assistant says it isn't available yet.

1. **Key.** On [platform.claude.com](https://platform.claude.com) create a workspace for StroyBazaar, an API key in it, and add
   credit under Billing. When the credit runs out every answer fails, and agent-api's log says so.
2. **A second guard.** In the same workspace set a monthly spend limit a little above the one on admin-app's Settings.
   It also covers a leaked key or a mistake in our own count.
3. In `deploy/.env`: `ANTHROPIC_API_KEY=<the key>`. The model is chosen in the admin app (Settings)
   (`claude-haiku-5-5`, the cheapest, by default). Then `docker compose -f compose.prod.yaml up -d agent-api`.
4. Check it: `docker compose -f compose.prod.yaml logs --tail 20 agent-api mcp-server`, then send a message as a supplier.

**Limits.** admin-app's **Settings** holds the limit for one supplier a day ($1) and for everyone a month ($50), what this
month has cost, and who used the most. Limits are checked before each request to Claude, so the last answer may go a
little over.

**Switching it off.** Untick it on Settings: it stops with the next message, and suppliers are told. Removing the key from
`deploy/.env` (and `up -d agent-api`) does the same without the admin site.

**Privacy.** Messages, photos and the orders the assistant looks at go to Anthropic, which keeps them for up to 30 days; the
chat says so before the first message. We delete a chat with its photos 90 days after its last message.

## Delivery

Suppliers choose and pay their own drivers: `delivery-api`, and `delivery-app`, the drivers' website. To start it:

1. Add `MESSAGE_API_KEY_DELIVERY=<key>` to `deploy/.env`, made with
   `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`, then `docker compose -f compose.prod.yaml up -d`.
2. In admin-app, **Delivery** → **Usual prices**: check the starting sizes and prices. People see their range as a guide.
3. Suppliers add their drivers and pickup addresses on their Delivery page. Every supplier starts with "covered".
4. Turn on a real SMS provider before telling drivers to sign in at `delivery.<BASE_DOMAIN>`: a driver proves their number with a
   code and sees no order without it. Until then suppliers can name a driver and press the steps themselves.

**Coming from the load board** (the first deploy of this version):

1. Back up the database first: the migration changes running orders. Orders on which a buyer was still looking for a driver
   become orders the supplier gives a price for, and open loads are closed.
2. Tell the registered drivers, before the deploy, that the board closes and that a supplier has to add them by phone number. Loads
   they already have can be finished or dropped on the same website.
3. Tell suppliers that buyers can pick up wherever a pickup address is saved, also if pickup was switched off before. Clearing the
   address stops it.
4. Build the new image first, then stop the programs that use the database, so the old version never runs on the new data
   (`docker compose -f compose.prod.yaml stop`, without removing anything; the sites are down for a few minutes), and then `up -d`. The
   old version can't read the new kinds of orders: going back means restoring the backup, not only the old image.
5. Phone apps from before keep working for everything else, but can't accept a delivery price: publish the new versions of both apps with the deploy.

## Payments

Suppliers pay for ads and for the assistant through Alif: `payment-api`. Until it is set up it says "Payments are off" in its log,
nothing can be switched on, and ads and the assistant stay free.

**Before the first real payment**

1. Get from Alif: a **test terminal** (id and password), the current documentation, the fees, and the names of the ways to pay
   our terminal allows. Compare them with what is marked "TO CONFIRM WITH ALIF" in `apps/payment-api/src/alif/client.ts`.
2. On your own computer, put the test terminal in the root `.env`. Alif must reach payment-api for its calls, but doesn't have to:
   payment-api also asks by itself each minute. Pay each way, decline once, and refund each way.
3. Settle with an accountant: receipts for ads and passes, tax, and the terms of payment and refund.

**Switching it on**

1. In `deploy/.env`: `ALIF_URL=https://web.alif.tj`, `ALIF_TERMINAL_ID`, `ALIF_TERMINAL_PASSWORD`, and
   `MESSAGE_API_KEY_PAYMENT=<key>`, made with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Then
   `docker compose -f compose.prod.yaml up -d`.
2. `docker compose -f compose.prod.yaml logs --tail 20 payment-api`: no "Payments are off".
3. If Alif asks for the address it calls: `https://payment-api.<BASE_DOMAIN>/v1/alif/callback`.
4. In admin-app, **Payments** → **Settings**: set the assistant's price for 30 days, above the limit of one pass and Alif's fee.
5. **One small real payment and its refund first.** Switch ads on, give a spot a day price of 1 somoni for a moment, book and
   pay it as a supplier you know, then cancel the booking and see the money come back. Set the price back.
6. Leave on what should be paid for. Bookings made before stay free; each supplier gets the assistant's free days once.

**Every day:** the number beside **Payments** in the menu is refunds an admin must send. Send the money in Alif's or the bank's app:
press **I'll send it now** first (it asks Alif once more), send it, then enter the transfer number. For the accountant, **All payments** has a CSV.

**Switching it off:** untick it in **Settings**. Payments and refunds already started go on. Don't remove Alif's keys while any
payment is "Waiting for payment" or "Alif is returning it": payment-api couldn't ask about it any more.

**Going back to an older version:** once ads are paid for, don't start an image from before payments (`pre-payments` or older): it doesn't know
the booking states "waiting for payment" and "not paid", and pages with such bookings fail. Switch ads off first, and set those bookings to
cancelled in the database.

## Tracking

Suppliers let buyers follow a delivery: `tracker-api`. To start it:

1. Add `MESSAGE_API_KEY_TRACKER` (`openssl rand -hex 32`) to `deploy/.env`. Without it buyers still see everything, but get no pushes.
2. Deploy. Migration `20270106090000_tracking` only adds to the database, and it is off for every supplier until they turn it on.
3. Open `https://tracker-api.<BASE_DOMAIN>/health`; the certificate takes a minute the first time.

Pushes, and tracking in the phone apps, need new releases of both apps with `EXPO_PUBLIC_TRACKER_API_URL`. Versions already installed go on without it.

**The map and the drivers' app.** Migration `20270107090000_positions` only adds to the database. Buyers can mark the delivery place right
after the deploy; the truck appears once drivers use StroyBazaar Driver. The map's pictures come from OpenFreeMap, straight to the buyer's
browser; `MAP_STYLE_URL` in `deploy/.env` points it somewhere else.

**Arrival times by road** (optional; without them buyers see the time the driver gives). On the server:

```sh
cd /opt/stroybazaar/deploy
sh osrm/prepare.sh                 # a minute or two; about 900 MB of memory while it runs, 190 MB on disk afterwards
# add to .env:  COMPOSE_PROFILES=roads   and   OSRM_URL=http://osrm:5000
docker compose -f compose.prod.yaml up -d
```

`osrm` then uses about 130 MB and can't be reached from outside. A few times a year, for new roads: run `prepare.sh` again, then
`docker compose -f compose.prod.yaml restart osrm`. Redeploying keeps `osrm/data`, because the upload leaves the `deploy` folder's other files alone.

**Before StroyBazaar Driver goes to the shops**: `docs/store/driver-app.md`.
