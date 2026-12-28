# Sign-in countries — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admins choose, from a built-in list, which countries' phone numbers can sign up, sign in and be added as staff. SMS go through the main provider, or a second one "for other countries". Turning a country off signs its people out until it is back on.

**Architecture:**
- **Shared table.** One country table in `packages/shared` answers which country a number belongs to and whether it is whole. Every service and screen uses it.
- **Storage.** The allowed list lives on the `AuthSettings` row.
- **Checks.** auth-api refuses numbers from countries that are off. The shared `authenticate` step signs out sessions from them. admin-api saves the list, with guards.
- **SMS.** message-api routes each SMS by country and says which countries it reaches.
- **Phone fields.** The five apps' phone fields get a country picker that appears once more than one country is on.

**Tech Stack:** Prisma 6.19 on Postgres; Express + zod services (`@stroybazaar/server` ApiRouter); Next.js 16 server actions; Expo apps with @tanstack/react-query 5; vitest + supertest.

**Spec:** `docs/superpowers/specs/2026-12-28-sign-in-countries-design.md`

## Global Constraints

**Countries and checks**
- Ids are ISO 3166 alpha-2, lower case: `tj uz kg kz ru tm af cn tr ae ca`, in that order. No other countries; no new dependency (the table is hand-written).
- Tajikistan (`tj`) is always allowed. Saving never removes it, and reading always includes it.
- Refusals:
  - 403 `COUNTRY_NOT_ALLOWED` with `details.country`: the id, or null for a number of no listed country.
  - 422 `PHONE_INCOMPLETE` with `details.country`: the right country but the wrong number of digits.
  - 409 `OWN_COUNTRY` with `details.country`.
  - message-api's 422 `COUNTRY_NOT_SERVED` is unchanged.
- A session whose phone country is off gets 401 `UNAUTHORIZED` from every service. `authenticate` reads the settings fresh on every request (my call: no cache, so the change is immediate and the tests are exact).

**Screens and texts**
- With only Tajikistan on, every phone field looks as today: grey `+992`, placeholder `92 555 01 01`.
- Every new text is in English, Russian and Tajik. New supplier-app keys are copied into supplier-mobile's dictionaries; its parity test checks this.

**Working rules**
- Prisma:
  - Write the migration with `prisma migrate diff --from-schema-datamodel <old> --to-schema-datamodel <new> --script`, then apply it with `prisma migrate deploy`.
  - Never run `migrate dev`, `migrate reset` or `prisma format`.
  - Run `pnpm api:types` after any service's schemas change.
- Files use CRLF (git autocrlf). Edit without changing line endings, and don't reformat whole files.
- The owner's dev servers may be running from this folder: don't stop them. Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Saving Settings keeps every country already on.** Disabled checkboxes send nothing, so the admin's own country and Tajikistan need hidden inputs. Saving the Sign-in card untouched must keep every country that was on. Tested by Task 8 "Tajikistan and your own country are on and can't be unticked" and Task 5 "saving without countries keeps them"; the browser check confirms the hidden inputs.
2. **A signed-in person is signed out once their country is turned off.** Their next request to any service answers 401, so the sites and apps show sign-in, not an error. (Task 3 "turning a country off signs its people out, and back on lets them in".)
3. **A mistyped Tajik number gets "check the number", not "country not served".** (Task 4 "a Tajik number with a digit missing is incomplete, not foreign".)
4. **While message-api is down, Settings still saves.** The code switches save, and no country that is off can be ticked. (Task 8 "reach unknown: countries that are off can't be ticked".)
5. **The migration on a database with no `AuthSettings` row** writes today's switch defaults (sign-up code on, sign-in code off) next to the countries it finds. (Task 2 "the migration turns on Tajikistan and the countries of existing accounts".)

---

### Task 1: The country table and phone-field helpers (shared)

**Files:**
- Create: `packages/shared/src/countries.ts`, `packages/shared/src/countries.test.ts`
- Modify: `packages/shared/src/phone-field.ts`, `packages/shared/src/phone-field.test.ts`, `packages/shared/src/index.ts`

