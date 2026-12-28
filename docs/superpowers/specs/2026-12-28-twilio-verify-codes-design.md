# SMS codes through Twilio Verify: design

Date: 2026-12-28. Branch `twilio-verify-codes`, from `telegram-code-choice` (it builds on that branch's sign-in code changes).

## Why

The owner tests SMS with a Twilio **trial** account. Twilio refuses every SMS we send from it with error 572006 ("Invalid template name. Trial accounts can only use predefined SMS templates"), because our codes are our own text. Telnyx refuses with 20014 until its account checks are done. So locally only Telegram delivers codes, and "By SMS", "Send by SMS instead" and the Telegram fallback all end in "We couldn't send the code".

Asked to choose between upgrading the Twilio account and building Twilio Verify, the owner said "build Twilio Verify for sign-in codes". Twilio Verify is Twilio's own code product: Twilio makes the code, sends it in its own wording, and checks it. Trial accounts can use it.

The owner agreed to two proposals ("sure"):
- **All SMS codes** go through Verify: sign-up, sign-in, first password and password reset. Today sign-up and reset codes fail on the trial in exactly the same way.
- **Automatic:** codes go through Verify whenever message-api would send that SMS through Twilio and a Verify service is set up. There is no new admin switch.

**Success:** with Twilio as the SMS provider for a number and `TWILIO_VERIFY_SERVICE_SID` set, every SMS code arrives and works, on the trial account (to its verified numbers) and after upgrading.

## Goals

- The four SMS code sends (`signup_code`, `login_code`, `password_setup_code`, `password_reset_code`) go through Twilio Verify under the rule above. This covers every account kind: buyers, suppliers and their staff, admins.
- Everything else stays as it is today:
  - auth-api's limits: 3 codes per way per purpose per 10 minutes, 5 wrong tries per code, codes good for 5 minutes, and the per-IP limits;
  - Telegram codes;
  - country routing (the main provider, then "For other countries");
  - the message log;
  - CODE_NOT_SENT when a send fails;
  - every sign-in, sign-up and reset screen.
- The Verify calls use the `twilio` npm package, as the owner asked.

## Non-goals

- **Admin test sends through Twilio.** They send free text, which Verify can't, so they keep using Twilio's Messages API and keep failing on a trial.
- **Rewriting the existing Twilio SMS sender on the `twilio` package.** The package sends the same request, so it wouldn't change 572006. The current sender also holds the retry rules.
- **Verify-style sending for Telnyx or OsonSMS.** They send our own text and keep doing so.
- **Verify channels other than SMS** (WhatsApp, voice, email).
- **The Telnyx 20014 error.** That's account setup on the owner's side.

## Anti-goals

- auth-api talking to Twilio, or holding Twilio credentials. Providers stay behind message-api, as now.
- A code that works for longer, takes more wrong tries, or can be sent more often than today.
- A Twilio problem that fails silently. A failed send says CODE_NOT_SENT as today, and a failed check must say the code couldn't be checked, not that it was wrong.

## How codes work today (for the builder)

- **Making and storing a code.** auth-api makes every code itself (`apps/auth-api/src/otp.ts`). `issueCode` stores an `OtpCode` row with the code's hash and returns the digits.
- **Sending it.** `deliverCode` sends "StroyBazaar code: 123456" through the SMS sender (`apps/auth-api/src/message-api.ts`, `POST {MESSAGE_API_URL}/messages`). If the send fails, it withdraws the code.
- **Checking it.** `consumeCode` / `consumeAnyCode` compare hashes. A wrong guess counts against every live candidate. A sign-in step can have two live codes: a Telegram one and an SMS one.
- **Picking the provider.** message-api picks the provider per number (`apps/message-api/src/sms-choice.ts` `pickSms`). It logs one `Message` row per send, with digits masked, and retries a send only when the provider says it's safe (`send.ts`). It also polls delivery states for rows with a `providerMessageId` (`delivery-check.ts`).
- **Twilio settings.** Twilio is ready when `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_FROM` are set (`config.ts`). Its sender is hand-written on `fetch` (`providers/twilio.ts`).

## Approaches

1. **message-api starts and checks Twilio verifications.** auth-api keeps its rows and limits, and asks message-api to check a code that Twilio holds. **Picked:** providers, routing and the log stay in one place, and auth-api's rules don't change.
2. **auth-api calls Twilio Verify itself.** Rejected: Twilio credentials and country routing would live in two services, and these sends would be missing from the message log.
3. **Verify with a custom code** (`CustomCode`), so auth-api keeps making the codes. Rejected: Twilio Support has to switch it on, and it isn't offered on trials, which is the case this is for.
4. **Upgrade the Twilio account, with no code change.** The owner chose to build Verify instead.

## Twilio Verify facts that shape the design

From Twilio's docs, read 2026-12-28:
- [Verification](https://www.twilio.com/docs/verify/api/verification)
- [Verification Check](https://www.twilio.com/docs/verify/api/verification-check)
- [Rate limits and timeouts](https://www.twilio.com/docs/verify/api/rate-limits-and-timeouts)
- [Try out Verify](https://www.twilio.com/docs/usage/trials/try-out-verify)
- [Verify pricing](https://www.twilio.com/verify/pricing)

What they say:
- **Validity.** A code is valid for 10 minutes. Changing that needs Twilio Support.
- **Same code on repeat.** "If your user makes another request within that period, they will receive the same token", until the code is approved.
- **Checking.** A check takes `to` (or the verification's SID) and the code. A right code answers `status: "approved"`. Once a verification is approved, expired or out of check attempts, Twilio deletes it, and later checks answer 404.
- **Trial limits.** Only verified numbers get codes: up to 5, and the number the account signed up with is one of them. There are 40 free successful verifications, the message wording can't be changed, and the trial ends after 30 days.
- **Price.** $0.05 per successful verification, plus the SMS fee (about $0.0083 in the US). SMS attempts are always charged.
- **Node calls:**
  - `twilio(accountSid, authToken)`
  - `client.verify.v2.services(serviceSid).verifications.create({ to, channel: "sms" })`
  - `client.verify.v2.services(serviceSid).verificationChecks.create({ to, code })`

## Design

### message-api

- **Settings.** There's one new optional setting, `TWILIO_VERIFY_SERVICE_SID` (starts with `VA`). It uses the existing `TWILIO_ACCOUNT_SID` and `TWILIO_AUTH_TOKEN`. Twilio's readiness rule doesn't change; Verify is on when Twilio is ready **and** the service id is set.
  - *My call:* no API key/secret pair; the account SID and token are enough.
- **The Twilio provider gains Verify:**
  - start a verification for a phone, returning the verification SID;
  - check a code for a phone, returning approved or not.
  - Both are built with the `twilio` package, and only when the service id is set. Tests inject a fake client. The Messages-API sender stays as it is.
- **Sending.** The SMS body of `POST /v1/messages` gains an optional `oneTimeCode: true`, meaning "this SMS carries a one-time code". When it's set and the provider `pickSms` chose has Verify on, message-api starts a verification instead of sending the text. Without `oneTimeCode`, or with any other provider, it sends the text as today.
- **The log row for a Verify send:**
  - provider `twilio`, `confidential: true`;
  - text stored as the fixed "Twilio Verify code", because our own digits never went out;
  - `providerMessageId` = the verification SID (VE…);
  - parts 1, costed at Twilio's SMS part price like any Twilio SMS;
  - marked as a Verify send by a new column, `Message.providerCode Boolean @default(false)`.
- **The answer.** The answer's message entry gains `providerCode: true` (false otherwise).
- **Retries and failures:**
  - Retry once only when Twilio says it didn't take the request (429 / 20429), as for Twilio SMS today.
  - A timeout or lost connection answers `NOT_SENT` **without** `maybeSent`: asking again resends the same code, so withdrawing loses nothing. *My call.*
  - Twilio's error code and message go into the log row, like any failed send (e.g. an unverified number on a trial).
- **Checking.** A new `POST /v1/messages/{id}/code-check` with `{ code }` answers 200 `{ approved: boolean }`:
  - **Who can check.** Only a Verify-send SMS row whose `caller` is the calling service can be checked. Anything else answers 404 `MESSAGE_NOT_FOUND`, so one service can't probe another's codes.
  - **Which settings.** The check uses Verify with `to` = the row's recipient and the Twilio settings in force now, whatever the current provider choice is. Switching the SMS provider after a send doesn't break codes already sent.
  - **Results.** Twilio `approved` → `true`. These answer `false`:
    - Twilio `pending` (wrong code);
    - 404 (expired, already approved, out of attempts);
    - Twilio's own "max check attempts reached" error (60202), whatever HTTP status it comes with.

    Anything else (network, timeout, other 5xx, 401, the service id now missing) → 502 `CHECK_FAILED`.
  - Not retried, and not written to the log as a message. *My call.*
- **Delivery checks** skip `providerCode` rows: a VE SID isn't a Messages-API SID.

### auth-api

- **The code table.** `OtpCode` gains `messageId String?`: message-api's message id when the provider holds the code. `codeHash` becomes nullable, null for those rows. One migration covers this and `Message.providerCode`.
- **Sending.**
  - Code SMS send `oneTimeCode: true`.
  - When message-api answers `providerCode: true`, `deliverCode` updates the row: clears `codeHash` and sets `messageId`.
  - The row still counts toward the 3 per 10 minutes, still expires after auth-api's 5 minutes (shorter than Twilio's 10), and still locks after 5 wrong tries.
  - The console sender (no `MESSAGE_API_URL`) never holds codes.
- **Checking** (`consumeCode` / `consumeAnyCode`):
  1. Live rows with a hash are compared locally first, as today.
  2. If none matches and a live candidate is held, auth-api asks message-api's code-check about it. If more than one is held, it asks newest first and stops at the first approval.
  3. **Approved:** that row is used up atomically, as today.
  4. **Not approved:** a wrong try counts against every live candidate, as today, and the answer is 401 `OTP_INVALID`.
  5. **Check failed** (message-api unreachable, timeout, 502): the answer is 503 `CODE_NOT_CHECKED`, "We couldn't check the code. Try again in a minute." No try is counted against the held code. A try **is** still counted against any candidate compared locally in step 1, such as a sign-in's Telegram code, because that comparison really did fail. Otherwise every guess at the Telegram code would be free while Twilio or message-api is down. *My call (raised by the design check), so a code never gets more wrong tries than today.*
- **The text** stays "StroyBazaar code: 123456" for every other provider.

### Apps and websites

No screen changes are planned. They already handle 401 `OTP_INVALID`. A 503 `CODE_NOT_CHECKED` should show its message the way other unexpected errors show, and the builder confirms that for the three websites (`packages/api-client/src/sign-in.ts` and the sign-up/reset flows), the supplier app and the buyer app.

## What's different while Verify is on (accepted)

- **Twilio's wording, in English:** "Your StroyBazaar verification code is: 123456". The name comes from the Verify service's friendly name, which the owner sets.
- **Asking again within 10 minutes resends the same code.** The screen still says "New code sent." *My call:* keep the wording.
- **Twilio doesn't tie a code to its purpose.** Twilio keeps one pending verification per phone, so for 10 minutes a sign-up code and a reset code to the same number are the same digits, and the first check that uses them approves it. Approving deletes the verification. So the code finishes only one of the two steps, and the other step's code then answers `OTP_INVALID` until the person asks for a new one. auth-api still ties each row to its purpose, and only that phone's holder sees the code. *My call.*
- **Twilio counts wrong checks per phone**, across resends and purposes. When Twilio says it's out of attempts, auth-api answers `OTP_INVALID`, the same as when its own 5-try limit is reached.
- **A spent code can't be reused.** If auth-api fails after Twilio approves a code, the code is spent and the person asks for another.
- **Costs.** The log shows Twilio's SMS part price. Verify's $0.05 per successful verification isn't counted. *My call.*

## Setup (owner)

1. In the Twilio Console, go to Verify → Services → Create, with friendly name "StroyBazaar", and copy the Service SID (VA…).
2. Put `TWILIO_VERIFY_SERVICE_SID=VA…` in the root `.env`, and in `deploy/.env` if Twilio is used in production.
3. Restart message-api.
4. On a trial, only verified numbers get codes (Console → Phone Numbers → Verified Caller IDs).

## Docs to update

- `.env.example`
- `deploy/README.md` (the SMS providers / Twilio section)
- `docs/api-integration.md`: `oneTimeCode`, `providerCode`, the code-check endpoint, and `CODE_NOT_CHECKED`
- message-api's OpenAPI descriptions

## Tests (what must be shown)

**message-api:**
- With `oneTimeCode`, a Verify send happens only when the picked provider is Twilio with Verify on. Otherwise the text is sent.
- The log row's fields and the answer's `providerCode`.
- Twilio 429 is retried once. A timeout answers NOT_SENT without `maybeSent`.
- Code-check:
  - approved → true;
  - pending → false;
  - Twilio 404 → false;
  - 5xx or network → 502;
  - another service's message → 404;
  - a non-Verify message → 404.
- The check still works after the provider choice changes.
- Delivery checks skip Verify rows.

**auth-api:** for each of the four purposes, a held code:
- the right code works;
- a wrong code is 401 and counts a try;
- a failed check is 503 and counts nothing.

Also:
- A sign-in with a Telegram code and a held SMS code: either works, and a wrong guess counts on both.
- The same sign-in when the held code's check fails: 503, with a try counted on the Telegram code only.
- Twilio's 60202 answers `false`, not 502.
- The limits behave exactly as today.

**Live, by the owner:** a sign-in with "By SMS" on the trial, to their verified number.

## Left to the builder

- Names, file layout and the migration name.
- The `twilio` package version (current major) and how the fake client is injected.
- How the SMS sender's return value carries the message id.
- Fitting each step into the existing route and error conventions.
