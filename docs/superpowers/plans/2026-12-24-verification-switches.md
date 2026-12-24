# Verification Switches Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admins switch the SMS code at sign-up and at every sign-in on and off in admin-app. Accounts
that signed up without a code are caught up at their next sign-in once the sign-up code is back on.

**Architecture:**
- One `AuthSettings` row in Postgres, read on every request through a helper in `@stroybazaar/server`.
- auth-api decides at each step whether a code comes next. Sign-up request answers `codeSent`; password
  login answers either a session or `codeRequired` with a signed challenge token, which a new verify
  endpoint exchanges, with the SMS code, for the session.
- admin-api reads and writes the row; admin-app gets a settings page.
- The shared website sign-in (`@stroybazaar/api-client` + `@stroybazaar/ui`) and both mobile apps
  handle the new answers.

**Tech Stack:** Prisma 6 / Postgres, Express 5 + zod-to-openapi, jose JWTs, vitest + supertest, Next.js
(server actions), Expo / React Native.

**Spec:** `docs/superpowers/specs/2026-12-24-verification-switches-design.md`

## Global Constraints

- **Defaults:** `signUpCode = true`, `signInCode = false`. A missing row means the defaults.
- **Rule:** `needsCode = signInCode || (signUpCode && !user.phoneVerifiedAt)`, checked only after the
  password, lockout and `app` checks pass.
- **Challenge token:** 10 minutes; `typ: "challenge"`, carrying the user id (`sub`), `app` and `tv`
  (tokenVersion). It must never verify as a login token or a setup token.
- **Codes:** the existing rules (`OTP_TTL_SECONDS = 300`, 3 per target per 10 minutes, 5 tries). A
  sign-in code uses purpose `login` with `userId` set to the account.
- **`phoneVerifiedAt` is set by:** a sign-up code, a sign-in code, `/auth/otp/verify` (first-password
  setup), and a password reset whose code went by SMS. It's **never set** by an email reset or email
  sign-in.
- **Password reset always needs a code**, whatever the switches say.
- **New error codes:** `409 CODE_REQUIRED` (sign-up confirm without a code while the switch is on) and
  `401 CHALLENGE_INVALID`.
- **Copy:** in ru, tj and en, in every app's dictionary, following the existing keys.

## Review Focus

1. **Switch turned off while a user is on the code step.** `/auth/password/login/verify` with a valid
   token and code must still sign in. Settings are not re-checked there. Test in Task 3.
2. **Password reset or logout during a code step.** A challenge token minted before a `tokenVersion`
   bump must answer `401 CHALLENGE_INVALID`. Test in Task 3.
3. **Hitting "Send again" too often.** Past 3 codes in 10 minutes, `/auth/password/login/resend` answers
   the same `200` and no SMS goes out. Test in Task 3.
4. **Unverified user resets the password by email.** The reset signs them in, but `phoneVerifiedAt`
   stays null, so the next phone sign-in (sign-up code on) still asks for a code. Test in Task 3.
5. **Legacy account without a password** while `signInCode` is on. Login must still answer
   `409 PASSWORD_NOT_SET` before any code is sent, and the setup path marks the phone verified. Test in
   Task 3.

---

### Task 1: Schema, migration and test seeds

**Files:**
- Modify: `packages/db/prisma/schema.prisma` (the `User` model, plus a new `AuthSettings` model)
- Create: `packages/db/prisma/migrations/20261224120000_verification_switches/migration.sql`
- Modify: `packages/db/prisma/seed.ts` (seeded users get `phoneVerifiedAt: new Date()`)
- Modify: `apps/auth-api/test/helpers.ts` (`seedAccounts` sets `phoneVerifiedAt: new Date()` on all 3 users)
- Modify: `apps/admin-api/test/admin.test.ts` (users created in `beforeEach` get `phoneVerifiedAt`)

**Interfaces:**
- Produces:
  - `User.phoneVerifiedAt DateTime?`
  - `model AuthSettings { id Int @id @default(1); signUpCode Boolean @default(true); signInCode Boolean @default(false); updatedAt DateTime @updatedAt; updatedById String? }`

