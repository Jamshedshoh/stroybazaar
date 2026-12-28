# Telegram Code Choice Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** After a right password, an account with Telegram connected chooses where its sign-in code goes (Telegram or SMS) before anything is sent, on every sign-in and every sign-in screen.

**Architecture:**
- auth-api's password login stops sending for connected accounts. It answers `CodeRequired` with `channel: null`.
- The existing resend route, now also taking `channel: "telegram"`, sends the first code the chosen way.
- The shared web flow (packages/api-client + packages/ui) and both Expo apps add a "choose" step between the password and the code.

**Tech Stack:** Express + zod OpenAPI (auth-api), vitest + supertest, Next.js server actions (packages/api-client `signInStep`, packages/ui), Expo/React Native.

**Spec:** `docs/superpowers/specs/2026-12-28-telegram-code-choice-design.md`

## Global Constraints

- Nothing is sent before the person picks, for a connected account whose code doesn't prove the phone.
- Unchanged:
  - accounts without Telegram, and codes that prove the phone (SMS at once);
  - sign-up, first password and reset;
  - throttling (3 codes per way per 10 minutes);
  - the challenge lifetime;
  - verify accepting either way's code.
- `POST /auth/password/login/resend` with no `channel` behaves as today: Telegram for a connected account, falling back to SMS. Old app builds rely on it.
- Texts, verbatim:
  - `login.chooseTitle`:
    - en "Where should we send your sign-in code?"
    - ru "Куда отправить код для входа?"
    - tj "Рамзи воридшавиро ба куҷо фиристем?"
  - `login.chooseTelegram`:
    - en "To Telegram"
    - ru "В Telegram"
    - tj "Ба Telegram"
  - `login.chooseSms`:
    - en "By SMS to {to}"
    - ru "SMS на {to}"
    - tj "Бо SMS ба {to}"
  - The buyer app uses the same texts as `auth.chooseTitle`, `auth.chooseTelegram` and `auth.chooseSms`, with `{{to}}`.
- Regenerate API types with `pnpm api:types`. Then `git checkout --` every generated file whose only change is line endings.
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- The owner's local data and dev servers (ports 3000–3002, 4000–4006) are not touched. The browser check runs on my own stack.

## Review Focus

1. **A send that fails on the choose step keeps the choice on screen.** This covers both channels failing (503 `CODE_NOT_SENT`) and the throttle, so the person can pick again rather than land on a code step with no code. Pinned by Task 2 "a failed send keeps the choice on screen".
2. **A choice left past the 10 minutes goes back to the password,** not to an error loop. Pinned by Task 2 "an expired choice goes back to the password".
3. **Telegram disconnected between the password and the pick:** picking Telegram sends an SMS, and the code step says "we texted". Pinned by Task 1 "a Telegram pick after disconnecting goes by SMS".
4. **The country turned off between the password and the pick:** nothing is sent. The resend route now sends every connected account's first code, so it gets the country check that the last review deferred. Pinned by Task 1 "a pick after the country was turned off sends nothing".
5. **Repeated taps on a choice:** each tap counts toward the same 3-per-10-minutes limit. Pinned by Task 1 "picking counts toward the 3-per-10-minutes limit".

---

### Task 1: auth-api asks before sending

**Files:**
- Modify: `apps/auth-api/src/schemas.ts`. `CodeRequired.channel` becomes nullable; `LoginCodeResend.channel` becomes `z.enum(["sms", "telegram"]).optional()`.
- Modify: `apps/auth-api/src/routes/password.ts`:
  - the login handler, about lines 46–64;
  - the resend handler, about lines 141–160;
  - both route descriptions.
- Modify: `packages/api-client/src/generated/auth.ts`, regenerated.
- Modify: `docs/api-integration.md`, the "Sign-in code step" paragraph.
- Modify: `deploy/README.md`, "Sign-in codes in Telegram".
- Test: `apps/auth-api/test/login-code.test.ts` (describe "Telegram codes") and `apps/auth-api/test/countries.test.ts`.

