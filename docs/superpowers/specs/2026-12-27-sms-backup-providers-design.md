# Twilio and Telnyx as backup SMS providers: design

Approved by the owner, 2026-12-27. A small change to message-api
([2026-12-27-message-api-design.md](2026-12-27-message-api-design.md)).

## Intent

OsonSMS is the SMS provider for sign-up, sign-in and password-reset codes. If OsonSMS is down (its servers,
our balance, its IP allow list), no code arrives and nobody can sign up or reset a password. The owner wants
Twilio and Telnyx available as **backups** (owner, 2026-12-27): ready on the server, switched to by hand.

## Goals

- `SMS_PROVIDER` takes `twilio` and `telnyx` besides `osonsms` and `console`. Switching is one line in
  `deploy/.env` and `docker compose up -d` (message-api restarts); switching back is the same.
- Both send an SMS, report the parts billed, report delivery, and show their balance on the Messages page.
- A retry never sends the same code twice where the provider lets us prevent it.
- The message log's costs stay right after a switch: each SMS costs its own provider's price.

## Non-goals

- Automatic fallback from OsonSMS to a backup (owner: "make it manual").
- ~~Choosing the provider in the admin site.~~ Changed by the owner the same day: see "Switch in the admin site".
- Numbers outside Tajikistan. New accounts stay Tajik-only (`+992`); the backups send to the same numbers.
- Delivery webhooks. Delivery is polled, as for OsonSMS.

## Approaches considered

1. Automatic backup, order set on the server (`SMS_PROVIDERS=osonsms,twilio`).
2. Automatic backup, backup chosen in the admin site.
3. **Manual switch** (chosen by the owner): `SMS_PROVIDER` gains `twilio` and `telnyx`; someone switches
   when OsonSMS is down. Simplest; codes fail until someone notices, which the owner accepts.

## Design

### Settings (message-api environment; credentials never logged or returned)

| `SMS_PROVIDER` | Required | Optional |
| --- | --- | --- |
| `twilio` | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` | |
| `telnyx` | `TELNYX_API_KEY`, `TELNYX_FROM` | `TELNYX_MESSAGING_PROFILE_ID` |

- `TWILIO_FROM` / `TELNYX_FROM`: an E.164 number of the account (`+1...`) or a sender name (alphanumeric,
  at most 11 characters).
- Telnyx needs a messaging profile for a sender name: a `TELNYX_FROM` that is not a `+` number without
  `TELNYX_MESSAGING_PROFILE_ID` stops message-api at start, naming the setting.
- A missing required setting stops message-api at start naming all of them, never printing a value (as for
  OsonSMS). Compose passes every new variable to message-api, empty by default, so the backups' settings can
  sit in `deploy/.env` ahead of time.
- Twilio authenticates with the Account SID and Auth Token (HTTP Basic). My call: Twilio recommends API keys,
  but one pair is enough for a backup that is rarely on; an API key pair can be added later.

### Twilio (REST API 2010-04-01, read 2026-12-27)

- Send: `POST https://api.twilio.com/2010-04-01/Accounts/{AccountSid}/Messages.json`, form-encoded `To`,
  `From`, `Body`. Success is 201 with `sid` (the provider message id) and `num_segments` (a string; the parts).
- Errors: JSON `{ code, message, more_info, status }`. The error code is Twilio's `code`, else `HTTP_<status>`.
- **Retries:** Twilio's Messages docs promise no idempotency key, so a send is retried only when Twilio
  says it did not take it: HTTP 429 / code 20429 ("aren't processed and are safe to retry"). A timeout, a
  lost connection, a 5xx or an answer that isn't JSON is **not** retried: it may have been sent. Timeouts
  and lost connections still count as "may have been sent" (`maybeSent`), so auth-api keeps the code.
- Delivery: `GET .../Messages/{sid}.json`, `status`: `delivered` → delivered; `undelivered`, `failed`,
  `canceled` → undelivered; anything else (`queued`, `accepted`, `sending`, `sent`, `scheduled`, …) → sent.
- Balance: `GET .../Accounts/{AccountSid}/Balance.json` → `balance` (a string) and `currency` (e.g. `USD`).
  Seen in Twilio's blog, its SDKs and the Account resource's `subresource_uris`, not in an API reference page;
  if it fails, the Messages page says the balance is unknown, as it does today.
- Account steps (owner): a paid (non-trial) account, since trial accounts cannot send from a sender name;
  Tajikistan enabled in Messaging Geo Permissions (else error 21408); a sender name Twilio accepts for
  Tajikistan (21212 / 21606 otherwise).

### Telnyx (API v2, read 2026-12-27)

- Send: `POST https://api.telnyx.com/v2/messages`, `Authorization: Bearer <key>`, JSON `from`, `to`, `text`,
  and `messaging_profile_id` when set. Answer `data.id` (the provider message id) and `data.parts`.