**Interfaces:**
- Produces (`countries.ts`):
  - `COUNTRY_IDS` (as const) and `CountryId`. `HOME_COUNTRY: CountryId = "tj"`.
  - `interface Country { id; code: string /* "+992" */; length: number /* digits after the code */; starts?: readonly string[] /* +7 and +1 only */; placeholder: string; names: Record<Locale, string> }`. `COUNTRIES: readonly Country[]` in `COUNTRY_IDS` order.
  - `isCountryId(id: string): id is CountryId`, `countryById(id: CountryId): Country`, `examplePhone(c: Country): string` (the code plus the placeholder's digits).
  - `countryByPrefix(phone: string): Country | null`: the country whose code begins the number. It also uses the next digits when a code is shared. Length is not checked.
  - `phoneRefusal(phone: string, allowed: readonly string[]): null | { reason: "unknown" } | { reason: "notAllowed"; country: CountryId } | { reason: "incomplete"; country: CountryId }`. It checks the country first, then whether it's allowed, then the length. `isPhoneAllowed(phone, allowed): boolean` is `phoneRefusal(...) === null`.
  - `interface PhoneCountry { id: CountryId; code: string; name: string; placeholder: string }`. `phoneCountries(ids: readonly string[], locale: Locale): PhoneCountry[]` drops unknown ids, adds `tj` if missing, and puts Tajikistan first, then the rest by name with `localeCompare(…, locale)`.
- Produces (`phone-field.ts`; `country` is a string, and an unknown one means `tj`):
  - `phoneRest(phone: string, country?: string): string` strips that country's `+code` (with spaces or dashes) from what's typed.
  - `phoneFromField(rest: string, country?: string): string`. A number typed with `+` is taken as it is. Digits that start with the country's code digits and have the whole length become `+digits`. Otherwise the code goes before the digits.
  - `splitPhone(value: string, allowed: readonly string[]): { country: CountryId; rest: string } | null`. It takes a pasted or autofilled number that starts with `+` and belongs to an allowed country, and returns that country and the rest as typed after the code.
  - `phoneLooksComplete(rest: string, country: string): boolean` is true when at least the country's `length` of digits is typed.
  - `PHONE_FIELD_CODE` stays until Task 9 removes it.

The table (code, length, placeholder; names en / ru / tj; a native read comes before release):

| id | code | length | placeholder | en / ru / tj |
|---|---|---|---|---|
| tj | +992 | 9 | 92 555 01 01 | Tajikistan / Таджикистан / Тоҷикистон |
| uz | +998 | 9 | 90 123 45 67 | Uzbekistan / Узбекистан / Ӯзбекистон |
| kg | +996 | 9 | 700 123 456 | Kyrgyzstan / Кыргызстан / Қирғизистон |
| kz | +7, starts 6 7 | 10 | 701 234 56 78 | Kazakhstan / Казахстан / Қазоқистон |
| ru | +7, starts 3 4 8 9 | 10 | 912 345 67 89 | Russia / Россия / Русия |
| tm | +993 | 8 | 65 12 34 56 | Turkmenistan / Туркменистан / Туркманистон |
| af | +93 | 9 | 70 123 4567 | Afghanistan / Афганистан / Афғонистон |
| cn | +86 | 11 | 138 0013 8000 | China / Китай / Чин |
| tr | +90 | 10 | 532 123 45 67 | Turkey / Турция / Туркия |
| ae | +971 | 9 | 50 123 4567 | United Arab Emirates / ОАЭ / Аморатҳои Муттаҳидаи Араб |
| ca | +1, starts: area codes below | 10 | 416 555 0101 | Canada / Канада / Канада |

Canada's area codes: 204 226 236 249 250 257 263 289 306 343 354 365 367 368 382 403 416 418 428 431 437 438 450 468 474 506 514 519 548 579 581 584 587 604 613 639 647 672 683 705 709 742 753 778 780 782 807 819 825 867 873 879 902 905 942.

- [ ] **Step 1: Write the failing tests** in `countries.test.ts`:
  - "Russian and Kazakh numbers are told apart": `countryByPrefix("+77012345678")?.id` is `"kz"`, `countryByPrefix("+79123456789")?.id` is `"ru"`.
  - "a US number is not Canadian": `countryByPrefix("+12125550101")` is `null`; `countryByPrefix("+14165550101")?.id` is `"ca"`.
  - "each example number is whole and its own country's": for every country, `countryByPrefix(examplePhone(c))?.id === c.id`, and `phoneRefusal(examplePhone(c), COUNTRY_IDS)` is `null`.
  - "refusals say why":
    - `phoneRefusal("+998901234567", ["tj"])` equals `{ reason: "notAllowed", country: "uz" }`;
    - `phoneRefusal("+99292555010", ["tj"])` equals `{ reason: "incomplete", country: "tj" }`;
    - `phoneRefusal("+12125550101", COUNTRY_IDS)` equals `{ reason: "unknown" }`;
    - `phoneRefusal("+992925550101", [])` is `null` (Tajikistan is always on).
  - "phone fields list Tajikistan first, then by name": `phoneCountries(["ru", "xx", "uz"], "en").map((c) => c.id)` equals `["tj", "ru", "uz"]`, and in `"ru"` the order is the same (Россия before Узбекистан).

  And in `phone-field.test.ts`:
  - "the picked country's code goes before the typed digits": `phoneFromField("90 123 45 67", "uz")` is `"+998901234567"`, and `phoneFromField("998901234567", "uz")` is `"+998901234567"`.
  - "without a country the field is Tajik, as before": the existing tests pass unchanged.
  - "a pasted number of an allowed country picks it": `splitPhone("+998 90 123 45 67", ["tj", "uz"])` equals `{ country: "uz", rest: "90 123 45 67" }`. With `["tj"]`, and for `"90 123"`, it is `null`.
  - "the sign-in buttons wait for a whole number": `phoneLooksComplete("65 12 34 5", "tm")` is false and `phoneLooksComplete("65 12 34 56", "tm")` is true.
- [ ] **Step 2: Run them to see them fail.** Run `pnpm --filter @stroybazaar/shared test`. Expected: FAIL, the modules aren't found.
- [ ] **Step 3: Write `countries.ts`, extend `phone-field.ts` and export both from `index.ts`.**
- [ ] **Step 4: Run them to see them pass.** Run `pnpm --filter @stroybazaar/shared test`. Expected: PASS, the old tests included.
- [ ] **Step 5: Commit.** Commit with `git add packages/shared/src && git commit` and the message "Shared: the sign-in country table".

### Task 2: Database

**Files:**
- Modify: `packages/db/prisma/schema.prisma`
- Create: `packages/db/prisma/migrations/20261228150000_sign_in_countries/migration.sql`, `apps/auth-api/test/countries-migration.test.ts`

**Interfaces:**
- Produces:
  - `AuthSettings.countries String[] @default(["tj"])`, commented "the countries whose numbers can sign up, sign in and be added as staff (ids from packages/shared countries.ts); Tajikistan always among them".
  - `model SmsOtherCountriesChoice { id Int @id @default(1); provider String? /* twilio or telnyx; null: none */; changedAt DateTime @updatedAt; changedById String }`.
- The migration: the `migrate diff` output, then a block between the lines `-- fill:begin` and `-- fill:end` with two statements, each ending in `;` at the end of a line:
  1. `INSERT INTO "AuthSettings" ("id","signUpCode","signInCode","updatedAt") SELECT 1, true, false, CURRENT_TIMESTAMP WHERE EXISTS (SELECT 1 FROM "User" WHERE "phone" NOT LIKE '+992%') ON CONFLICT ("id") DO NOTHING;`
  2. `UPDATE "AuthSettings" SET "countries" = ARRAY(SELECT DISTINCT … ORDER BY 1) WHERE "id" = 1;` It sets the list to `'tj'` plus each user's country. A `CASE` with one regex per table row decides each user's country, e.g. `'^\+992[0-9]{9}$'`, `'^\+7[67][0-9]{9}$'` for kz, `'^\+7[3489][0-9]{9}$'` for ru, and `'^\+1(204|226|…)[0-9]{7}$'` for ca.

- [ ] **Step 1: Write the failing tests** in `countries-migration.test.ts`. The tests run the migration file's fill block: they read the file, take the lines between the markers, split them into statements at `;` + line end, and run each with `prisma.$executeRawUnsafe` after `resetDatabase()`.
  - "the migration turns on Tajikistan and the countries of existing accounts":
    - Setup: users with the example numbers of uz, kz, ru and ca, plus `+12125550101` and `+99812345`, and no `AuthSettings` row.
    - Expected: the row has `countries` `["ca","kz","ru","tj","uz"]`, `signUpCode` true and `signInCode` false.
  - "with only Tajik accounts, nothing is written": only `+992…` users. Afterwards `prisma.authSettings.count()` is 0.
  - "the fill keeps the saved switches": a row with `signInCode: true` and an Uzbek user. Expected: `countries` `["tj","uz"]`, and `signInCode` still true.
  - "the fill knows every country in the table": one user per `examplePhone(c)`. Expected: `countries` is `[...COUNTRY_IDS].sort()`.
- [ ] **Step 2: Edit the schema and write the migration.** Run `migrate diff` from `git show HEAD:packages/db/prisma/schema.prisma` to the new schema into the folder above, then append the fill block.
- [ ] **Step 3: Generate the client, then run the tests to see them pass.** Run `pnpm db:generate`, then `pnpm --filter @stroybazaar/auth-api test -- countries-migration`. The test global setup applies the migration to the `test` schema. Expected: PASS. Watch them fail first: run them once with the fill block left empty.
  - If Windows locks the Prisma engine file because the owner's dev servers hold it, stop and ask.
- [ ] **Step 4: Commit.** Commit the schema, the migration and the test with the message "Database: allowed sign-in countries and the other-countries SMS choice".

### Task 3: The setting and the session check (packages/server)

**Files:**
- Modify: `packages/server/src/auth-settings.ts`, `packages/server/src/auth.ts`
- Create: `apps/auth-api/test/countries.test.ts`
- Modify: `apps/auth-api/test/helpers.ts`: `setSwitches` also takes `countries?: CountryId[]`.

**Interfaces:**
- Consumes: Task 1's `phoneRefusal`, `isPhoneAllowed`, `countryById` and `COUNTRY_IDS`, plus Task 2's column.
- Produces:
  - `AuthSettingsValues.countries: CountryId[]`. It always holds `tj`, keeps known ids only, and follows `COUNTRY_IDS` order.
  - `saveAuthSettings(values: { signUpCode: boolean; signInCode: boolean; countries?: readonly CountryId[] }, adminId)`. Leaving `countries` out keeps the stored list.
  - `assertPhoneAllowed(phone: string): Promise<void>` throws by `phoneRefusal`, with these messages:
    - unknown: `ApiError(403, "COUNTRY_NOT_ALLOWED", "StroyBazaar doesn't serve phone numbers from this country.", { country: null })`;
    - not allowed: 403 `COUNTRY_NOT_ALLOWED`, `` `Phone numbers from ${names.en} can't be used on StroyBazaar.` ``, `{ country }`;
    - incomplete: 422 `PHONE_INCOMPLETE`, `` `Check the number: ${names.en} numbers have ${length} digits after ${code}.` ``, `{ country }`.
  - `authenticate` throws `unauthorized()` when `!isPhoneAllowed(user.phone, (await loadAuthSettings()).countries)`.

- [ ] **Step 1: Write the failing tests** in `countries.test.ts`. An Uzbek user (`+998901234567`) gets a token from `signAccessToken(user.id, 0)`.
  - "turning a country off signs its people out, and back on lets them in":
    - with countries `[tj, uz]`, `GET /v1/auth/telegram` answers 200;
    - after `setSwitches({ countries: ["tj"] })`, it answers 401;
    - after `[tj, uz]` again, it answers 200.
  - "renewal is refused while the country is off": `POST /v1/auth/refresh` answers 401 with countries `["tj"]`.
  - "Tajik accounts are untouched by the list": a `+992` user's token answers 200 with no `AuthSettings` row.
- [ ] **Step 2: Run them to see them fail.** Run `pnpm --filter @stroybazaar/auth-api test -- countries.test`. Expected: FAIL, the Uzbek token still answers 200.
- [ ] **Step 3: Implement** the interfaces above.
- [ ] **Step 4: Run them to see them pass.** Run `pnpm --filter @stroybazaar/auth-api test`. Expected: every test passes, the existing ones unchanged.
- [ ] **Step 5: Commit** with the message "Server: sessions end while the phone's country is off".

### Task 4: auth-api refuses numbers from countries that are off

**Files:**
- Modify:
  - `apps/auth-api/src/routes/signup.ts`, `routes/auth.ts`, `routes/password.ts`;
  - `src/session.ts`, `src/schemas.ts`, `src/app.ts`;
  - `test/countries.test.ts`, `test/signup.test.ts`.
- Create: `apps/auth-api/src/routes/countries.ts`
- Regenerate: `packages/api-client/src/generated/auth.ts` (`pnpm api:types`)

**Interfaces:**
- Consumes: Task 3's `assertPhoneAllowed` and `loadAuthSettings`.
- Produces:
  - `GET /auth/countries` is public and answers `SignInCountries { countries: CountryId[] }`, schema `z.array(z.enum(COUNTRY_IDS))`.
  - The first line of each handler below is `await assertPhoneAllowed(body.phone)`: `signup/request`, `signup/confirm`, `otp/request`, `otp/verify`, `password/login`, `password/reset/request`, `password/reset/confirm`.
  - `startSession` starts with `await assertPhoneAllowed(user.phone)`. It covers the code, setup and renewal steps that carry a token instead of a phone.
  - `SignUpRequest` drops its `isTajikPhone` refine; its description says "Only numbers of countries admins allowed (`GET /auth/countries`)".
  - Each route's `errors` gains 403 or 422 where the check adds them.

- [ ] **Step 1: Write the failing tests** in `countries.test.ts`:
  - "a number from a country that's off is refused everywhere, and nothing is sent": each of the seven routes with `+998901234567` answers 403 `{ code: "COUNTRY_NOT_ALLOWED", details: { country: "uz" } }`, and `sent` stays empty.
  - "once Uzbekistan is on, an Uzbek number signs up and signs in": sign-up request, then confirm with `lastCodeFor`, answers 200; then `password/login` answers an `AuthToken`.
  - "a US number is refused while Canada is on": with countries `[tj, ca]`, `+12125550101` answers 403 `{ country: null }` and `+14165550101` answers 200 at `signup/request`.
  - "Russian and Kazakh numbers are told apart": with `[tj, kz]`, `+77012345678` answers 200 and `+79123456789` answers 403 `{ country: "ru" }`.
  - "a Tajik number with a digit missing is incomplete, not foreign": `+99292555010` answers 422 `{ code: "PHONE_INCOMPLETE", details: { country: "tj" } }`.
  - "a sign-in code entered after the country was turned off doesn't sign in":
    - setup: `signInCode` on and `uz` on; `password/login` answers `CodeRequired`;
    - then `uz` is turned off;
    - expected: `password/login/verify` with the code answers 403 `COUNTRY_NOT_ALLOWED`.
  - "GET /auth/countries lists the allowed countries, Tajikistan always": with no row it answers `{ countries: ["tj"] }`; after `setSwitches({ countries: ["uz"] })`, it answers `["tj", "uz"]`.
  - In `signup.test.ts`, "refuses to sign up a number outside Tajikistan" now expects 403 `{ code: "COUNTRY_NOT_ALLOWED", details: { country: "ru" } }`, still with `sent` empty. Ruling: this test guarded the Tajik-only rule this feature replaces.
- [ ] **Step 2: Run them to see them fail.** Run `pnpm --filter @stroybazaar/auth-api test -- countries signup`. Expected: FAIL.
- [ ] **Step 3: Implement**, then run `pnpm api:types`.
- [ ] **Step 4: Run them to see them pass.** Run `pnpm --filter @stroybazaar/auth-api test && pnpm --filter @stroybazaar/api-client typecheck`. Expected: all pass. The login-code, password and telegram tests pass unchanged.
- [ ] **Step 5: Commit** with the message "auth-api: only numbers from allowed countries".

### Task 5: admin-api saves the list and checks added staff

**Files:**
- Modify: `apps/admin-api/src/schemas.ts`, `src/routes/settings.ts`, `src/routes/staff.ts`, `test/admin.test.ts`
- Delete: `packages/shared/src/phones.ts`, `phones.test.ts`, and their export in `index.ts`. No use is left after this task.
- Regenerate: `packages/api-client/src/generated/admin.ts`

**Interfaces:**
- Consumes: Task 3's `saveAuthSettings`, `loadAuthSettings` and `assertPhoneAllowed`, plus Task 1's `countryByPrefix`.
- Produces:
  - `AuthSettings` gains `countries: CountryId[]`. `UpdateAuthSettings` gains `countries: z.array(z.enum(COUNTRY_IDS)).optional()`, so unknown ids answer 422 `VALIDATION_ERROR`.
  - `PUT /settings/auth` refuses a list without the saving admin's own country (`countryByPrefix(user.phone)`, when it isn't `tj`). The refusal is 409 `OWN_COUNTRY`, `` `Your own phone number is from ${names.en}: it can't be turned off.` ``, `{ country }`. The info log line adds `countries=`.
  - `AddStaffRequest` drops its refine. The handler's first line is `await assertPhoneAllowed(body.phone)`.