**Interfaces:**
- Produces:
  - `POST /auth/password/login` returns `CodeRequired { codeRequired: true, challengeToken, expiresIn, to, channel: "sms" | "telegram" | null }`. `null` means nothing was sent yet; ask.
  - `POST /auth/password/login/resend` takes `{ challengeToken, channel?: "sms" | "telegram" }` and returns `LoginCodeResent { sent, expiresIn, to, channel: "sms" | "telegram" }`.
  - The generated `Auth["CodeRequired"]["channel"]` type is `"sms" | "telegram" | null`.

- [ ] **Step 1: Write the failing tests.** In "Telegram codes", widen the `resend` helper's `channel` to `"sms" | "telegram"`. Replace "connected, both switches off: the code goes to Telegram, not SMS" with these:

```ts
it("connected: a right password asks where to send, and sends nothing", async () => {
  await setSwitches({ signUpCode: false, signInCode: false });
  await connectBuyer();
  const res = await passwordLogin().expect(200);
  expect(res.body).toEqual({ codeRequired: true, challengeToken: expect.any(String), expiresIn: 300, to: "+992*****0101", channel: null });
  expect(sent).toEqual([]);
  expect(sentTelegram).toEqual([]);
});

it("choosing Telegram sends the code there", async () => {
  const user = await connectBuyer();
  const res = await passwordLogin().expect(200);
  expect((await resend(res.body.challengeToken, "telegram").expect(200)).body).toEqual({ sent: true, expiresIn: 300, to: "+992*****0101", channel: "telegram" });
  expect(sentTelegram).toEqual([{ chatId: CHAT, message: expect.stringMatching(/^StroyBazaar code: \d{6}$/), meta: { purpose: "login_code", userId: user.id, confidential: true } }]);
  expect(sent).toEqual([]);
});

it("choosing SMS sends an SMS", async () => {
  await connectBuyer();
  const res = await passwordLogin().expect(200);
  expect((await resend(res.body.challengeToken, "sms").expect(200)).body.channel).toBe("sms");
  expect(sent).toHaveLength(1);
  expect(sentTelegram).toEqual([]);
});

it("a Telegram pick after disconnecting goes by SMS", async () => {
  await connectBuyer();
  const res = await passwordLogin().expect(200);
  await prisma.telegramSignIn.deleteMany();
  expect((await resend(res.body.challengeToken, "telegram").expect(200)).body.channel).toBe("sms");
});

it("picking counts toward the 3-per-10-minutes limit", async () => {
  await connectBuyer();
  const res = await passwordLogin().expect(200);
  for (let i = 0; i < 4; i++) await resend(res.body.challengeToken, "telegram").expect(200);
  expect(sentTelegram).toHaveLength(3);
});
```

  Then adapt the existing tests in that describe, so the first code comes from a pick:
  - "a Telegram code signs in and leaves the phone unverified": `resend(token, "telegram")` before verifying.
  - "the sign-in that proves a phone goes by SMS even when connected": its last line now expects `channel` to be `null`.
  - "Telegram refuses: the code goes by SMS instead":
    - the login expects `channel: null`;
    - `failNextTelegram` comes before `resend(token, "telegram")`, which expects `channel: "sms"`;
    - the next login expects `null`.
  - "Telegram and SMS both failing: 503, no session":
    - on the failing-SMS app, the login answers 200 with `channel: null`;
    - then the resend with `"telegram"` answers 503 `CODE_NOT_SENT`;
    - no `login` rows, no `otpCode` rows.
  - "Send by SMS instead: an SMS code, and both codes work" and "a wrong code counts against both live codes": pick `"telegram"` first.
  - "a resend without a way tries Telegram again" is renamed "a resend without a way sends to Telegram, as old app builds expect": login, then `resend(token)` answers `channel: "telegram"`; `sentTelegram` has 1 message.

  In `countries.test.ts`, add:

