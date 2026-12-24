# Password sign-in and sign-up — design

Branch `password-sign-in`, cut from `email-sign-in`.

## Why

Every phone sign-in sends an SMS code, and SMS is costly. Sign-ins also expire after 30 days, which
costs another SMS. On top of that, the supplier and admin apps text codes to numbers that are then
refused. The goal is to make SMS rare: sent at sign-up, for a forgotten password, and one last time
for existing users while they set a password. Nothing should send an SMS on an ordinary sign-in.

## Goals

- **Sign-up (buyers):** phone, one SMS code, then a password.
- **Phone sign-in:** phone and password, with no SMS.
- **Staying signed in:** sign-ins renew while the app or website is used, so regular users never sign
  in again.
- **No wasted codes:** codes go only to accounts that exist and may use the app asking.
- **Forgot password:** the reset code goes by email when the account has one (free), otherwise by SMS.

## Non-goals and anti-goals

- No sign-up in the supplier and admin apps. Those accounts are still linked by an admin.
- Email sign-in stays as built: email, password, then an emailed code every time. That was the user's
  explicit choice. Emails are cheap.
- **Anti-goal:** a change that lets someone keep signing in by SMS code forever. Setting a password
  is **required** (the user decided this).
- **Anti-goal:** a weaker account. Passwords keep the existing rule (12+ characters, at least one
  special character; `passwordProblem` in `@stroybazaar/shared`). A stolen password must be slowed
  down by the lockout.

## Approaches considered

- **A. Passwords:** sign up once with SMS, then sign in with phone and password.
- **B. Longer sessions:** keep SMS sign-in, but renew sessions while the app is used.
- **C. Both.** **Picked by the user**, for the fewest SMS: passwords remove the SMS from sign-in,
  and renewal removes the re-sign-in every 30 days.

## Design

### One password per account

`User.passwordHash` (added on `email-sign-in`) becomes the account password, used with the phone or
the email. Accounts that already set one for email keep it.

### Sign-up: buyer website and buyer app

1. `POST /auth/signup/request {phone}`:
   - If the phone already has an account, answers `409 PHONE_TAKEN` ("already registered — log in")
     and sends nothing.
   - Otherwise sends an SMS code with the new purpose `signup`.
   - **My call:** revealing that a number is registered is accepted. Phone numbers aren't secret on
     a marketplace, and a silent answer would make people wait for a code that never comes.
2. `POST /auth/signup/confirm {phone, code, password, name?}`:
   - Checks the password rule (`422 WEAK_PASSWORD` with `details.reason`).
   - Creates the buyer account and returns a session, the same `AuthToken` as today.

### Phone sign-in: all apps

- `POST /auth/password/login {phone, password, app}` returns `AuthToken`.
- A wrong password, or an unknown phone, gets `401 INVALID_CREDENTIALS`.
- App rules are applied after the password check, as today: `NO_SUPPLIER` and `NOT_A_MODERATOR`.
- An account with no password yet gets `409 PASSWORD_NOT_SET`. The form then offers "Send me a code
  to set a password" (next section).

### Existing accounts without a password (required setup)

1. `POST /auth/otp/request {phone, app}`. `app` is new. It sends an SMS only if:
   - the account exists,
   - it has no password,
   - and it may use that app.

   Otherwise it refuses, and nothing is sent:
   - unknown number: `404 NO_ACCOUNT` (the buyer UI points to sign-up)
   - access refused: `403 NO_SUPPLIER` or `NOT_A_MODERATOR`
   - password already set: `409 PASSWORD_SET`
2. `POST /auth/otp/verify {phone, code, app}` no longer returns a session. It returns
   `{setupToken, expiresIn}`: a short-lived token (10 minutes) that is good only for setting the
   password.
3. `POST /auth/password/setup {setupToken, password}` saves the password and returns `AuthToken`.
   - The buyer upsert on verify goes away: new buyers use sign-up.

### Email sign-in