- [ ] **Step 1:** Add the column and model, then run `pnpm db:migrate --name verification_switches`
  (or write the SQL by hand under the folder above).
- [ ] **Step 2:** Append the backfill to `migration.sql`: `UPDATE "User" SET "phoneVerifiedAt" = "createdAt";`
- [ ] **Step 3:** Update `seed.ts` and the two test seeds as listed.
- [ ] **Step 4:** Run `pnpm db:generate && pnpm test --filter=@stroybazaar/auth-api --filter=@stroybazaar/admin-api`.
  Expected: all existing tests pass unchanged.
- [ ] **Step 5:** Commit: `git commit -m "db: auth settings and phone verified mark"`

### Task 2: Settings helper and sign-up switch

**Files:**
- Create: `packages/server/src/auth-settings.ts`; export it from `packages/server/src/index.ts`
- Modify: `apps/auth-api/src/routes/signup.ts`
- Modify: `apps/auth-api/src/schemas.ts` (add `SignUpRequestResult`; make `code` optional in `SignUpConfirm`)
- Test: `apps/auth-api/test/signup.test.ts`

**Interfaces:**
- Produces:
  - `loadAuthSettings(): Promise<{ signUpCode: boolean; signInCode: boolean; updatedAt: Date | null; updatedById: string | null }>`.
    It does `findUnique({ where: { id: 1 } })` and falls back to the defaults, so reading never writes.
  - `saveAuthSettings(values: { signUpCode: boolean; signInCode: boolean }, adminId: string): Promise<ReturnType<typeof loadAuthSettings>>`,
    an upsert on `id: 1`.
  - Test helper in `apps/auth-api/test/helpers.ts`:
    `setSwitches(values: Partial<{ signUpCode: boolean; signInCode: boolean }>): Promise<void>`,
    an upsert on `id: 1`.
  - `POST /auth/signup/request` answers `SignUpRequestResult = { codeSent: boolean; expiresIn?: number }`.
  - `POST /auth/signup/confirm` takes `{ phone, password, name?, code? }`.

- [ ] **Step 1: Write the failing tests** in `signup.test.ts`. Change the existing first test's
  expectation to `{ codeSent: true, expiresIn: 300 }`, then add:

```ts
it("sign-up code off: no SMS, account is unverified and signed in", async () => {
  await setSwitches({ signUpCode: false });
  await http().post("/v1/auth/signup/request").send({ phone: NEW }).expect(200, { codeSent: false });
  const res = await http().post("/v1/auth/signup/confirm").send({ phone: NEW, password: PASSWORD }).expect(200);
  expect(res.body.tokenType).toBe("Bearer");
  expect(sent).toEqual([]);
  expect((await prisma.user.findUniqueOrThrow({ where: { phone: NEW } })).phoneVerifiedAt).toBeNull();
});

it("sign-up code on: the account is created verified", async () => {
  await http().post("/v1/auth/signup/request").send({ phone: NEW }).expect(200);
  await http().post("/v1/auth/signup/confirm").send({ phone: NEW, code: lastCodeFor(NEW), password: PASSWORD }).expect(200);
  expect((await prisma.user.findUniqueOrThrow({ where: { phone: NEW } })).phoneVerifiedAt).toBeInstanceOf(Date);
});

it("switch turned on between request and confirm: 409 CODE_REQUIRED", async () => {
  await setSwitches({ signUpCode: false });
  await http().post("/v1/auth/signup/request").send({ phone: NEW }).expect(200);
  await setSwitches({ signUpCode: true });
  const res = await http().post("/v1/auth/signup/confirm").send({ phone: NEW, password: PASSWORD }).expect(409);
  expect(res.body.code).toBe("CODE_REQUIRED");
  expect(await prisma.user.count({ where: { phone: NEW } })).toBe(0);
});

it("sign-up code off: a code sent anyway is ignored", async () => {
  await setSwitches({ signUpCode: false });
  await http().post("/v1/auth/signup/confirm").send({ phone: NEW, code: "000000", password: PASSWORD }).expect(200);
});
```