```ts
it("a pick after the country was turned off sends nothing", async () => {
  await setSwitches({ countries: ["tj", "uz"] });
  // Verified, so the code doesn't prove the phone and the choice is offered.
  const user = await prisma.user.create({ data: { phone: UZBEK, phoneVerifiedAt: new Date() } });
  await setPassword(UZBEK, TEST_PASSWORD);
  await prisma.telegramSignIn.create({ data: { userId: user.id, chatId: "777", name: "U", language: "en" } });
  const res = await http().post("/v1/auth/password/login").send({ phone: UZBEK, password: TEST_PASSWORD, app: "buyer" }).expect(200);
  await setSwitches({ countries: ["tj"] });
  await http().post("/v1/auth/password/login/resend").send({ challengeToken: res.body.challengeToken, channel: "sms" }).expect(403);
  expect(res.body.channel).toBeNull();
  expect(sent).toEqual([]);
});
```

- [ ] **Step 2: Run them to see them fail.** Run `pnpm --filter @stroybazaar/auth-api test`. Expected: the new and adapted tests fail (`channel` is `"telegram"`, not `null`; `"telegram"` is a 422 on resend; the resend after the country went off answers 200).

- [ ] **Step 3: Implement.**
  - Login: when the account is connected and `!provesPhone`, return `{ codeRequired: true, challengeToken, expiresIn: OTP_TTL_SECONDS, to, channel: null }` without calling `sendLoginCode`.
  - Resend: call `await assertPhoneAllowed(user.phone)` right after `challengedUser`. `wantSms` stays `body.channel === "sms"`; `"telegram"` and no channel both mean the default way.
  - Update both route descriptions and the `CodeRequired` schema description. Update `docs/api-integration.md` ("Sign-in code step": `channel: null` means ask, then resend with the chosen `channel`).
  - Update `deploy/README.md` "Sign-in codes in Telegram": people choose Telegram or SMS on each sign-in. Old app builds show the code step with nothing sent until "Send the code again", which goes to Telegram.
  - Regenerate the types with `pnpm api:types`.

- [ ] **Step 4: Run them to see them pass.** Run `pnpm --filter @stroybazaar/auth-api test && pnpm --filter @stroybazaar/api-client typecheck`. Expected: PASS.

- [ ] **Step 5: Commit** "auth-api: connected accounts choose where the sign-in code goes", with the files above (generated: only `auth.ts`).

### Task 2: The websites' choose step

**Files:**
- Modify: `packages/api-client/src/sign-in.ts`: `SignInStep` gains `"loginChoose"`; new intents `"chooseTelegram"` and `"chooseSms"`.
- Modify: `packages/ui/src/sign-in.tsx`: `SignInTextKey` gains the three keys; a `case "loginChoose"` in `Steps`.
- Modify: `apps/app/src/lib/dictionaries.ts`, `apps/supplier-app/src/lib/dictionaries.ts`, `apps/admin-app/src/lib/dictionaries.ts` and `apps/supplier-mobile/src/i18n/dictionaries.ts`: the three keys in en, ru and tj, after `"login.codeTelegram"`.
- Test: `packages/api-client/src/sign-in.test.ts`.

**Interfaces:**
- Consumes: Task 1's `CodeRequired.channel: null` and resend `channel: "telegram" | "sms"`.
- Produces:
  - State `{ step: "loginChoose", phone, challengeToken, sentTo }`.
  - The form posts `intent` `"chooseTelegram"` or `"chooseSms"` with `phone`, `challengeToken` and `sentTo`.
  - Success: `{ step: "loginCode", phone, challengeToken, sentTo: answer.to, codeChannel: answer.channel }`.
  - Failure: `CHALLENGE_INVALID` goes back to `{ step: "password", phone, error }`, as `loginVerify` does. Any other failure gives `{ step: "loginChoose", …, error }`.