- [ ] **Step 1: Write the failing tests** in `admin.test.ts`:
  - "the sign-in settings list the allowed countries, Tajikistan always": GET answers `countries: ["tj"]`; PUT with `countries: ["uz"]` answers `["tj", "uz"]`.
  - "saving without countries keeps them": PUT `[tj, uz]`, then PUT `{ signUpCode: false, signInCode: true }`. Expected: countries still `["tj", "uz"]`.
  - "unknown countries are refused": `countries: ["xx"]` answers 422.
  - "an admin can't turn off their own country":
    - setup: an admin with phone `+998901234567`, countries `[tj, uz]` saved first;
    - expected: their PUT `["tj"]` answers 409 `{ code: "OWN_COUNTRY", details: { country: "uz" } }`, and GET still shows `uz`.
  - "staff can be added from an allowed country": with `[tj, uz]`, adding `+998901234567` succeeds.
  - The existing "+79161234567" staff test now expects 403 `{ code: "COUNTRY_NOT_ALLOWED", details: { country: "ru" } }`, and still that no user was created. Ruling: same as Task 4.
- [ ] **Step 2: Run them to see them fail.** Run `pnpm --filter @stroybazaar/admin-api test -- admin`. Expected: FAIL.
- [ ] **Step 3: Implement**, delete `phones.ts`, then run `pnpm api:types`.
- [ ] **Step 4: Run them to see them pass.** Run `pnpm --filter @stroybazaar/admin-api test && pnpm --filter @stroybazaar/shared test && pnpm -r --no-bail --workspace-concurrency=1 typecheck`. Expected: all pass.
- [ ] **Step 5: Commit** with the message "admin-api: choose the sign-in countries".

