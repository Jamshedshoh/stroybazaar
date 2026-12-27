# Message API (message-api)

## Intent and why

The owner wants **one service that sends SMS, push notifications and email** for the rest of StroyBazaar, so
that third-party providers are easy to plug in, add and switch without touching the services that send.

The longer aim, in the owner's words: the API is to be *versatile*, so that later on StroyBazaar can **cut
SMS and email costs by moving slowly to push notifications** for people who have a mobile app installed, and
can have **2FA by the installed mobile app**. Push notifications go to users of the mobile apps, identified
by their devices.

**This first version is delivery only** (owner's decision, 2026-12-27): the service, its providers, the
devices the apps record, and a log of every message with its cost. Nothing moves to push yet; the log is what
shows where the money goes before anything is moved.

Why now: auth-api's SMS and email senders only write to its log (deploy/README.md: "Plug in a real SMS and
email provider before real users sign up"). OsonSMS is the SMS provider for Tajik numbers (owner, 2026-12-27).

Success looks like:
- sign-up, sign-in and password-reset codes reach Tajik phones through OsonSMS, and emailed codes arrive;
- a test push from the admin site reaches a phone that has the buyer or supplier app;
- the admin sees every message, whether it went out, what it cost, and the OsonSMS balance;
- adding a second provider means one new provider in message-api and its settings, and nothing in auth-api or
  the apps.

## Goals

1. A new service, **message-api** (port 4005, `message-api.<BASE_DOMAIN>` in production), built like the other
   APIs (Express, the shared `ApiRouter`, Prisma on the shared Postgres, OpenAPI docs at `/docs`).
2. Three channels, each sending through a provider chosen by configuration:
   - **SMS**: OsonSMS, or the console provider;
   - **email**: SMTP, or the console provider;
   - **push**: the Expo push service, or the console provider.
3. **auth-api sends every code through message-api** instead of its console senders. A code that could not be
   sent gets an honest error instead of "code sent". New accounts take only Tajik numbers, which OsonSMS can
   reach.
4. **Devices**: the buyer app (mobile-app) and the supplier app (supplier-mobile) record the phone and its push
   address for the signed-in account, and remove it on sign-out.
5. **A message log**: every message with its channel, provider, purpose, calling service, result, SMS parts
   and cost; delivery results filled in later from OsonSMS and Expo.
6. **A Messages page in the admin site**: the log, this month's totals and cost per channel, which provider each
   channel uses, the OsonSMS balance, the prices, and a test send.

## Non-goals (this version)

- Choosing the channel automatically, or sending codes by push instead of SMS or email. This is the next step,
  and the request shape leaves room for it (see Sending).
- Approving sign-ins from the app (2FA by app). It is a new sign-in feature with its own design later; the
  device records here are built so it can use them.
- Marketplace notifications (new requests, quotes, order changes). No event sends a message yet.
- Bulk or marketing sends, scheduled sends, a sending queue.
- OsonSMS's Telegram channel (`channel=telegram`).
- Choosing providers or entering credentials in the admin site. Both are configuration on the server.
- A second SMS provider for numbers outside Tajikistan. Until there is one, new accounts take only Tajik numbers.
- Translating the code texts. They stay as today ("StroyBazaar code: 123456").

## Anti-goals (a failure even if it works)

- A code that never arrives while the site says it was sent.
- Codes readable by anyone afterwards once a real provider sends them: not by admins in the message log, not in
  any server log, and not in OsonSMS's account pages.
- Any part of a provider's credentials in logs, code, the repository or an API response.
- Services that know about providers: adding or switching a provider must not change auth-api or the apps.
- A phone that keeps getting someone's push after they signed out, or after someone else signed in on it.

## Constraints (how the system works today)

- **auth-api** has `SmsSender` and `EmailSender` interfaces (`apps/auth-api/src/sms.ts`, `email.ts`) with only
  console implementations, injected through `createApp(options)`. Codes are sent at six places:
  - sign-up (`routes/signup.ts`);
  - first password setup (`routes/auth.ts`, `/auth/otp/request`);
  - the sign-in code step (`routes/password.ts`, `sendLoginCode`);
  - password reset, by SMS or email (`routes/password.ts`);
  - email sign-in (`routes/email.ts`);
  - adding an email to an account (`routes/email.ts`, `/auth/email/link/request`). Codes last 5 minutes and requests are throttled per target.
- Password reset already answers "no account" for unknown numbers and emails, so reporting a failed send
  reveals nothing new.
- **Phones** are stored in E.164 from any country (`+992925550101`).
- **No service calls another** today; they share the database. Sign-in tokens are JWTs signed with
  `JWT_SECRET` and checked by `@stroybazaar/server`'s `authenticate`; routes declare `access`
  (`public`, `authenticated` or a list of roles). media-api already serves both apps and admins this way.
- **admin-api** reports `smsDelivery` (`log` or `provider`) on the sign-in settings page from its own
  `SMS_PROVIDER` variable (`apps/admin-api/src/routes/settings.ts`).
- **Deploy**: one image; Compose services behind the n8n project's Traefik; hostnames under
  `187-77-6-137.sslip.io`; secrets in `/opt/stroybazaar/deploy/.env` (mode 600).
- **Migrations** are hand-written and applied with `prisma migrate deploy`, never `migrate dev` (it drops the
  raw-SQL GIN index `Product_specs_gin`).
- **Apps**: both are Expo SDK 51. Neither has `expo-notifications`, and neither `app.json` has an EAS
  `projectId` (needed for Expo push addresses). The buyer app has no iOS bundle id or Android package yet;
  the supplier app's is `tj.stroybazaar.supplier`.

### OsonSMS (protocol 2.0.2 of 08.02.2026, PHP sample, Swagger 1.0.3)

- Send: `GET https://api.osonsms.com/sendsms_v1.php` with header `Authorization: Bearer <token>` and query
  `from` (registered sender name), `phone_number` (`992XXXXXXXXX`), `msg`, `login`, `txn_id` (unique per message),
  optional `is_confidential=true`, which keeps the text out of OsonSMS's database and account pages.
- Success is HTTP 201 with `status=ok`, `txn_id`, `msg_id` and `smsc_msg_parts` (how many SMS parts were billed).
- Errors are `{ error: { code, msg, timestamp, error_type? } }`, where the Swagger gives
  `error_type: fatal | retriable`. Codes: 100 missing field, 105 account blocked, 106 bad authorization,
  107 wrong sender, 108 duplicate `txn_id` (HTTP 409), 109 cannot store, 112 send error, 113 cannot reach the
  SMS centre, 114 **server IP not on OsonSMS's allow list**, 119 balance used up (HTTP 402).
- The connection and answer time limit is 20 s. After a timeout the same request may be sent again with the
  same `txn_id`, and the SMS is not sent twice.
- Status: `GET query_sms.php`, with the same Bearer header and query `login`, `msg_id` and `txn_id`. The protocol's
  error text names only `login` and `msg_id` as required, while the Swagger wants a `txn_id` unique to each query.
  So send a fresh `txn_id` per query (my call: it satisfies both). The answer is HTTP 200 with `status` (protocol)
  or `message_state` (Swagger), so read whichever is present. The states are ENROUTE, ACCEPTED, DELIVERED,
  EXPIRED, DELETED, UNDELIVERABLE, REJECTED and UNKNOWN.
- Balance: `GET check_balance.php`, with the same Bearer header and query `login` plus a fresh `txn_id` (its
  error text names both). It returns `balance`.
- `txn_id` limits are not documented. The sample uses PHP `uniqid('sms-', true)`, about 27 characters including
  `-` and `.`. message-api's message ids (cuid: 25 lowercase letters and digits) are shorter and plainer.
- The Swagger's older `str_hash` signature is not used: the owner's sample and the 2026 protocol use the token.
- Price "from 0.05 somoni" per SMS, depending on monthly volume (osonsms.com).
- Sources:
  - the protocol: https://osonsms.com/docs/sms-api-documentation.pdf (version 2.0.2, read 2026-12-27);
  - the Swagger: https://app.swaggerhub.com/apis/OsonSMS/OsonSMS/1.0.3;
  - the PHP sample: https://osonsms.com/docs/osonsms-sample-php.zip.

  Tests use answers shaped exactly as the protocol's tables give them.

### Expo push

- `POST https://exp.host/--/api/v2/push/send` with up to 100 messages
  (`to: ExponentPushToken[…]`, `title`, `body`, `data`). It answers one ticket per message
  (`ok` with an id, or `error` with details such as `DeviceNotRegistered`).
- Receipts come from `POST https://exp.host/--/api/v2/push/getReceipts` about 15 minutes later.
  `DeviceNotRegistered` means the address is dead and is dropped.
- An optional access token (`Authorization: Bearer`) restricts who can push to the project. It is free.

## Approaches

1. **A separate service, message-api** (chosen by the owner, 2026-12-27). Providers, devices and the log live
   in one place; services call it with a service key; the apps call it with their normal sign-in token. It
   costs one more container, and it adds the first service-to-service call: if message-api is down, codes
   cannot be sent.
2. **A shared package each service includes.** It is simpler to run, but every sending service needs the
   provider credentials, and there is no single place to switch providers, which is the point of the request.
3. **Option 1 plus a sending queue** with a worker, retries and scheduled sends. It is more robust for bulk sends
   later, but it adds delay and moving parts for codes, where the person is waiting and must hear at once if
   sending failed. A queue can be added inside message-api later without changing its callers.

## Design

### Sending (for services)

`POST /v1/messages`, called with a **service key** in an `X-Service-Key` header. Each calling service has its
own key (`MESSAGE_API_KEYS`, e.g. `auth-api=<key>`), so the log records which service sent a message and a
leaked key can be replaced on its own. In this version only auth-api calls it, and the admin site's test send
goes through the admin routes below.

The request names one channel and one recipient:

- `channel`: `sms`, `email` or `push`;
- `to`: a phone (SMS), an email address (email), or a user id (push: every current device of that user,
  optionally only the buyer or supplier app);
- `purpose`: what the message is for, e.g. `signup_code`, `password_setup_code`, `login_code`,
  `password_reset_code`, `email_login_code`, `email_link_code`, `test`. Purposes are what the log groups costs by;
- the content: `text`, plus `subject` for email and `title` and `data` for push;
- `confidential`: the message carries a code (see Log);
- `userId`, when the caller knows whose message it is, so the log links to the account.

It answers once the provider has answered: the message id, the provider and the number of SMS parts. Or it
answers an error the caller can act on: **country not served** (an SMS to a number no configured provider
covers), **no devices** (push to a user without any), **not sent** (with whether trying again may help), or
**channel not set up**.

`channel` is one value now. The next step, choosing push when the user has the app and falling back to SMS,
can accept a list of channels in order without breaking callers that send one.

**Retries**: a retriable failure or a timeout is retried once with the same message id. The message id is
OsonSMS's `txn_id`, so OsonSMS never sends it twice; a 108 "duplicate" on the retry means the first attempt
went through. Fatal failures (wrong sender, bad authorization, blocked account, no balance, IP not allowed) are
not retried, and they show on the admin page.

### Providers

Each channel has one active provider, chosen by message-api's configuration. Credentials live only in its
environment:

| Channel | Choice | Settings |
| --- | --- | --- |
| SMS | `SMS_PROVIDER=osonsms` or `console` | `OSONSMS_LOGIN`, `OSONSMS_TOKEN`, `OSONSMS_SENDER` |
| Email | `EMAIL_PROVIDER=smtp` or `console` | `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_FROM` |
| Push | `PUSH_PROVIDER=expo` or `console` | `EXPO_ACCESS_TOKEN` (optional) |

- **console** is the default when nothing is set, in development and in production alike. It writes the whole
  message, codes included, to message-api's log, as auth-api does today. This is my call: until OsonSMS and SMTP
  are set up, the live site's codes are read from that log (deploy/README.md), and masking them would stop
  sign-up and resets there. The admin page warns while any channel is log only. Once a real provider is
  active, codes no longer reach any log.
- A provider declares the **phone numbers it serves**. OsonSMS serves `+992`; console serves all. An SMS to a
  number no active provider serves is refused as "country not served". It is a safety net: new accounts can
  only have Tajik numbers (see Tajik numbers only).
- **OsonSMS** sends as in Constraints, with `phone_number` being the E.164 number without its `+`, and
  `is_confidential=true` for confidential messages. It reads `smsc_msg_parts` for the cost. Its balance and
  status requests serve the admin page and the delivery check. The server's IP (187.77.6.137) must be on
  OsonSMS's allow list, an owner step.
- **SMTP** works with any mailbox or sending service the owner picks (this is my call: it ties StroyBazaar to
  no email company). nodemailer or equal.
- **Expo** sends to each device's push address and keeps the ticket for the receipt check.

Adding a provider later means writing it against the channel's provider interface and adding its settings.
Callers don't change.

### Devices (for the apps)

The apps call message-api with the person's normal sign-in token (`access: "authenticated"`):

- `POST /v1/devices` records the phone: a **device id** the app makes once and keeps on the phone, which app it
  is (`buyer` or `supplier`), the platform (`ios`, `android`), the Expo push address and the app version. It is
  sent after every sign-in and every app start while signed in, because push addresses can change. A device id
  belongs to one account at a time: if someone else signs in on that phone, it moves to them.
- `DELETE /v1/devices/{deviceId}` removes it on sign-out. Only the device's own account can remove it.
- Each record keeps the account's **token version** at the time it was recorded. Pushes skip devices with an
  older version, so "log out everywhere", a password change and a password reset also stop pushes to every phone
  until it signs in again.
- Dead addresses (Expo's `DeviceNotRegistered`) are removed by the delivery check.

In the apps (both):
- add `expo-notifications` and `expo-device`;
- after a successful sign-in, ask once for permission to send notifications (my call). Declining changes
  nothing else; that phone simply has no push address;
- record the device as above, and remove it on sign-out;
- a push shows as a normal notification, and tapping it opens the app (no deep links yet).

Each app needs an **EAS project id** (an Expo account and `eas init`, an owner step) for push addresses. Testing
works in Expo Go on SDK 51. Store builds later need Firebase (Android) and Apple push credentials in EAS.

### Log

Every send is a row:
- when, the channel, provider, purpose and calling service;
- the account (if known) and the recipient (the phone, the email address, or the device);
- the text, subject or title;
- the result: sent or failed, then delivered or not delivered once known;
- the provider's message id, the SMS parts and the cost, with the error code and text on failure.

- **Confidential** messages (every code) are stored with the code masked (runs of 4 or more digits become
  `••••`). They are sent to OsonSMS as confidential, and the console provider still prints them in full in
  development.
- **Cost** = SMS parts × the price per SMS part at the time of sending. The admin sets the prices: per SMS part
  (OsonSMS starts at 0.05 somoni), and per email (default 0). Push is free.
- **Delivery check**: a loop in message-api, every few minutes. It asks OsonSMS for the state of SMS sent in the
  last 24 hours that have no final state yet, and fetches Expo receipts for pushes older than 15 minutes. Email
  has no delivery report: accepted by the SMTP server counts as sent.

### Admin site: Messages page

It is a new page in admin-app (admins only), reading message-api with the admin's own sign-in token.
- **Overview**: for each channel, its provider. "Log only" is a warning, as the sign-in settings page warns
  today. Then this month's messages, failures and cost, and the OsonSMS balance, read live.
- **Log**: newest first, filtered by channel, result, purpose and dates, with a search by phone or email. Codes
  show masked.
- **Prices**: price per SMS part and per email.
- **Test send**: the admin picks a channel, enters a phone, an email address or an account (push), and a text,
  and sees the result.
- The sign-in settings page's "SMS only goes to the log" warning reads message-api's SMS provider instead of
  admin-api's `SMS_PROVIDER`, which is removed.

### auth-api

- Its console senders are replaced by a message-api client (`MESSAGE_API_URL`, `MESSAGE_API_KEY`) behind the
  same injected interfaces, so tests keep passing in fakes.
- The six places that send codes pass a purpose and `confidential: true`.
- When a code cannot be sent, auth-api withdraws the code it just issued, so trying again isn't throttled. It
  answers an error saying so: "We couldn't send the code. Try again in a minute." The sign-in forms on the
  websites and in both apps show it.

### Tajik numbers only

Owner's decision, 2026-12-27. OsonSMS reaches only Tajik numbers, so new accounts take only Tajik numbers for now
(`+992` and 9 digits). Otherwise an account could exist that can never get a code: no sign-up, no sign-in code
step, no first password setup, no reset by SMS.
- Buyer sign-up (auth-api) and adding supplier staff (admin-api `routes/staff.ts`) refuse other numbers with a
  clear message ("Only Tajik phone numbers (+992) can be used for now").
- The rule lives in one place in `@stroybazaar/shared`, so it can be lifted when a second SMS provider is added.
- Signing in, and everything else that only looks an account up, keeps accepting any E.164 number. All 8
  production accounts had Tajik numbers on 2026-12-27, so no one is locked out.

### Deploy and development

- A new `message-api` Compose service on port 4005, with a Traefik router for `message-api.<BASE_DOMAIN>` (the
  apps reach it there). It gets the shared API settings plus the provider settings and `MESSAGE_API_KEYS`.
- auth-api gets `MESSAGE_API_URL=http://message-api:4005/v1` and its key. admin-app gets `MESSAGE_API_URL`.
- The apps get `EXPO_PUBLIC_MESSAGE_API_URL`.
- The deploy README's "SMS and email" section becomes the steps to turn on OsonSMS, SMTP and Expo.
- Local development runs message-api on 4005 with console providers, and is added to docs/development.md.

### Rough data (exact schema left to the builder)

- **Device**: device id, user, app, platform, push address, app version, token version, last seen.
- **Message**: as in Log.
- **Message settings**: price per SMS part, price per email.

## Owner steps (outside the code)

- **OsonSMS**: the login, token and registered sender name go in `deploy/.env`. Add the server IP 187.77.6.137
  to the allow list in the OsonSMS account.
- **Email**: an SMTP mailbox or sending service, and its settings in `deploy/.env`.
- **Expo**: an Expo account and an EAS project for each app, and later Firebase and Apple push credentials for
  store builds.

## Left to the builder

The exact schema, route paths and error codes; the masking rule's details; the delivery-check interval; the
time limits (the OsonSMS limit is 20 s); nodemailer settings; the console provider's output; how the apps
store the device id; tests for each provider against recorded answers; and how the generated API types
include message-api.