Unchanged, except for adding an email to an account
(`POST /auth/email/link/confirm {email, code, password?}`):
- If the account already has a password, `password` is optional. When it's given, it must be the
  current password; it is not a way to change it.
- If the account has no password, `password` is required and sets it.

### Forgot password

1. `POST /auth/password/reset/request {phone | email, app}`:
   - The code goes by email if the account has an email, otherwise by SMS. The new purpose is
     `password_reset`, and the code is tied to the account (`userId`).
   - The answer says where the code went, `{sent: true, channel: "email" | "sms", to: masked}`, so
     the form can say "we emailed a.***@example.com".
   - Unknown accounts and refused apps answer as in the setup section.
2. `POST /auth/password/reset/confirm {phone | email, code, password}`:
   - Sets the new password, clears any lockout, ends every other session, and returns `AuthToken`.

### Changing the password while signed in

- `POST /auth/password/change {currentPassword, newPassword}` (authenticated).
- It ends other sessions and returns a fresh `AuthToken` for this device.
- It lives in the same Settings, Account or Profile section as email sign-in.

### Lockout

- Five wrong passwords in a row lock password sign-in for that account for 15 minutes. This covers
  both phone and email requests.
- While locked: `429 ACCOUNT_LOCKED` with `details.retryAfter`. The answer is the same whether or not
  the password is right.
- A successful sign-in or a reset clears the count.
- New columns: `User.failedLogins Int @default(0)`, `User.lockedUntil DateTime?`.
- The per-IP rate limit on `/v1/auth` stays.

### Sessions: renewal and ending them

- **`tokenVersion`:**
  - New column `User.tokenVersion Int @default(0)`, carried in the token as `tv`.
  - `authenticate` already re-reads the user on every request; it now also refuses a token whose
    `tv` doesn't match.
  - Tokens issued before this change have no `tv`. They are accepted while `tokenVersion` is 0, so
    nobody is signed out by the deploy.
- **What bumps `tokenVersion`:** logging out, a password change, and a reset. All of them end every
  session of that account. The user accepted "logging out ends sessions on other devices too".
- **Logging out:** `POST /auth/logout` (authenticated) bumps it. The apps call it, then forget the
  token as now.
- **Renewal:**
  - `POST /auth/refresh` (authenticated) returns a fresh 30-day `AuthToken` with the same `tv`.
  - Clients renew when their token is more than 1 day old, so an account used at least monthly
    never expires.
  - Websites: a Next.js `src/proxy.ts` in each website renews the token cookie on page requests,
    because server components can't set cookies.
  - Mobile apps: renew on app start and when the app returns to the foreground.

### Codes

- `OtpPurpose` gains `signup` and `password_reset`.
- The existing `login` purpose becomes the password-setup code.
- Throttling stays at 3 codes per target, channel and purpose per 10 minutes.

### What users see

**Website and app sign-in screen:**
- Phone tab: phone, password, "Log in", "Forgot password?" and, for buyers only, "No account? Sign
  up".
- Email tab: as now, plus "Forgot password?".
- `PASSWORD_NOT_SET` switches the form to "Send me a code", then code plus new password.

**Sign-up screen (buyers):** phone, then code plus password (plus an optional name).

**Settings, Account and Profile:** a "Password" section ("Change password") next to "Email sign-in".

**Texts:** in en, ru and tj in every app. Supplier-mobile keys keep the supplier website's wording
(an existing test checks this).

## Constraints

- Monorepo conventions: `ApiRouter`, zod from `@stroybazaar/server`, `ApiError` helpers, Prisma
  migrations, generated client types (`pnpm api:types`), and the shared `@stroybazaar/ui` forms.
- Development has no real SMS or email provider. Codes print as `[sms]` and `[email]`.
- Tests run against the `test` schema. Each behaviour above gets an auth-api test, written to fail
  first.

## Left to the builder

- Exact copy, layout and component split.
- How the mobile apps store `issuedAt` for renewal.
- The masking format for `to`.