### Task 6: message-api routes SMS by country

**Files:**
- Modify:
  - `apps/message-api/src/providers/console.ts`, `src/sms-choice.ts`, `src/send.ts`;
  - `src/schemas.ts`, `src/routes/admin.ts`;
  - `test/sms-options.test.ts`, `test/admin.test.ts`.
- Regenerate: `packages/api-client/src/generated/message.ts`

**Interfaces:**
- Consumes: Task 2's model, plus Task 1's `COUNTRIES` and `examplePhone`.
- Produces:
  - `consoleSms.serves(phone)` is `process.env.NODE_ENV !== "production" || phone.startsWith("+992")`, read at call time.
  - `OTHER_COUNTRIES_PROVIDERS = ["twilio", "telnyx"] as const`, with its type `OtherCountriesProvider`.
  - `loadOtherCountriesChoice(): Promise<{ provider: string | null; changedAt: Date; changedById: string } | null>` and `saveOtherCountriesChoice(provider: OtherCountriesProvider | null, adminId: string)`.
  - `pickSms(providers: Providers, chosen: { main?: string | null; other?: string | null }, phone: string): SmsProvider | null` tries in order:
    1. `activeSms(providers, main)`, if it serves the number;
    2. else the ready option named `other`, if it serves the number;
    3. else `null`.
  - `smsReach(providers, chosen): CountryId[]` lists the countries whose `examplePhone` `pickSms` reaches.
  - `send.ts` throws `COUNTRY_NOT_SERVED` when `pickSms` answers `null`, and sends through what it answers.
  - Schemas:
    - `OtherCountriesChoice { chosen: enum(twilio, telnyx) | null; active: string | null /* chosen when ready, else null */; changedAt; changedBy }`;
    - `OtherCountriesRequest { provider: enum(twilio, telnyx) | null }`;
    - `AdminOverview.smsProviders` gains `otherCountries: OtherCountriesChoice` and `reach: CountryId[]`.
  - `PUT /admin/sms-other-countries` answers 422 `PROVIDER_NOT_READY` for a provider that isn't set up, like `/admin/sms-provider`. `null` means none.