- [ ] **Step 1: Write the failing tests** in `sign-in.test.ts`, in the style of the existing `loginSms` tests (respond, then `signInStep(form({...}), ctx)`, then compare the state and the request body):
  - "a connected account's password leads to the choice": the login answers `{ codeRequired: true, challengeToken: "c-1", expiresIn: 300, to: "+992*****0101", channel: null }`. Expected state `{ step: "loginChoose", phone: "+992925550101", challengeToken: "c-1", sentTo: "+992*****0101" }`.
  - "choosing Telegram sends it there and opens the code step": intent `chooseTelegram` sends `{ challengeToken: "c-1", channel: "telegram" }` to `/auth/password/login/resend`. On the answer `{ sent: true, expiresIn: 300, to: "+992*****0101", channel: "telegram" }`, the state is `loginCode` with `codeChannel: "telegram"`.
  - "choosing SMS sends an SMS": intent `chooseSms` sends `channel: "sms"`. The state is `loginCode` with `codeChannel: "sms"`.
  - "a failed send keeps the choice on screen": the resend answers 503 `CODE_NOT_SENT`. The state is `loginChoose` with an `error`.
  - "an expired choice goes back to the password": the resend answers 401 `CHALLENGE_INVALID`. The state's `step` is `"password"`.
- [ ] **Step 2: Run them to see them fail.** Run `pnpm --filter @stroybazaar/api-client test`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - **`signInStep`:** the `password` case goes to `loginChoose` when `codeRequired` has `channel === null`. Add the two `choose*` cases.
  - **`Steps`, `case "loginChoose"`:**
    - the `login.chooseTitle` text;
    - one form with hidden `{ intent: "chooseTelegram", phone, challengeToken, sentTo }` and a primary `SubmitButton` labelled `login.chooseTelegram`;
    - one form for `chooseSms` with a secondary button labelled `t("login.chooseSms", { to: sentTo })`;
    - `{error}`, then `back({ step: "password", phone })`.
  - **Dictionaries:** add the texts in Global Constraints.
- [ ] **Step 4: Run them to see them pass.** Run `pnpm --filter @stroybazaar/api-client test && pnpm --filter @stroybazaar/supplier-mobile test && pnpm --filter @stroybazaar/ui typecheck && pnpm --filter @stroybazaar/app typecheck && pnpm --filter @stroybazaar/supplier-app typecheck && pnpm --filter @stroybazaar/admin-app typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** "Websites: choose Telegram or SMS before the sign-in code".

### Task 3: The supplier app's choose step

**Files:**
- Modify: `apps/supplier-mobile/src/api/client.ts`: `CodeRequired.channel: CodeChannel | null`; `resendLoginCode(challengeToken, channel?: 'sms' | 'telegram')`.
- Modify: `apps/supplier-mobile/src/lib/signInSteps.ts`: add `stepAfterPassword`.
- Modify: `apps/supplier-mobile/src/screens/SignInScreen.tsx`: the `Step` union gains `{ kind: 'loginChoose'; challengeToken: string; to: string }`; a `case 'loginChoose'`.
- Test: `apps/supplier-mobile/src/lib/signInSteps.test.ts`, `apps/supplier-mobile/src/api/client.test.ts`.

**Interfaces:**
- Consumes: Task 1's API, and Task 2's `login.choose*` keys (already in supplier-mobile's dictionary).
- Produces: `stepAfterPassword(result: { challengeToken: string; to: string; channel: CodeChannel | null }): { kind: 'loginChoose'; challengeToken: string; to: string } | { kind: 'loginCode'; challengeToken: string; to: string; channel: CodeChannel }`.

- [ ] **Step 1: Write the failing tests:**
  - "a password that needs a choice opens the choose step": `stepAfterPassword({ challengeToken: 'c', to: 'x', channel: null })` equals `{ kind: 'loginChoose', challengeToken: 'c', to: 'x' }`.
  - "a code already sent opens the code step": with `channel: 'sms'` it is `{ kind: 'loginCode', challengeToken: 'c', to: 'x', channel: 'sms' }`.
  - In `client.test.ts`, "resendLoginCode can ask for Telegram": the body is `{ challengeToken: 'c-1', channel: 'telegram' }`.
- [ ] **Step 2: Run them to see them fail.** Run `pnpm --filter @stroybazaar/supplier-mobile test`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - The password step's `codeRequired` branch calls `go(stepAfterPassword(result))`.
  - `case 'loginChoose'` shows:
    - the `login.chooseTitle` hint;
    - a primary Button `t('login.chooseTelegram')`, which runs `resendLoginCode(step.challengeToken, 'telegram')` and then `go({ kind: 'loginCode', challengeToken, to: answer.to, channel: answer.channel })`;
    - an outline Button `t('login.chooseSms', { to: step.to })`, which does the same with `'sms'`;
    - the existing back-to-sign-in button.
  - Errors stay on the step, through `run`. `stepAfterError` already sends `CHALLENGE_INVALID` back to `start`.
- [ ] **Step 4: Run them to see them pass.** Run `pnpm --filter @stroybazaar/supplier-mobile test && pnpm --filter @stroybazaar/supplier-mobile typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** "Supplier app: choose Telegram or SMS before the sign-in code".

