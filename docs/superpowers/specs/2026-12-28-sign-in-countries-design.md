# Sign-in countries — design

Date: 2026-12-28. Branch `sign-in-countries`, built on the unmerged `telegram-sign-in`.

## Intent

Today only Tajik numbers (+992) can sign up or be added as supplier staff. The reason is that OsonSMS, the SMS provider, reaches no other country. The phone fields show a fixed grey +992.

The owner wants admins to choose, on admin Settings, which countries' phone numbers can be used. The choice comes from a list built into the platform and applies to everyone: buyers, supplier staff and admins. Turning a country on has to actually work, so SMS must reach it. Sign-up codes, password-reset codes and most sign-in codes go by SMS.

## Decisions the owner made

- **Who.** Buyers, supplier staff and admins: every phone that signs in, signs up, resets a password or is added as staff.
- **SMS reach: routing by country.**
  - Tajik numbers keep going through the main provider (OsonSMS).
  - A second choice on the Messages page, "for other countries" (Twilio, Telnyx or none), carries every number the main provider doesn't reach.
  - Settings only lets admins turn on countries that some configured provider reaches.
- **The list** includes Canada (added by the owner).
- **Turning a country off locks its people out until it is back on.**
  - They can't sign in, and their current sessions stop working.
  - Their accounts and data are untouched; turning the country back on lets them sign in again.

## Goals

- An admin turns countries on and off on Settings → Sign-in, and the change applies at once everywhere.
- Every phone field (sign-in, sign-up, forgot password, admin "add staff") offers the allowed countries, and accepts only their numbers.
- Every SMS goes through the cheapest configured provider that reaches the number.
- With only Tajikistan on, everything looks and behaves exactly as today.

## Non-goals

- Countries outside the built-in list. Adding one later is a code change: one row in the table.
- A provider per country, beyond "main" and "other countries".
- Changing anyone's phone number.
- Geo-blocking by IP. Only the phone number's country counts.
- Email sign-in (there is none).

## Anti-goals (a failure even if it works)

- An admin locks every admin out, including themselves.
- A country is on, but its people can never get a code, so they sign up and are stuck.
- US numbers get in because Canada is on (both use +1).
- Tajik SMS start going through the pricier Twilio or Telnyx once another country is on.

## The built-in country list

The list lives in `packages/shared`, as one table every service and client uses. Each row has:
- an id (ISO 3166 alpha-2, lower case);
- the calling code;
- the national number's length;
- how to tell it apart where a calling code is shared;
- names in en, ru and tj.

Start with:

| Country | Code | Notes |
|---|---|---|
| Tajikistan | +992 | always on; 9 digits |
| Uzbekistan | +998 | |
| Kyrgyzstan | +996 | |
| Kazakhstan | +7 | told apart from Russia by the digit after +7 (6 or 7) |
| Russia | +7 | other +7 numbers |
| Turkmenistan | +993 | |
| Afghanistan | +93 | |
| China | +86 | |
| Turkey | +90 | |
| United Arab Emirates | +971 | |
| Canada | +1 | only Canadian area codes (built-in list), so US and Caribbean numbers aren't taken as Canadian |

- My call: a hand-written table, with no new dependency such as libphonenumber. A dozen rows and Canada's area codes are easy to check by eye, and the table runs unchanged in the Expo apps.
- The exact lengths and prefixes are the builder's, from the countries' numbering plans.
- A number that matches no row is "not a country StroyBazaar serves".

My call: Iran, from my first proposal, is left out. Twilio and Telnyx are US companies and can't send SMS there, so it could never be turned on.

## Where it is stored

- `AuthSettings` gets the allowed country ids, defaulting to `["tj"]`. It is the same row as the sign-up and sign-in code switches, and is read fresh as those are.
- My call, so nobody is locked out on the day this ships: the migration turns on Tajikistan plus every built-in country that an existing account's phone belongs to. Until 2026-12-27, sign-up and "add staff" took any number, so such accounts may exist.
- Tajikistan can't be turned off: the server always adds it back.
- `loadAuthSettings` returns the list, and a shared helper answers "is this phone allowed": its country is in the table and in the list.

## Checks

**auth-api** refuses a number that isn't allowed, with `403 COUNTRY_NOT_ALLOWED` and a message naming the country. If the number matches no row, the message is the general one. This applies at:
- sign-up request and confirm;
- password sign-in;
- one-time code request and verify;
- password reset request and confirm.

These replace today's Tajik-only rule (`isTajikPhone`) on sign-up.

**Sessions.** The shared `authenticate` step, which every service runs and which already re-reads the user on every request, also checks the user's phone country. If it is off, it answers `401 UNAUTHORIZED`. The websites and apps already treat that as "signed out", so their next sign-in shows the refusal. Token renewal refuses the same way.
- Whether `authenticate` reads the setting on every request or caches it for at most 30 seconds is the builder's call.