- [ ] **Step 1: Write the failing tests.**
  - In `sms-options.test.ts`, the providers come from `readProviders` with OsonSMS and Twilio set up:
    - "a Tajik number stays on the main provider while another country goes through the other one": with main `osonsms` and other `twilio`, `pickSms` for `+992925550101` answers `osonsms`, and for `+998901234567` it answers `twilio`.
    - "no provider reaches it: none": with other `null`, `+998901234567` answers `null`.
    - "an other-countries choice whose settings are gone reaches nothing": other `telnyx`, not ready, answers `null`.
    - "the console reaches every number, but only Tajik ones in production": with `vi.stubEnv("NODE_ENV", "production")`, `consoleSms.serves("+998901234567")` is false; without it, true.
    - "reach lists the countries a provider reaches": main `osonsms` alone answers `["tj"]`; with other `twilio`, the answer is `COUNTRY_IDS`.
  - In `admin.test.ts`:
    - "choosing Twilio for other countries: Uzbek SMS go through it, Tajik ones stay on the main provider":
      - setup: a local app with `smsOptions` holding a fake ready `twilio`, which serves any number;
      - expected: `PUT /v1/admin/sms-other-countries { provider: "twilio" }` answers 200; an SMS to `+998901234567` is logged with provider `twilio`, and one to `+992925550101` with the fake main provider; the overview's `smsProviders.reach` holds `"uz"`.
    - "a provider that isn't set up can't be chosen for other countries": answers 422 `PROVIDER_NOT_READY`.
    - The existing abroad test at the `/admin/test` route still answers 422 `COUNTRY_NOT_SERVED`.