### Task 4: The buyer app's choose step

**Files:**
- Modify: `apps/mobile-app/src/api/client.ts`: `CodeRequired.channel: CodeChannel | null`; `resendLoginCode(challengeToken, channel?: 'sms' | 'telegram')`.
- Modify: `apps/mobile-app/src/components/SignIn.tsx`: the `Step` union gains `'loginChoose'`; the password step goes there when `channel === null`; add a `case 'loginChoose'`, as in Task 3.
- Modify: `apps/mobile-app/src/i18n/translations.ts`: `auth.chooseTitle`, `auth.chooseTelegram` and `auth.chooseSms` (with `{{to}}`) in en, ru and tj, after `codeTelegram`.

**Interfaces:**
- Consumes: Task 1's API.

- [ ] **Step 1: Implement.** mobile-app has no test runner. The logic is the same as Task 3's tested `stepAfterPassword`: inline the `channel === null` branch.
- [ ] **Step 2: Check it.** Run `pnpm --filter @stroybazaar/mobile-app typecheck`. Expected: exit 0.
- [ ] **Step 3: Commit** "Buyer app: choose Telegram or SMS before the sign-in code".

### Task 5: Whole-branch checks

- [ ] **Step 1: Run everything.** Run `pnpm -r --no-bail --workspace-concurrency=1 typecheck`, then `pnpm -r --no-bail --workspace-concurrency=1 test`. Run them in the foreground and in turn, because memory is tight. Expected: exit 0 for both.
- [ ] **Step 2: Check in the browser, on my own copy of the stack.**
  - **Setup:**
    - a detached worktree, the `test` schema, ports 5000–5006 and 5100–5101, console SMS;
    - a Telegram stand-in on port 5199 that answers `sendMessage` with `{ ok: true, result: { message_id: 1 } }`, logs the text, and can be told to refuse with 403 "bot was blocked by the user";
    - message-api started with a dummy `TELEGRAM_BOT_TOKEN` and `TELEGRAM_API_URL=http://localhost:5199`;
    - a `TelegramSignIn` row for the check buyer.
  - **On the buyer site:**
    - after the password the choice appears;
    - "To Telegram" delivers through the stand-in, and that code signs in;
    - "By SMS to …" delivers through the console log, and that code signs in;
    - with the stand-in refusing, "To Telegram" ends on the code step saying "we texted", and the SMS code works;
    - after removing the row, the password alone signs in (switches off).
  - **Afterwards:** stop only my own processes and remove the worktree.
- [ ] **Step 3: Record the result in the ledger.** Then hold the final review (superpowers:executing-plans).
