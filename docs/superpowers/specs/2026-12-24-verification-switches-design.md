# Verification switches for phone sign-up and sign-in — design

## Why

Admins want auth they can manage themselves, without a redeploy. Whether a phone number is proven by an
SMS code should be their call, made in admin-app and changed whenever the business needs it: off while
SMS is costly or not connected, on once numbers have to be real. Flexibility is the point (the user's
words). Turning verification back on must also catch up the accounts that signed up while it was off.

## Goals

Two switches on a new **Sign-in settings** page in admin-app:

- **Code at sign-up.**
  - On: a new buyer proves the phone with an SMS code before the account exists. This is today's
    behaviour.
  - Off: the buyer signs up with phone and password only, and can sign in right away.
- **Code at every sign-in.**
  - On: after the right password, every phone sign-in also needs an SMS code.
  - Off: the password alone.

The rule per phone sign-in (the user decided it):

| Code at sign-up | Code at every sign-in | Phone verified? | Sign-in asks for |
|---|---|---|---|
| off | off | either | password only |
| on | off | yes | password only |
| on | off | **no** | password, then a code once (it marks the phone verified) |
| any | on | either | password, then a code every time |

When a switch is off, that step needs no code at all (the user's words).

## Non-goals and anti-goals

- **Phone stays the identity.** No username and no email-only accounts: the user chose phone sign-up and
  sign-in only. `User.phone` stays required and unique.
- **Email sign-in keeps working as built:** email, password, then an emailed code every time. The
  switches don't change it. *My call:* this keeps the change small, and email codes cost nothing. Note
  that someone whose phone isn't verified can still sign in by email, if their account has one.
- **No sign-up in the supplier and admin apps.** This is unchanged.
- **Anti-goal:** a switch that weakens password reset. A forgotten-password reset always needs a code
  (by email when the account has one, else SMS), whatever the switches say. Otherwise anyone who knew
  the phone number could take over the account.
- **Anti-goal:** a code step that lets someone skip the password. The code is a second step after a
  correct password, never instead of one.
- **Anti-goal:** a visible change on the day this ships. The defaults (sign-up code on, sign-in code
  off) and the backfill below reproduce today's behaviour exactly.

## Constraints

- **SMS still only goes to the auth-api log** (`consoleSmsSender`). Turning a switch on in production
  means codes are read from the log until a real SMS provider is plugged in. The admin page says so
  while the console sender is in use.
- **The switches reach every client:** the buyer website (`apps/app`), the supplier and admin websites,
  the buyer and supplier mobile apps, and the generated `@stroybazaar/api-client`.
- **The existing protections stay:**
  - the password rule (`passwordProblem` in `@stroybazaar/shared`)
  - the lockout (5 wrong passwords, then 15 minutes)
  - codes: 3 per target per 10 minutes, 5 tries each, 5-minute life
  - the per-IP rate limits in `apps/auth-api/src/app.ts`

## Approaches considered

- **A. The server decides at each step.** Each answer says whether a code comes next. **Picked.** Its
  strength: a switch flipped while a form is open can never make the form ask for the wrong thing,
  because the answer comes from the request itself. It also follows the user's rule naturally, since
  the answer depends on that user's verified mark.
- **B. Clients fetch the settings first** (`GET /auth/config`) and render the form from them. Rejected:
  a form opened before a flip asks for the wrong step, so all 5 clients would need an error-and-retry
  path anyway. It also can't tell a client that one particular user needs a code.

The switches live in Postgres, read by auth-api on every request. A config file or an environment
variable would need a restart, which defeats the point.

## Design

### Data (`packages/db`)

- **New model `AuthSettings`:** a single row (`id = 1`) with:
  - `signUpCode Boolean @default(true)`
  - `signInCode Boolean @default(false)`
  - `updatedAt`
  - `updatedById String?` (the admin who last changed it)

  It's read with an upsert-on-read so a missing row means the defaults.
- **New column `User.phoneVerifiedAt DateTime?`.**
  - **It's set by:** a sign-up code, a sign-in code, an SMS setup code (`/auth/otp/verify`), and an
    SMS password reset.
  - **It's not set by** an email password reset, because that proves the email, not the phone.
- **Migration backfill:** `phoneVerifiedAt = createdAt` for every existing user. *My call:* until now,
  every way to get in has sent a code to the phone. Admin-linked accounts that never signed in still
  sent a code the first time they used `/auth/otp/*`.

### auth-api

`loadAuthSettings()` reads the row on each request. It's one indexed row, so there's no cache and no
staleness.

**Sign-up (buyers):**

- `POST /auth/signup/request {phone}`. `PHONE_TAKEN` behaves as today.
  - With **sign-up code on**, it sends the SMS as today and answers `{ codeSent: true, expiresIn }`.
  - With it off, it sends nothing and answers `{ codeSent: false }`.
- `POST /auth/signup/confirm {phone, password, name?, code?}`.
  - With sign-up code on, `code` is required and checked as today, and the account is created with
    `phoneVerifiedAt = now`.
  - With it off, `code` is ignored and the account is created with `phoneVerifiedAt = null`.
  - If the switch was turned on between the two calls and no code came, it answers
    `409 CODE_REQUIRED`. The client then goes back to the request step, which sends a code.
  - Either way it returns `AuthToken`, so the user is signed in.

**Phone sign-in:**

- `POST /auth/password/login {phone, password, app}`.
  - The password, the lockout and the `app` checks come first, exactly as today.
  - Then `needsCode = signInCode || (signUpCode && !user.phoneVerifiedAt)`.
    - Not needed: it returns `AuthToken`, as today.
    - Needed: it sends an SMS code (purpose `login`, `userId` set) and answers
      `{ codeRequired: true, challengeToken, expiresIn, to: "+992 ••• •• 01" }`.
  - **The challenge token** is a signed JWT with a 10-minute life. It carries the user id, the `app`,
    and `tokenVersion`, and is built like the existing setup token (`signSetupToken` in
    `@stroybazaar/server`) but with its own audience, so neither can be used as the other.
- `POST /auth/password/login/verify {challengeToken, code}`.
  - It checks the token and its `tokenVersion`, consumes the code, sets `phoneVerifiedAt` if empty,
    and returns `AuthToken`.
  - An invalid or expired token answers `401 CHALLENGE_INVALID`; a wrong code answers `401 OTP_INVALID`
    (5 tries per code).
- `POST /auth/password/login/resend {challengeToken}` sends a fresh code under the existing per-target
  throttle, so the client doesn't have to keep the password to ask again.
- **The response type of `/auth/password/login` becomes a union** (`AuthToken` or `CodeRequired`),
  documented in the OpenAPI document. Clients tell them apart by the `codeRequired` field.

**Unchanged:** first-password setup (`/auth/otp/*` and `/auth/password/setup`) still always uses a
code, because it's the path for accounts from before passwords. It now also sets `phoneVerifiedAt`.
Password reset, change, logout, refresh, and email sign-in are also unchanged.

### admin-api

- `GET /v1/admin/settings/auth` returns `{ signUpCode, signInCode, updatedAt, updatedBy }`.
- `PUT /v1/admin/settings/auth {signUpCode, signInCode}` saves the switches and records the admin.
- Both are admins only.
- The admin user list and the user detail page show `phoneVerified` (true, or false with "not
  verified").

### admin-app

**A new page, `/admin/settings`**, added to the admin navigation:

```
Sign-in settings
[x] Code at sign-up       New buyers confirm their phone with an SMS code.
[ ] Code at every sign-in Every phone sign-in also needs an SMS code.
    Accounts with an unverified phone (12) will be asked for a code once at their next sign-in.
SMS is only written to the server log until an SMS provider is connected.          [Save]
```

- The count line appears when sign-up code is on and sign-in code is off. It comes from the settings
  answer (`unverifiedUsers`).
- The users list gets an "unverified phone" badge, plus a filter for it.

### Clients

All 5 clients handle the two new answers.

- **Sign-up (buyer website and buyer app):**
  - After the phone step, `codeSent: false` skips the code field and goes straight to the password.
  - `CODE_REQUIRED` at confirm goes back to the phone step.
- **Sign-in (all 5):**
  - After phone and password, `codeRequired: true` shows a code step: "We sent a code to +992 ••• •• 01",
    a code field, and "Send again".
  - The websites keep the challenge token in a short-lived httpOnly cookie, the same way they handle
    session cookies today. The mobile apps keep it in memory.
- **The websites' dev hints** (shown outside production) say the code is in the auth-api log.

### Tests

- **auth-api:** every row of the rule table, plus:
  - a switch flip between request and confirm (`CODE_REQUIRED`)
  - challenge token misuse: wrong audience, expired, old `tokenVersion`
  - resend throttling
  - that `phoneVerifiedAt` is set by each path that should set it and not by an email reset
- **admin-api:** settings read and write, and non-admins refused.
- **Clients:** as the existing tests cover them (supplier-mobile has vitest).

### Docs

- `docs/api-integration.md`: the new answers and endpoints.
- `docs/development.md`: where the switches are and that codes go to the log.
- `deploy/README.md`: how to read codes in production.

## Left to the builder

- Exact copy and translations (ru, tj, en), following the existing forms.
- Component structure in each client.
- Whether `unverifiedUsers` is computed per request or on demand.
- The names of the new zod schemas, following `apps/auth-api/src/schemas.ts`.