- [ ] **Step 2: Run them to see them fail.** Run `pnpm --filter @stroybazaar/message-api test -- sms-options admin`. Expected: FAIL.
- [ ] **Step 3: Implement**, then run `pnpm api:types`.
- [ ] **Step 4: Run them to see them pass.** Run `pnpm --filter @stroybazaar/message-api test`. Expected: all pass.
- [ ] **Step 5: Commit** with the message "message-api: SMS by country".

### Task 7: The websites' phone fields

**Files:**
- Modify: `packages/ui/src/sign-in.tsx`, `packages/api-client/src/sign-in.ts`, `packages/api-client/src/sign-in.test.ts`, `packages/api-client/src/index.ts`
- Modify on each site (`apps/app`, `apps/supplier-app`, `apps/admin-app`):
  - `src/app/login/page.tsx`, `src/components/login-form.tsx`;
  - `src/lib/actions.ts` (`errorMessage`), `src/lib/dictionaries.ts`.
- Also modify:
  - `apps/app/src/app/signup/page.tsx` and its form wrapper;
  - `apps/admin-app/src/app/admin/suppliers/[supplierId]/page.tsx` and its `addStaff` action;
  - `apps/supplier-mobile/src/i18n/dictionaries.ts`, for the copied keys.

**Interfaces:**
- Consumes: Task 1's `phoneCountries`, `splitPhone`, `phoneRest`, `phoneFromField` and `countryById`, plus Task 4's route.
- Produces:
  - `packages/ui` exports `PhoneInput({ phone, countries, countryLabel }: { phone?: string; countries?: readonly PhoneCountry[]; countryLabel: string })`. Without `countries`, it shows Tajikistan.
    - One country: the grey code plus a hidden `phoneCountry` input. More than one: a `<select name="phoneCountry" aria-label={countryLabel}>`, whose options read `+998 Uzbekistan`.
    - Its starting country comes from `splitPhone(phone)`, else the first country. The placeholder is the chosen country's.
    - A pasted number that starts with `+` switches the country through `splitPhone`.
  - `SignInForm` and `SignUpForm` take `countries?: readonly PhoneCountry[]`. `SignInTextKey` gains `"login.country"`.
  - `signInStep` reads `phoneFromField(field("phone"), field("phoneCountry"))`. `signInCountries(authUrl: string): Promise<CountryId[]>` answers `["tj"]` when auth-api doesn't.
  - Pages call `phoneCountries(await signInCountries(AUTH_API_URL), locale)`.
  - Each site's `errorMessage` maps three codes:
    - `COUNTRY_NOT_ALLOWED` to `login.countryNotAllowed {country}`, or to `login.countryUnknown` when `details.country` is null;
    - `PHONE_INCOMPLETE` to `login.phoneIncomplete {country, digits, code}`;
    - names come from `countryById(id).names[locale]`.
  - Add staff uses `PhoneInput` (no `+992 ` default value) and `phoneFromField(text(form, "phone"), text(form, "phoneCountry"))`.

Texts (en / ru / tj):
- `login.country`: Country / Страна / Кишвар
- `login.countryNotAllowed`:
  - en: Phone numbers from {country} can't be used on StroyBazaar.
  - ru: Номера этой страны ({country}) нельзя использовать в StroyBazaar.
  - tj: Рақамҳои ин кишвар ({country}) дар StroyBazaar истифода намешаванд.
- `login.countryUnknown`:
  - en: StroyBazaar doesn't serve phone numbers from this country.
  - ru: StroyBazaar не работает с номерами этой страны.
  - tj: StroyBazaar бо рақамҳои ин кишвар кор намекунад.
- `login.phoneIncomplete`:
  - en: Check the number: {country} numbers have {digits} digits after {code}.
  - ru: Проверьте номер: в номерах страны {country} {digits} цифр после {code}.
  - tj: Рақамро санҷед: рақамҳои кишвари {country} пас аз {code} {digits} рақам доранд.

