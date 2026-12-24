# Password Sign-in and Sign-up Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make SMS rare. Buyers sign up once with an SMS code and a password, everyone signs in with
a password, and sign-ins renew while used.

**Architecture:**
- **auth-api** gains password login, sign-up, required password setup, reset, change, logout and
  refresh, with a per-account lockout.
- **`packages/server`** tokens carry `tv` (the user's `tokenVersion`) so sessions can be ended.
  Setup tokens are a separate kind (`typ: "setup"`) that `authenticate` never accepts.
- **Clients:** websites renew their token cookie in a Next.js `proxy.ts`; mobile apps renew on start
  and on return to the foreground.

**Tech Stack:** Express + zod (`@stroybazaar/server`), Prisma 6, jose JWT, Next.js 16 server
actions, Expo / React Native, vitest + supertest.

**Spec:** `docs/superpowers/specs/2026-12-23-password-sign-in-design.md`

## Global Constraints

- **Password rule:** `passwordProblem` from `@stroybazaar/shared` (12+ characters, at least one
  special character). Refusal is `422 WEAK_PASSWORD` with `details.reason` `"short" | "special"`.
- **Session response:** every sign-in returns the existing `AuthToken`
  (`{token, tokenType: "Bearer", expiresAt, user}`) from `startSession`.
- **Lifetimes:** a token lasts 30 days. Clients renew when it is more than 1 day old.
- **Lockout:** 5 wrong passwords in a row lock the account for 15 minutes
  (`429 ACCOUNT_LOCKED`, `details.retryAfter` in seconds).
- **Setup tokens:** 10 minutes, good only for `POST /auth/password/setup`.
- **Code throttle:** unchanged, 3 codes per target, channel and purpose per 10 minutes.
  `OtpPurpose` gains `signup` and `password_reset`.
- **No codes for refused accounts:** a refused request sends no SMS or email.
- **Sign-up:** buyers only (buyer website and buyer app).
- **Email sign-in:** keeps its emailed code on every sign-in.
- **Texts:** in en, ru and tj in every app. Supplier-mobile keys keep the supplier website's wording,
  enforced by `apps/supplier-mobile/src/i18n/dictionaries.test.ts`.
- **Privacy:** never print SMS or email codes, phone numbers from `.env`, or `.env` itself in output
  or commits.
- **Commits:** at the end of each task, on branch `password-sign-in`, with the trailer
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Do not push.

## Review Focus

1. **A setup token used as a Bearer token** (or the reverse) must get 401.
   - Task 1: `verifyAccessToken` rejects `typ: "setup"`.
   - Task 4: test "a setup token is not a session".
2. **The locked answer must not reveal whether the password was right.**
   - Task 2: test "locked accounts get 429 even with the right password".
3. **Tokens issued before this change** (no `tv`) keep working while `tokenVersion` is 0, and stop
   after a logout.
   - Task 1: tests "old tokens without tv" and "a bumped version refuses old tokens".
4. **A reset code can't be used by anyone else, and resetting signs out other devices.**
   - Task 5: test "reset ends other sessions and clears the lockout".
5. **A refresh after logout must fail**, so a stolen old token can't be renewed.
   - Task 5: test "refresh after logout is refused".

---

### Task 1: Database columns and token versions

**Files:**
- Modify: `packages/db/prisma/schema.prisma`
- Create: `packages/db/prisma/migrations/20261224000000_password_sign_in/migration.sql`
- Modify: `packages/server/src/auth.ts`
- Test: `apps/api/test/auth-catalog.test.ts`

**Interfaces:**
- Produces, in `packages/server`:
  - `signAccessToken(userId: string, tokenVersion = 0): Promise<{token, expiresAt: Date}>` adds the
    claim `tv`.
  - `signSetupToken(userId: string, app: "buyer" | "supplier" | "admin"): Promise<{token: string, expiresAt: Date}>`
    creates a 10-minute token with claims `typ: "setup"` and `app`.
  - `verifySetupToken(token): Promise<{userId: string, app} | null>`.
  - `verifyAccessToken(token): Promise<{userId: string, tv: number} | null>` returns null for setup
    tokens. A missing `tv` reads as 0.
  - `authenticate` refuses a token when its `tv` differs from `user.tokenVersion`.
  - `AuthUser` gains `tokenVersion: number`.
- Produces, in the database:
  - `User.tokenVersion Int @default(0)`, `User.failedLogins Int @default(0)`,
    `User.lockedUntil DateTime?`.
  - `OtpPurpose` gains `signup` and `password_reset`.

- [ ] **Step 1: Failing tests** in `apps/api/test/auth-catalog.test.ts`, describe
  `"token versions"`:
  - **"old tokens without tv"**: a token signed by jose with only `sub` and `exp` (no `tv`) →
    `GET /v1/me` returns 200 while `tokenVersion` is 0.
  - **"a bumped version refuses old tokens"**: `signAccessToken(id, 0)`, then
    `prisma.user.update({tokenVersion: 1})` → 401. `signAccessToken(id, 1)` → 200.
  - **"a setup token is not a session"**: `signSetupToken(id, "buyer")` used as Bearer → 401.
- [ ] **Step 2: Run** `cd apps/api && npx vitest run test/auth-catalog.test.ts`.
  Expected: FAIL, because `signSetupToken` doesn't exist and the test can't set `tokenVersion`.
- [ ] **Step 3: Schema and migration.**
  - Hand-write the SQL:
    `ALTER TYPE "OtpPurpose" ADD VALUE 'signup'` and `ADD VALUE 'password_reset'`, plus the three
    `User` columns.
  - Verify the SQL with a scratch database:
    `prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --shadow-database-url <scratch db> --exit-code`.
  - Expected: exit 0. Then drop the scratch database.
  - Run `prisma generate`. On EPERM, the user's `pnpm dev` is locking the engine: ask before
    stopping it.
- [ ] **Step 4: Implement the Interfaces in `packages/server/src/auth.ts`.**
  - Update every caller of `verifyAccessToken` (grep the repo) to the new return shape.
  - Grep `packages/server` and the apps for `.userId`-style uses.
- [ ] **Step 5: Run** the api tests, then `pnpm -r typecheck`. Expected: all pass.
- [ ] **Step 6: Commit** "Token versions and password columns".

### Task 2: Password sign-in with lockout

**Files:**
- Create: `apps/auth-api/src/lockout.ts`
- Create: `apps/auth-api/src/routes/password.ts` (registered in `app.ts`)
- Modify: `apps/auth-api/src/routes/email.ts`
- Modify: `apps/auth-api/src/session.ts`
- Modify: `apps/auth-api/src/schemas.ts`
- Test: `apps/auth-api/test/password.test.ts`; extend `test/helpers.ts`

**Interfaces:**
- Consumes: Task 1's columns and `signAccessToken(userId, tokenVersion)`.
- Produces:
  - `checkAccountPassword(user: {id, passwordHash, failedLogins, lockedUntil} | null, password): Promise<boolean>`:
    - Throws `429 ACCOUNT_LOCKED` while locked, before comparing.
    - On a failure, counts it. The 5th failure sets `lockedUntil = now + 15 min` and resets the
      count.
    - On success, resets the count.
  - `startSession` signs with `user.tokenVersion`.
  - `POST /auth/password/login {phone, password, app}` returns `AuthToken`:
    - wrong password or unknown phone: `401 INVALID_CREDENTIALS`
    - account without a password: `409 PASSWORD_NOT_SET`, checked only after the phone is known
      and with no hash to compare
    - app rules apply after the password check.
  - `/auth/email/request` uses `checkAccountPassword` too.
- Test helper: `setPassword(phone, password)` writes a hash with `hashPassword`.

- [ ] **Step 1: Failing tests** in `password.test.ts`:
  - **"signs in with phone and password, no SMS"**: `sent` is empty, and the response `user.phone`
    matches.
  - **"wrong password and unknown phone get the same 401"**: same `code` and `message`.
  - **"no password yet → 409 PASSWORD_NOT_SET"**.
  - **"supplier app refuses non-staff after the password"**: 403 `NO_SUPPLIER`.
  - **"five wrong passwords lock for 15 minutes"**: the 6th attempt, with the right password, gets
    429 `ACCOUNT_LOCKED` and `details.retryAfter` between 1 and 900.
  - **"locked accounts get 429 even with the right password"**, and the same body with a wrong one.
  - **"the lock ends after 15 minutes"**: set `lockedUntil` in the past → 200.
  - **"email sign-in counts toward the lockout"**: 5 wrong `/auth/email/request`, then
    `/auth/password/login` with the right password → 429.
- [ ] **Step 2: Run** `cd apps/auth-api && npx vitest run test/password.test.ts`.
  Expected: FAIL (404 route).
- [ ] **Step 3: Implement the Interfaces.** Use `prisma.user.update` with `increment` for the
  count.
- [ ] **Step 4: Run** all auth-api tests. Expected: PASS.
  Update the OpenAPI path count in `auth.test.ts`.
- [ ] **Step 5: Commit** "auth-api: password sign-in with lockout".

### Task 3: Sign-up

**Files:**
- Create: `apps/auth-api/src/routes/signup.ts`
- Modify: `apps/auth-api/src/schemas.ts`
- Test: `apps/auth-api/test/signup.test.ts`

**Interfaces:**
- `POST /auth/signup/request {phone}`:
  - phone already registered: `409 PHONE_TAKEN`, and nothing is sent
  - otherwise issues purpose `signup` by SMS and returns `{sent: true, expiresIn: 300}`.
- `POST /auth/signup/confirm {phone, code, password, name?}`:
  - checks `passwordProblem` first (422)
  - consumes the code, and refuses `409 PHONE_TAKEN` if the phone was taken meanwhile
  - creates the user with the password hash and name, and returns
    `startSession(user, "buyer", ...)`.

- [ ] **Step 1: Failing tests:**
  - **"signs up with one SMS and then signs in by password"**: `sent.length === 1`; then
    `/auth/password/login` succeeds and `sent.length` is still 1.
  - **"registered phones get 409 PHONE_TAKEN and no SMS"**.
  - **"weak passwords are refused before the code is used"**: 422, then the same code still works.
  - **"a login code can't sign up"**: a code from purpose `login` → 401 `OTP_INVALID`.
- [ ] **Step 2: Run** `npx vitest run test/signup.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** all auth-api tests. Expected: PASS.
- [ ] **Step 5: Commit** "auth-api: sign-up".

### Task 4: Required password setup for existing accounts

**Files:**
- Modify: `apps/auth-api/src/routes/auth.ts`
- Modify: `apps/auth-api/src/routes/password.ts`
- Modify: `apps/auth-api/src/schemas.ts`
- Modify: `apps/auth-api/test/auth.test.ts`, `apps/auth-api/test/helpers.ts`
- Modify: `apps/api/test/auth-catalog.test.ts` (it expects `otp/request` → 404 on api, which is
  unchanged)

**Interfaces:**
- `POST /auth/otp/request {phone, app}`. `app` is required, with no default (all clients change
  together). It sends only when the account exists, has no password, and passes `checkAppAccess`.
  Refusals, sending nothing:
  - unknown: `404 NO_ACCOUNT`
  - access refused: `403 NO_SUPPLIER` or `NOT_A_MODERATOR`
  - password already set: `409 PASSWORD_SET`
- `POST /auth/otp/verify {phone, code, app}` returns `{setupToken, expiresIn: 600}` and creates no
  account. The buyer upsert is removed.
- `POST /auth/password/setup {setupToken, password}`:
  - invalid or expired token: `401 SETUP_INVALID`
  - password already set: `409 PASSWORD_SET`
  - weak password: 422
  - otherwise saves the hash and returns `startSession(user, app, ...)`, with `app` taken from the
    setup token (Task 1's `verifySetupToken`).
- Helpers: `verify(phone, app)` now returns a setup token. `login(phone, app)` runs
  request → verify → setup with `"Strong-pass-123"` and returns the session token. Keep its name so
  existing tests still read naturally.

- [ ] **Step 1: Failing tests**, updating `auth.test.ts`:
  - **"codes go only to accounts that can use the app"**: unknown → 404 and `sent` empty; a buyer on
    supplier → 403 and `sent` empty; an account with a password → 409.
  - **"verify returns a setup token, not a session"**: no `token` field, and the setup token as
    Bearer on api `/v1/me` → 401 (Review Focus 1).
  - **"setting the password signs in and ends code sign-in"**: then `otp/request` → 409
    `PASSWORD_SET`.
  - **"an expired setup token is refused"**: sign one with a past expiry via jose → 401
    `SETUP_INVALID`.
  - Rewrite existing tests that relied on verify returning a token or creating buyers.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** auth-api and api tests. Expected: PASS.
- [ ] **Step 5: Commit** "auth-api: required password setup".

### Task 5: Reset, change, logout, refresh, adding an email

**Files:**
- Modify: `apps/auth-api/src/routes/password.ts`
- Modify: `apps/auth-api/src/routes/email.ts`
- Modify: `apps/auth-api/src/schemas.ts`
- Test: `apps/auth-api/test/password.test.ts`, `apps/auth-api/test/email.test.ts`

**Interfaces:**
- `POST /auth/password/reset/request {phone?: Phone, email?: Email, app}`. Exactly one of `phone`
  or `email` (`422 VALIDATION_ERROR` otherwise).
  - Unknown account: `404 NO_ACCOUNT`. Access refused: 403.
  - Otherwise issues purpose `password_reset`, tied to `userId`. It goes by email if
    `user.email`, else by SMS.
  - Returns `{sent: true, expiresIn: 300, channel: "email" | "sms", to}`. `to` is masked:
    - email `a***@example.com` (first character, `***`, then from `@`)
    - phone: the first 4 and last 4 characters with `*` between (`+992*****0101`).
- `POST /auth/password/reset/confirm {phone?|email?, code, password, app}`:
  - checks `passwordProblem`, then consumes the code
  - sets the hash, `failedLogins: 0`, `lockedUntil: null`, and `tokenVersion: {increment: 1}`
  - returns `startSession`.
- `POST /auth/password/change {currentPassword, newPassword}` (authenticated):
  - checks `currentPassword` with `checkAccountPassword` (so it counts toward the lockout), then the
    new password's rule
  - bumps `tokenVersion` and returns a fresh `AuthToken` for app `"buyer"`.
  - **Ruling:** `Login` rows record the app. Change is not a login, so sign the token directly with
    `signAccessToken` and serialize. Do not record a login.
- `POST /auth/logout` (authenticated): bumps `tokenVersion` and returns 204.
- `POST /auth/refresh` (authenticated): returns `{token, tokenType, expiresAt, user}`. It signs with
  the current `tokenVersion` and records no login.
- `POST /auth/email/link/confirm {email, code, password?}`:
  - account has a password: `password` is optional; if given, it must match (`401
    INVALID_CREDENTIALS`) and is not changed
  - no password: `password` is required (`422 PASSWORD_REQUIRED`) and is set.

- [ ] **Step 1: Failing tests:**
  - **"reset by email when the account has one, else by SMS"**: check `channel`, `to` masking, and
    which capture got the code.
  - **"reset ends other sessions and clears the lockout"**: the old token → 401 on api `/v1/me`;
    locked before → signs in after.
  - **"a reset code from another account doesn't work"**.
  - **"change password needs the current one and signs out other devices"**.
  - **"logout ends every session"**.
  - **"refresh returns a new token with a later expiry"**.
  - **"refresh after logout is refused"** (401).
  - **"adding an email to an account with a password doesn't change it"**.
  - **"adding an email checks a given password"**.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** all auth-api tests, then `pnpm api:types`. Expected: PASS, and 5 files
  generated.
- [ ] **Step 5: Commit** "auth-api: reset, change, logout, refresh".

### Task 6: Websites

**Files:**
- Modify: `packages/ui/src/sign-in.tsx`. `SignInForm` gets a phone + password form, the
  `PASSWORD_NOT_SET` setup step, "Forgot password?" and an optional sign-up link.
- Create: `packages/ui/src/password-settings.tsx` (`PasswordSettings`)
- Modify: `apps/{app,supplier-app,admin-app}/src/lib/actions.ts`
- Modify: `apps/{app,supplier-app,admin-app}/src/components/login-form.tsx`
- Create: `apps/app/src/app/signup/page.tsx` and `apps/app/src/components/signup-form.tsx`
- Create: `apps/{app,supplier-app,admin-app}/src/proxy.ts`
- Modify: the account and settings pages, and the dictionaries of all three websites

**Interfaces:**
- `SignInState.step` gains these values:
  - `"password"`: phone + password (the new default)
  - `"setupCode"`: code after a `PASSWORD_NOT_SET` answer
  - `"setupPassword"`
  - `"forgot"` and `"resetCode"`: code + new password
- Server actions per website:
  - `passwordLogin`
  - `requestSetupCode`, `verifySetupCode` (keeps `setupToken` in a hidden field), `setPassword`
  - `requestReset`, `confirmReset`
  - `changePassword` (app and supplier-app)
  - `signUpRequest` and `signUpConfirm` (app only)
- `logout` calls `POST /auth/logout` before clearing the cookie, and clears it even if that call
  fails.
- `proxy.ts`:
  - Reads the token cookie (see each app's `session.ts` for its name).
  - Decodes `iat` from the payload without verifying.
  - If the token is older than 86400 s, calls `/auth/refresh` and sets the cookie with the new
    `expiresAt` on the response.
  - On a 401, deletes the cookie.
  - `config.matcher` skips `_next`, static files and images.

- [ ] **Step 1: Run** `pnpm -r typecheck` after the `pnpm api:types` from Task 5.
  Expected: errors only where clients use the old verify response.
- [ ] **Step 2: Implement** the forms, actions, proxy and pages. Add every new text key in en, ru
  and tj, with identical supplier wording in supplier-app and supplier-mobile.
- [ ] **Step 3: Run** `pnpm -r typecheck` and the supplier-mobile dictionary test.
  Expected: PASS.
- [ ] **Step 4: Live check.** Start auth-api, api and app yourself. Drive
  `apps/supplier-mobile/scripts/drive.mjs` through:
  1. sign up a new test phone
  2. log out
  3. sign in by password, and check that no new `[sms]` line appears
  4. forgot password
  5. change the password in Account.

  Then stop only your own processes, by PID.
- [ ] **Step 5: Commit** "Websites: password sign-in, sign-up, renewal".

### Task 7: Mobile apps

**Files:**
- Modify: `apps/supplier-mobile/src/api/client.ts` and `client.test.ts`
- Modify: `apps/supplier-mobile/src/screens/SignInScreen.tsx`, `SettingsScreen.tsx`
- Create: `apps/supplier-mobile/src/components/PasswordCard.tsx`
- Modify: `apps/supplier-mobile/src/store/session.ts` (renewal on start and foreground via
  `AppState`), and the dictionaries
- Modify: `apps/mobile-app/src/api/client.ts`, `src/components/SignIn.tsx`,
  `src/screens/ProfileScreen.tsx`, `src/store/useStore.ts`, and the translations
- Create: `apps/mobile-app/src/components/SignUp.tsx` and `PasswordCard.tsx`

**Interfaces:**
- Client functions in both apps:
  - `passwordLogin`
  - `requestSetupCode`, `verifySetupCode`, `setPassword`
  - `requestReset`, `confirmReset`
  - `changePassword`, `logout`, `refresh`
  - `signUpRequest`, `signUpConfirm` (buyer app only)
- `tokenAge(token): number` (seconds since `iat`, decoded from the JWT payload) lives in each app's
  client. Renew when it is over 86400.
- Sign-out calls `logout`, then clears the session even if that call fails.

- [ ] **Step 1: Failing tests** in `apps/supplier-mobile/src/api/client.test.ts`:
  - **"password login posts phone, password and app supplier"**
  - **"setup and reset calls hit the right paths"**
  - **"tokenAge reads iat"**, with a hand-built JWT whose `iat` is 2 days ago → about 172800.
- [ ] **Step 2: Run** `cd apps/supplier-mobile && npx vitest run src/api`. Expected: FAIL.
- [ ] **Step 3: Implement** the clients, screens and renewal in both apps.
- [ ] **Step 4: Run** the supplier-mobile tests and both apps'
  `npx tsc --noEmit -p tsconfig.typecheck.json`. Expected: PASS.
- [ ] **Step 5: Commit** "Mobile apps: password sign-in, sign-up, renewal".

### Task 8: Docs and full check

**Files:**
- Modify: `docs/development.md` (section 5, logging in)
- Modify: `docs/api-integration.md` (authentication)
- Modify: `README.md`, `apps/mobile-app/README.md`, `apps/supplier-mobile/README.md`
- Modify: the auth-api description in `app.ts`
- Modify: the descriptions in `apps/admin-api/src/app.ts`, `apps/admin-api/src/routes/users.ts`
  and `apps/supplier-api/src/app.ts` that say tokens come from `/auth/otp/verify`. They now come
  from `/auth/password/login` and the other sign-in routes. Users sign up with `/auth/signup/*`.

- [ ] **Step 1: Update the docs.** Explain:
  - first sign-in for existing dev accounts (code, then set a password)
  - sign-up
  - that SMS is now only for sign-up, setup and reset
- [ ] **Step 2: Run** `pnpm -r typecheck`, then every API suite (auth-api, api, supplier-api,
  admin-api, media-api) and the supplier-mobile tests. Run `pnpm api:types`: expect no diff.
  Expected: all pass.
- [ ] **Step 3: Apply the migration** to the dev database
  (`pnpm --filter @stroybazaar/db db:deploy`).
- [ ] **Step 4: Commit** "Docs: password sign-in".