- [ ] **Step 2:** Run `pnpm --filter @stroybazaar/auth-api test -- signup`. Expected: the new tests
  fail (`codeSent` is missing, and `CODE_REQUIRED` isn't implemented).
- [ ] **Step 3:** Implement `auth-settings.ts`, then the request and confirm branches in `signup.ts`.
  `PHONE_TAKEN` and the weak-password check still come first.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5:** Commit: `git commit -m "auth-api: sign-up code switch"`

### Task 3: Sign-in code step

**Files:**
- Modify: `packages/server/src/auth.ts` (challenge token)
- Modify: `apps/auth-api/src/routes/password.ts`: the login branch; new verify and resend routes; the
  reset confirm sets `phoneVerifiedAt` when the code went by SMS
- Modify: `apps/auth-api/src/routes/auth.ts`: `/auth/otp/verify` sets `phoneVerifiedAt`
- Modify: `apps/auth-api/src/schemas.ts`: `CodeRequired`, `PasswordLoginResult`, `LoginCodeVerify`, `LoginCodeResend`
- Modify: `apps/auth-api/src/app.ts`: add `/v1/auth/password/login/resend` to the per-IP code limiter,
  and `/v1/auth/password/login/verify` to the check limiter
- Test: create `apps/auth-api/test/login-code.test.ts`

**Interfaces:**
- Consumes: `loadAuthSettings` and `setSwitches` (Task 2); `maskTarget` (`routes/password.ts`);
  `issueCode` and `consumeCode` (`otp.ts`).
- Produces:
  - `signChallengeToken(userId: string, app: SetupApp, tv: number): Promise<{ token: string; expiresAt: Date }>`
  - `verifyChallengeToken(token: string): Promise<{ userId: string; app: SetupApp; tv: number } | null>`.
    Both are exported from `@stroybazaar/server`, with `typ: "challenge"`.
  - `POST /auth/password/login` answers `PasswordLoginResult = AuthToken | CodeRequired`, where
    `CodeRequired = { codeRequired: true; challengeToken: string; expiresIn: number; to: string }`.
    `expiresIn` is the code's life (300).
  - `POST /auth/password/login/verify {challengeToken, code}` answers `AuthToken`.
    Errors: `401 CHALLENGE_INVALID` (bad, expired, or stale `tv`), `401 OTP_INVALID`, and `403` from
    `checkAppAccess`.
  - `POST /auth/password/login/resend {challengeToken}` answers
    `{ sent: true, expiresIn: 300, to: string }` even when throttled.

- [ ] **Step 1: Write the failing tests** in `login-code.test.ts`. Use the buyer `+992925550101`, given
  a password through the existing helper.
  - `"verified user, default switches: password only"`: login answers a `token` and `sent` is empty.
  - `"unverified user, sign-up code on: one code, then password only"`. Set `phoneVerifiedAt: null`.
    1. Login answers `codeRequired: true` with `to` masked, and `sent` has 1 message.
    2. Verify with `lastCodeFor` answers a `token`, and `phoneVerifiedAt` is now set.
    3. A second login answers a `token`, and `sent` still has 1 message.
  - `"unverified user, both switches off: password only"`.
  - `"sign-in code on: every sign-in needs a code, verified or not"`: 2 logins, each answering
    `codeRequired`.
  - `"wrong password never sends a code"`: 401, and `sent` is empty.
  - `"challenge token can't be used as a session or a setup token"`: `POST /v1/auth/refresh` with it as Bearer
    answers 401, and `/v1/auth/password/setup` with it answers 401 `SETUP_INVALID`.
  - `"stale challenge after password reset: 401 CHALLENGE_INVALID"` (Review Focus 2). Bump the user's
    `tokenVersion` in the database between login and verify.
  - `"switch turned off mid-step: verify still signs in"` (Review Focus 1).
  - `"resend is throttled at 3 codes per 10 minutes"` (Review Focus 3): a login and 3 resends all answer
    200, and `sent` has exactly 3 messages.
  - `"email reset leaves the phone unverified"` (Review Focus 4). The user is unverified and has an
    email. Reset by email, then a phone login answers `codeRequired`.
  - `"SMS reset marks the phone verified"`.
  - `"setup code marks the phone verified; PASSWORD_NOT_SET comes before any code"` (Review Focus 5).
    `signInCode` is on and the user has no password: login answers 409 `PASSWORD_NOT_SET` and `sent` is
    empty. After `/otp/request`, `/otp/verify` and `/password/setup`, `phoneVerifiedAt` is set.
  - `"supplier app: code step still enforces app access"`. A buyer-only user with `app: "supplier"`
    gets 403 at login, before any code is sent.
- [ ] **Step 2:** Run `pnpm --filter @stroybazaar/auth-api test -- login-code`. Expected: FAIL.
- [ ] **Step 3:** Implement the token pair in `auth.ts`, next to the setup token. Then implement the
  routes and the `phoneVerifiedAt` writes. Verify sets `phoneVerifiedAt` only when it's null; use
  `updateMany` with `phoneVerifiedAt: null` so it isn't overwritten.
- [ ] **Step 4:** Run `pnpm --filter @stroybazaar/auth-api test`. Expected: every auth-api test passes,
  including the OpenAPI validation test.
- [ ] **Step 5:** Commit: `git commit -m "auth-api: sign-in code step and phone verification"`

### Task 4: admin-api settings and the verified mark

**Files:**
- Create: `apps/admin-api/src/routes/settings.ts`, registered in `apps/admin-api/src/app.ts`
- Modify: `apps/admin-api/src/schemas.ts`: `AuthSettings`, `UpdateAuthSettings`; `AdminUser.phoneVerified`
- Modify: `apps/admin-api/src/routes/users.ts`: the `phoneVerified` field and a `phoneVerified=false` query filter
- Test: `apps/admin-api/test/admin.test.ts`

**Interfaces:**
- Consumes: `loadAuthSettings` and `saveAuthSettings` (Task 2).
- Produces:
  - `GET /v1/admin/settings/auth` and `PUT /v1/admin/settings/auth {signUpCode, signInCode}`, both
    answering
    `AuthSettings = { signUpCode; signInCode; updatedAt: string | null; updatedBy: { id; name: string | null; phone } | null; unverifiedUsers: number; smsDelivery: "log" | "provider" }`.
  - `smsDelivery` is `"provider"` only when the env var `SMS_PROVIDER` is set (*plan call*: auth-api
    has no real sender yet, so this is `"log"` everywhere today).
  - `AdminUser.phoneVerified: boolean`, and `GET /v1/admin/users?phoneVerified=false`.

- [ ] **Step 1: Write the failing tests:**
  - `"admin reads default auth settings"`: answers `{ signUpCode: true, signInCode: false, updatedBy: null, smsDelivery: "log" }`.
  - `"admin saves switches and is recorded"`: a PUT, then a GET shows the new values and `updatedBy.id === adminId`.
  - `"buyer can't read or change auth settings"`: 403 on both.
  - `"user list shows phoneVerified and filters unverified"`: create 1 unverified user; the filter
    returns only that user, and `unverifiedUsers === 1`.
- [ ] **Step 2:** Run `pnpm --filter @stroybazaar/admin-api test`. Expected: FAIL.
- [ ] **Step 3:** Implement the route, the schemas and the users change.
- [ ] **Step 4:** Run the same command. Expected: PASS, including the OpenAPI validation.
- [ ] **Step 5:** Commit: `git commit -m "admin-api: auth settings and phone verified"`

### Task 5: Shared website sign-in (buyer, supplier and admin sites)

**Files:**
- Regenerate: `packages/api-client/src/generated/*` (`pnpm api:types`)
- Modify: `packages/api-client/src/sign-in.ts`
- Modify: `packages/ui/src/sign-in.tsx`
- Modify: the dictionaries in `apps/app/src/lib/dictionaries.ts`,
  `apps/admin-app/src/lib/dictionaries.ts` and `apps/supplier-app/src/lib/dictionaries.ts`
  (new `login.codeSentTo`, `login.resend`, and the dev hint in the existing style)
- Test: `packages/api-client/src/sign-in.test.ts`

**Interfaces:**
- Consumes: the new auth-api answers (Tasks 2 and 3).
- Produces:
  - New `SignInStep` value: `"loginCode"`.
  - `SignInState` gains `challengeToken?: string` and `signupWithoutCode?: boolean`.
  - New intents: `"loginVerify"` (fields `challengeToken`, `code`) and `"loginResend"` (field `challengeToken`).
  - `"signupRequest"` returns `{ step: "signupCode", phone, signupWithoutCode: !codeSent }`.
  - The form hides the code field when `signupWithoutCode` is set, and resubmits it as a hidden field.
  - `CODE_REQUIRED` at `"signupConfirm"` returns `{ step: "signup", phone, error }`.
  - *Plan call (differs from the spec):* the challenge token rides in a hidden form field, as
    `setupToken` already does, rather than in a cookie. It's useless without the SMS code and expires
    in 10 minutes.

- [ ] **Step 1: Write the failing tests** in `sign-in.test.ts`, following its existing fetch mock:
  - `"password answer with codeRequired goes to loginCode with the token and masked number"`.
  - `"loginVerify returns the session"`.
  - `"loginResend stays on loginCode and keeps the token"`.
  - `"CHALLENGE_INVALID at loginVerify goes back to password"`.
  - `"signupRequest with codeSent false skips the code"`: the state has `signupWithoutCode: true`, and
    `signupConfirm` sends no `code`.
  - `"CODE_REQUIRED at signupConfirm returns to the phone step"`.
- [ ] **Step 2:** Run `pnpm --filter @stroybazaar/api-client test`. Expected: FAIL.
- [ ] **Step 3:** Implement it in `sign-in.ts`, then add the `loginCode` case to `sign-in.tsx`. It
  shows "We sent a code to {to}", the code field, "Verify" and "Send again", reusing `CodeField`.
- [ ] **Step 4:** Run the api-client tests, then
  `pnpm typecheck --filter=@stroybazaar/app --filter=@stroybazaar/admin-app --filter=@stroybazaar/supplier-app`.
  Expected: PASS and no type errors.
- [ ] **Step 5:** Manual check in `pnpm dev`, as the buyer on the buyer site:
  1. With `signInCode` on (set through `pnpm db:studio`), the code step shows. Entering the code from
     the auth-api terminal signs you in.
  2. With `signUpCode` off, sign-up shows no code field.
- [ ] **Step 6:** Commit: `git commit -m "Websites: verification code steps"`

### Task 6: admin-app settings page and users badge

**Files:**
- Create: `apps/admin-app/src/app/admin/settings/page.tsx`
- Modify: `apps/admin-app/src/components/shell.tsx` (nav entry `{ href: "/admin/settings", label: "nav.settings", icon: <Settings/> }` from lucide-react)
- Modify: `apps/admin-app/src/lib/actions.ts` (`saveAuthSettings` server action, calling the admin-api PUT)
- Modify: `apps/admin-app/src/app/admin/users/page.tsx` (an "Unverified phone" badge, and a filter link to `?phoneVerified=false`)
- Modify: `apps/admin-app/src/lib/dictionaries.ts` (ru, tj, en)

**Interfaces:**
- Consumes: `GET` and `PUT /v1/admin/settings/auth` and `AdminUser.phoneVerified` (Task 4), through
  the regenerated api-client (Task 5).

- [ ] **Step 1:** Build the page with 2 checkboxes, the spec's copy, and one Save button, using the
  existing `action-form.tsx` pattern.
  - When `signUpCode && !signInCode && unverifiedUsers > 0`, show "{n} accounts with an unverified
    phone will be asked for a code once at their next sign-in."
  - When `smsDelivery === "log"`, show "SMS is only written to the server log until an SMS provider is
    connected."
  - Show `updatedBy` and `updatedAt` under the form.
- [ ] **Step 2:** Add the nav entry and the users badge and filter.
- [ ] **Step 3:** Run `pnpm typecheck --filter=@stroybazaar/admin-app && pnpm --filter @stroybazaar/admin-app build`.
  Expected: success.
- [ ] **Step 4:** Manual check in `pnpm dev`:
  1. Toggle both switches and save. Reload, and the values persist.
  2. The users list filter shows the unverified buyer created in the Task 5 check.
- [ ] **Step 5:** Commit: `git commit -m "admin-app: sign-in settings page"`

### Task 7: Buyer mobile app

**Files:**
- Modify: `apps/mobile-app/src/api/client.ts`
  - `passwordLogin` returns `Session | CodeRequired`
  - new `verifyLoginCode(challengeToken, code): Promise<Session>`
  - new `resendLoginCode(challengeToken): Promise<{ to: string }>`
  - `requestSignUp` returns `{ codeSent: boolean }`
- Modify: `apps/mobile-app/src/components/SignIn.tsx`
  - new step `{ kind: 'loginCode'; challengeToken: string; to: string }`
  - sign-up skips the code input when `codeSent` is false
  - `CODE_REQUIRED` goes back to the sign-up phone step
- Modify: `apps/mobile-app/src/i18n/translations.ts` (ru, tj, en: `auth.codeSentTo`, `auth.resend`)

- [ ] **Step 1:** Implement the client functions and the step, keeping the challenge token in
  component state only.
- [ ] **Step 2:** Run `pnpm --filter @stroybazaar/mobile-app typecheck && pnpm --filter @stroybazaar/mobile-app validate:api`.
  Expected: PASS.
- [ ] **Step 3:** Manual check with `pnpm dev` and Expo web (`w`): the sign-in code step, and sign-up
  without a code, under the relevant switches.
- [ ] **Step 4:** Commit: `git commit -m "Mobile app: verification code steps"`

### Task 8: Supplier mobile app

**Files:**
- Modify: `apps/supplier-mobile/src/api/client.ts`
  - `passwordLogin` returns `Session | CodeRequired`
  - new `verifyLoginCode` and `resendLoginCode`, with the same signatures as in Task 7
- Modify: `apps/supplier-mobile/src/screens/SignInScreen.tsx` (the `loginCode` step)
- Modify: supplier-mobile's translations file (the same keys as in Task 7)
- Test: `apps/supplier-mobile/src/api/client.test.ts`

- [ ] **Step 1: Write the failing tests:**
  - `"passwordLogin passes a codeRequired answer through"`.
  - `"verifyLoginCode posts challengeToken and code to /auth/password/login/verify"`.
- [ ] **Step 2:** Run `pnpm --filter @stroybazaar/supplier-mobile test`. Expected: FAIL.
- [ ] **Step 3:** Implement the client functions and the screen step.
- [ ] **Step 4:** Run `pnpm --filter @stroybazaar/supplier-mobile test && pnpm --filter @stroybazaar/supplier-mobile typecheck`.
  Expected: PASS.
- [ ] **Step 5:** Commit: `git commit -m "Supplier mobile: sign-in code step"`

### Task 9: Docs and a full check

**Files:**
- Modify: `docs/api-integration.md` (the new answers, endpoints and error codes)
- Modify: `docs/development.md` (the switches live in admin-app under Settings; codes are in the
  auth-api terminal)
- Modify: `deploy/README.md` (production codes are in the auth-api log; the switches are managed in admin-app)

- [ ] **Step 1:** Write the docs.
- [ ] **Step 2:** Run `pnpm typecheck && pnpm test && pnpm validate:api`. Expected: every task passes.
- [ ] **Step 3:** Commit: `git commit -m "Docs: verification switches"`