- [ ] **Step 1: Write the failing tests** in `packages/api-client/src/sign-in.test.ts`:
  - "the picked country's code goes before the typed number": a form with `phone` `90 123 45 67` and `phoneCountry` `uz`. Expected: `password/login` gets phone `+998901234567`.
  - "without a picked country the number is Tajik, as before".
  - "signInCountries falls back to Tajikistan when auth-api doesn't answer": a fetch that rejects. Expected: `["tj"]`.
- [ ] **Step 2: Run them to see them fail.** Run `pnpm --filter @stroybazaar/api-client test`. Expected: FAIL.
- [ ] **Step 3: Implement** the interfaces and texts above.
- [ ] **Step 4: Run them to see them pass.** Run `pnpm --filter @stroybazaar/api-client test && pnpm --filter @stroybazaar/supplier-mobile test && pnpm -r --no-bail --workspace-concurrency=1 typecheck`. Expected: all pass, the dictionary parity test included.
- [ ] **Step 5: Commit** with the message "Websites: a country picker on phone fields".

### Task 8: Admin Settings and Messages

**Files:**
- Create: `packages/shared/src/country-settings.ts`, `packages/shared/src/country-settings.test.ts` (export from `index.ts`)
- Modify:
  - `apps/admin-app/src/app/admin/settings/page.tsx`, `apps/admin-app/src/app/admin/messages/page.tsx`;
  - `apps/admin-app/src/lib/actions.ts`, `apps/admin-app/src/lib/dictionaries.ts`.

**Interfaces:**
- Consumes: Task 5's `countries` on `/settings/auth`, Task 6's `smsProviders.reach` and `otherCountries`, and `PUT /admin/sms-other-countries`.
- Produces: `countrySettingRows({ allowed, reach, own, locale }: { allowed: readonly string[]; reach: readonly string[] | null; own: CountryId | null; locale: Locale }): CountryRow[]`.
  - `CountryRow` is `{ id; code; name; checked; disabled; note: "always" | "own" | "unreached" | "unreachedOn" | "reachUnknown" | null }`, covering every country, in `phoneCountries` order.
  - Rules, first match wins:

    | Row | checked | disabled | note |
    |---|---|---|---|
    | `tj` | yes | yes | always |
    | `own` | yes | yes | own |
    | `reach` null | if allowed | if not allowed | reachUnknown |
    | allowed, not reached | yes | no | unreachedOn |
    | not allowed, not reached | no | yes | unreached |
    | otherwise | if allowed | no | null |
- Settings page:
  - One read of `GET /admin/overview` gives both today's SMS warning and `reach` (null when message-api fails). `own` is `countryByPrefix(viewer.phone)?.id ?? null`.
  - The rows go inside the Sign-in form after the switches, as `<input type="checkbox" name="countries" value={id}>`. A row that is checked and disabled also gets `<input type="hidden" name="countries" value={id}>`.
  - `saveAuthSettings` sends `countries: form.getAll("countries").map(String).filter(isCountryId)`.
- Messages page:
  - A second form, "For other countries", with radios `""` (none), `twilio` and `telnyx`. Unready ones are disabled.
  - `chooseOtherCountriesSms` sends `{ provider: value || null }`.
  - A warning shows when `otherCountries.active` is null and `/settings/auth` has any country besides `tj`. If that read fails, the page treats the list as `["tj"]`.

Texts (en; ru and tj written alongside):
- `settings.countries`: Countries that can sign in
- `settings.countriesIntro`: Numbers from these countries can sign up, sign in and be added as staff. Turning a country off signs its people out until it is back on.
- `settings.countryAlways`: Always on
- `settings.countryOwn`: Your own number is from here
- `settings.countryUnreached`: No SMS provider reaches it: choose one "For other countries" on Messages
- `settings.countryUnreachedOn`: On, but no SMS provider reaches it now: its people can't get SMS codes
- `settings.countryReachUnknown`: Couldn't check which countries SMS reach
- `messages.otherTitle`: For other countries
- `messages.otherIntro`: Numbers the main provider doesn't reach go through this one.
- `messages.otherNone`: None
- `messages.otherNoneWarning`: Countries beyond Tajikistan are on in Settings, but no provider is chosen for them: their people get no SMS codes.
- `messages.otherNotReady`: {name} isn't set up, so numbers the main provider doesn't reach get no SMS.

- [ ] **Step 1: Write the failing tests** in `country-settings.test.ts`:
  - "Tajikistan and your own country are on and can't be unticked": with `own` `"uz"`, the `tj` and `uz` rows have `checked` and `disabled` true and notes `"always"` and `"own"`.
  - "a country no provider reaches can't be ticked": with `reach ["tj"]`, `ca` is unchecked, disabled, `"unreached"`.
  - "a country left on after its provider went keeps its tick and warns": with `allowed [tj, uz]` and `reach ["tj"]`, `uz` is checked, enabled, `"unreachedOn"`.
  - "reach unknown: countries that are off can't be ticked": with `reach null`, `ru` is unchecked, disabled, `"reachUnknown"`, and allowed `uz` stays enabled.