**admin-api "add staff"** accepts only allowed numbers, replacing its Tajik-only rule.

**Saving the list (admin-api `PUT /settings/auth`):**
- unknown ids answer 422;
- a list without the saving admin's own country is refused with `409 OWN_COUNTRY`, so an admin can't lock themselves out;
- Tajikistan is always kept.

**Reach is checked on the Settings page, not by admin-api.** My call:
- Only message-api knows which providers are set up, and admin-api has never called it.
- A server check would add a new service key and a new failure mode: saving the code switches would fail while message-api is down. That isn't worth it for a page only admins use.
- The gap a stale page or a later provider change could open is covered by warnings instead. Settings shows "on, but no provider reaches it". The Messages page warns when "for other countries" is set to none while countries beyond Tajikistan are on.
- Any SMS to an unreached country is still refused (`COUNTRY_NOT_SERVED`), and people with Telegram connected still get sign-in codes.

Telegram codes need no change: whether someone may sign in is decided before any code is sent.

## SMS by country (message-api)

- The Messages page keeps today's choice of the main SMS provider. It gets a second choice, "For other countries": none, Twilio or Telnyx (only ready ones can be picked). This is stored next to today's choice (`SmsProviderChoice`).
- Each SMS goes through:
  1. the main provider, if it reaches the number (`serves`);
  2. else the other-countries provider, if one is set and it reaches the number;
  3. else `422 COUNTRY_NOT_SERVED`, as today.
- Prices: each provider's part price already exists, and costs are recorded per message as today.
- message-api answers admins with which built-in countries it can reach right now (main or other-countries provider). The Settings page uses that answer.
- The console provider (it writes the SMS to the log) reaches every number in development.
- My call: in production (`NODE_ENV=production`), the console counts as reaching Tajik numbers only.
  - Production runs it as the main provider until real SMS arrives. Without this rule, Settings would offer every country, and their codes would only reach a log.
  - It also means a console main provider never catches another country's SMS before the "other countries" provider gets it.

## Admin Settings → Sign-in

```
Countries that can sign in
Numbers from these countries can sign up, sign in and be added as staff.
Turning a country off signs its people out until it is back on.

[x] Tajikistan (+992)        always on
[ ] Uzbekistan (+998)
[ ] Canada (+1)              no SMS provider reaches it: choose one "for other countries" on Messages
...
[Save]
```

- The list is part of the existing Sign-in card's form, saved with the two code switches.
- A country no provider reaches can't be ticked, and says why. If it is already on but no longer reached (the provider was switched since), it stays ticked with a warning.
- The admin's own country can't be unticked, and says why.

## Phone fields

- auth-api answers anyone, signed in or not, with the allowed countries' ids: `GET /auth/countries`. The websites and apps take the names and codes from the shared table.
- With only Tajikistan allowed, the fields look exactly as today: grey +992 and the rest of the number.
- With more, the grey code becomes a picker of the allowed countries, Tajikistan first and the rest in the page's language order:
  ```
  Phone number
  [ +992 Tajikistan ▾ ][ 92 555 01 01          ]
  ```
- Pasting or autofilling a full international number picks its country.
- Screens:
  - the shared website sign-in (`packages/ui` sign-in), on three websites;
  - the buyer app's sign-in;
  - supplier-mobile's sign-in;
  - the admin "add staff" field.
- The picker's look in the apps (a list sheet or a simple menu) is the builder's.
- `phoneFromField` and `phoneRest` take the chosen country instead of the fixed +992.

## Texts

New texts in en, ru and tj: the Settings list and its notes, the picker, the refusal messages and the Messages page choice. Tajik and Russian need a native read before release, as for every feature.

## Left to the builder

- The numbering-plan details per country, including Canada's area codes.
- Caching the setting in `authenticate` (fresh, or 30 seconds at most).
- The apps' picker look.
- The order of countries after Tajikistan.
- The exact route paths and schema names, following each service's conventions.
- Tests, with these at least:
  - Turning a country off signs its people out, and they get back in once it is on again.
  - A US number is refused while Canada is on.
  - Russian and Kazakh +7 numbers are told apart.
  - Saving without your own country is refused.
  - Tajik SMS stay on OsonSMS while another country goes through the other provider.
  - With only Tajikistan on, the existing sign-in tests pass unchanged.

## Release

- Production SMS is still console (log-only). Countries beyond Tajikistan need the real OsonSMS plus a Twilio or Telnyx account set up for "other countries". Both are the owner's to arrange.
- Until then, Settings shows those countries as unreachable.
- Before turning a country on, send one real test SMS to a number there. Twilio and Telnyx count every well-formed number as reachable, but delivery varies by country.
- Before deploying (my call), run a read-only check of production for accounts whose phone matches no row of the table, or breaks its country's rule (for example, a Tajik number that isn't 9 digits). If there are any, their country or rule goes into the table first, so the deploy locks nobody out. This is done together with the owner at deploy time.