- **Retries are safe:** the request carries `Idempotency-Key: <message-api's message id>` (a cuid, within the
  key's `[A-Za-z0-9_-]{1,255}`). Telnyx replays a successful answer for 24 hours, so a retry after a timeout
  returns the first send instead of sending again. Retried: timeouts, lost connections, HTTP 429, 409
  (code 10036, the first request still in progress), 500, 503 and an answer that isn't JSON. Not retried:
  everything else (bad key, invalid number, destination not allowed, no funds, …).
- Errors: JSON `{ errors: [{ code, title, detail }] }`. The error code is the first error's `code`, else
  `HTTP_<status>`; the message its `detail`, else `title`.
- Delivery: `GET https://api.telnyx.com/v2/messages/{id}`, `data.to[0].status`: `delivered` and `read` →
  delivered; `delivery_failed`, `sending_failed`, `expired`, `failed`, `gw_timeout`, `dlr_timeout` →
  undelivered; anything else (`queued`, `sending`, `sent`, `delivery_unconfirmed`) → sent. (Telnyx's docs list
  two different status sets; the mapping covers both.)
- Balance: `GET https://api.telnyx.com/v2/balance` → `data.balance` (a string) and `data.currency`.
- Account steps (owner): Level 2 verification (needed for a sender name), the sender name on the messaging
  profile, and Tajikistan in the profile's allowed destinations (else error 40309).

### Both

- `serves`: any E.164 number. Who may sign up is still decided by the Tajik-only rule, which stays.
- Each request has the same 12-second limit as OsonSMS. With message-api's two attempts that is at most
  24 s, inside auth-api's 30 s.
- Credentials go only in the `Authorization` header; error messages never include them.

### Delivery check after a switch

The delivery check asks the active SMS provider about **its own** messages only (rows whose `provider` is
the active one). After a switch, OsonSMS's last messages are not looked up at Twilio; they stay "sent".

### Prices

- `MessageSettings` gains `twilioSmsPartPrice` and `telnyxSmsPartPrice` (TJS per part, default 0, so a
  backup's cost reads 0 until an admin sets its price). `smsPartPrice` stays and is OsonSMS's (and the console's).
- The Messages page's prices card shows the three SMS prices (OsonSMS, Twilio, Telnyx) and the email price.
- Each SMS's cost is its parts × its provider's price. Messages already sent keep their cost.

### Balance

The overview's balance gains `currency`: `TJS` for OsonSMS, the provider's currency for Twilio and Telnyx.
The Messages page shows the amount in that currency.

### Docs

- `deploy/README.md`: the backups, their settings and account steps, how to switch and switch back, setting
  the backup's price.
- `docs/development.md`: the new variables.
- Comments that say OsonSMS is the only SMS provider (`packages/shared/src/phones.ts`, admin-api's and
  auth-api's schemas, auth-api's `message-api.ts`) say the Tajik-only rule stays while the backups exist.

## Switch in the admin site (owner, 2026-12-27, after the first review)

The owner asked for a switch on admin-app's Messages page, so a switch needs no `.env` edit or restart.

- message-api builds, at start, every SMS provider (OsonSMS, Twilio, Telnyx) whose settings are complete. One
  whose settings are incomplete is listed with the settings it lacks (names only) and **no longer stops
  message-api**, unless `SMS_PROVIDER` names it.
- The admins' choice is stored in the database (one row: provider, when, which admin). Each SMS goes through
  the chosen provider; the next SMS after a switch already does. `SMS_PROVIDER` is only the starting choice
  until an admin switches, and the fallback if the chosen provider is no longer ready (its settings were
  removed), with a warning in the log.
- The Messages page has an **SMS provider** card: each provider, ready or "not set up: needs …", its balance,
  the active one marked, a Switch button, and who switched last and when. Only ready providers can be chosen.
  A choice that isn't ready is refused (422 `PROVIDER_NOT_READY`).
- The delivery check asks every ready provider about the SMS it sent itself, so switching back and forth loses
  no delivery reports.
- My calls: only SMS gets a switch (email and push have one real provider each); "log only" (console) is not
  offered, so an admin can't turn real SMS off by accident; only admins can switch.
- Credentials still live only in `deploy/.env`; adding them still needs one restart.

## Sources

- Twilio: https://www.twilio.com/docs/messaging/api/message-resource,
  https://www.twilio.com/docs/usage/twilios-response, https://www.twilio.com/docs/api/errors/20429,
  https://www.twilio.com/docs/api/errors/21212, https://www.twilio.com/docs/api/errors/21408,
  https://www.twilio.com/docs/iam/api/account,
  https://www.twilio.com/en-us/blog/check-twilio-account-balance-javascript
- Telnyx: https://developers.telnyx.com/api/messaging/send-message,
  https://developers.telnyx.com/api-reference/messages/retrieve-a-message.md,
  https://developers.telnyx.com/api/account/get-user-balance,
  https://developers.telnyx.com/docs/messaging/messages/alphanumeric-sender-id,
  https://developers.telnyx.com/docs/messaging/messages/error-codes.md