- [ ] **Step 2: Run them to see them fail.** Run `pnpm --filter @stroybazaar/shared test`. Expected: FAIL.
- [ ] **Step 3: Implement** the helper, both pages, the actions and the texts.
- [ ] **Step 4: Run them to see them pass.** Run `pnpm --filter @stroybazaar/shared test && pnpm --filter @stroybazaar/admin-app typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** with the message "Admin: sign-in countries on Settings, other-countries SMS on Messages".

### Task 9: The apps' phone fields

**Files:**
- supplier-mobile:
  - Create: `apps/supplier-mobile/src/components/CountryPicker.tsx`.
  - Modify: `src/components/Field.tsx`, `src/screens/SignInScreen.tsx`, `src/api/client.ts`, `src/api/client.test.ts`, `src/lib/signInSteps.ts`, `src/lib/signInSteps.test.ts`.
- mobile-app:
  - Create: `apps/mobile-app/src/components/CountryPicker.tsx`.
  - Modify: `src/components/SignIn.tsx`, `src/api/client.ts`, `src/i18n/translations.ts`.
- Modify: `packages/shared/src/phone-field.ts`, to remove `PHONE_FIELD_CODE`, which has no use left.

**Interfaces:**
- Consumes: Task 1's helpers, Task 4's route, and Task 7's supplier-mobile keys.
- Produces:
  - API clients: supplier-mobile `auth.countries(): Promise<CountryId[]>` (GET `/auth/countries`, no login, no supplier header); mobile-app `signInCountries(): Promise<CountryId[]>`.
  - `CountryPicker({ countries, value, onChange, label }: { countries: readonly PhoneCountry[]; value: CountryId; onChange: (id: CountryId) => void; label: string })`, in each app. With one country it is the grey code. With more, a Pressable `+998 ▾` opens a Modal list of `name  +code` rows.
  - Phone fields:
    - supplier-mobile's `PhoneField` gains `country`, `countries` and `onCountryChange`. Typed text goes through `splitPhone`, then `phoneRest(text, country)`.
    - The two sign-in screens load ids with `useQuery({ queryKey: ['countries'], staleTime: 5 * 60_000 })`, default `['tj']`, and keep `country` in state. Every `phoneFromField(phone)` becomes `phoneFromField(phone, country)`. supplier-mobile's `phoneTyped` becomes `phoneLooksComplete(phone, country)`.
  - Refusal texts: supplier-mobile's `signInSteps.ts` gains `countryRefusal(code: string, details: unknown, locale: Locale): { key: 'login.countryNotAllowed' | 'login.countryUnknown' | 'login.phoneIncomplete'; vars: Record<string, string | number> } | null`. Both screens show it instead of the server's message. The mobile-app puts the same texts in `auth.*`, with `{{country}}`, `{{digits}}` and `{{code}}`.

- [ ] **Step 1: Write the failing tests** in supplier-mobile:
  - "countries asks auth-api without a login" (`client.test.ts`).
  - "a refused country names it in the app's language": `countryRefusal("COUNTRY_NOT_ALLOWED", { country: "uz" }, "ru")` equals `{ key: "login.countryNotAllowed", vars: { country: "Узбекистан" } }`.
  - "a number of no served country gets the general text": `{ country: null }` gives the key `login.countryUnknown`.
  - "other errors keep the server's message": `countryRefusal("INVALID_CREDENTIALS", {}, "en")` is null.
- [ ] **Step 2: Run them to see them fail.** Run `pnpm --filter @stroybazaar/supplier-mobile test`. Expected: FAIL.
- [ ] **Step 3: Implement** both apps.
- [ ] **Step 4: Run them to see them pass.** Run `pnpm --filter @stroybazaar/supplier-mobile test && pnpm --filter @stroybazaar/supplier-mobile typecheck && pnpm --filter @stroybazaar/mobile-app typecheck`. Expected: PASS. The apps are not run on a phone.
- [ ] **Step 5: Commit** with the message "Apps: a country picker on phone fields".

### Task 10: Whole-branch checks

- [ ] **Step 1: Run everything.** Run `pnpm -r --no-bail --workspace-concurrency=1 typecheck`, then `pnpm -r --no-bail --workspace-concurrency=1 test`. Expected: exit 0 for both.
- [ ] **Step 2: Check for schema drift.** Run `pnpm --filter @stroybazaar/db exec prisma migrate diff --from-url "<test-schema url>" --to-schema-datamodel prisma/schema.prisma --script`. Expected: an empty script.
- [ ] **Step 3: Check in the browser, on my own copy of the stack.**
  - Setup: a detached worktree, the `test` schema, ports 5000–5006 and 5100–5102, and the console SMS, which reaches every number outside production.
  - Admin Settings:
    - lists every country, with Tajikistan "always on";
    - saving untouched keeps Tajikistan;
    - ticking Uzbekistan adds a picker to the buyer site's sign-in and sign-up.
  - Buyer site:
    - sign up with `+998 90 123 45 67`, picked or pasted;
    - an admin then unticks Uzbekistan;
    - the buyer's next page shows sign-in;
    - signing in shows "Phone numbers from Uzbekistan can't be used on StroyBazaar.";
    - once it's ticked again, sign-in works.
  - The Messages page shows "For other countries".
  - Afterwards, stop only my own processes and remove the worktree.
- [ ] **Step 4: Record the result in the ledger.** Then hold the final review (superpowers:executing-plans).
