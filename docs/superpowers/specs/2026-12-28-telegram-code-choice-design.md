# Choose where the sign-in code goes

## Intent

Accounts with Telegram connected get a sign-in code on every phone + password sign-in. Today auth-api sends it
straight to Telegram, and the code step offers "Send by SMS instead" afterwards. The owner wants the person to
choose before anything is sent: "Telegram" or "SMS", asked on every sign-in.

## Goals

- After a correct password, an account with Telegram connected sees a choice: send the code to Telegram, or by
  SMS. Nothing is sent until they pick.
- Asked on every sign-in; nothing is remembered.
- The same on all five sign-in screens: the buyer, supplier and admin websites (one shared flow) and both apps.

## Non-goals

- Remembering the last choice, or a preference on the profile.
- A choice for accounts without Telegram: they get an SMS straight away, as today.
- A choice when the code must prove the phone (an account whose phone was never verified while the sign-up code
  is on): only an SMS proves it, so it goes by SMS straight away, as today.
- Sign-up, first password and password reset: unchanged (SMS).

## Anti-goals

- A code sent before the person chose (a wasted SMS or a stray Telegram message).
- A person stuck with no way to get a code: every path still ends in an SMS when Telegram fails.

## Approaches

- **Ask on every sign-in (chosen by the owner).** Two buttons after the password, Telegram first. Simple, and it is
  what the owner described. Costs one tap per sign-in for connected accounts.
- **Remember the last pick.** Fewer taps, but a hidden preference surprises people ("why did my code go to
  Telegram?"). Not chosen.
- **Keep today's flow** (Telegram at once, "Send by SMS instead" on the code step). It doesn't let the person choose
  first. Not chosen.

## Design

**auth-api**
- `POST /auth/password/login`: for a connected account whose code doesn't prove the phone, a right password answers
  `CodeRequired` with `channel: null`, and sends nothing. Every other case is unchanged, and still answers
  `channel: "sms"` or `"telegram"` once the code is sent.
- `POST /auth/password/login/resend` takes `channel: "telegram"` as well as `"sms"`.
  - `"telegram"` sends in Telegram, falling back to SMS when Telegram refuses, exactly as the first code does
    today. The answer's `channel` says which way it went.
  - With no `channel`, it behaves as today: Telegram for a connected account. Old app builds' "Send the code
    again" keeps working.
- Throttling is unchanged: at most 3 codes per way per 10 minutes. The challenge still lasts 10 minutes from the
  password. `/auth/password/login/verify` already accepts a code from either way.

**Sign-in screens**
- A new step between the password and the code: "Where should we send your sign-in code?"
  - a primary button, "Telegram";
  - a second button, "SMS to {masked phone}".
- Picking one sends the code and opens the code step as today: "Send the code again", plus "Send by SMS instead"
  while the code went to Telegram.
- "Back to log in" returns to the password step.
- New texts in English, Russian and Tajik: the three website dictionaries, the supplier app's copy (parity test),
  and the buyer app's translations.

**Old app builds** don't know `channel: null`. They show the code step with no code sent until the person presses
"Send the code again", which sends to Telegram. This only matters once app builds are in people's hands; mention
it at rollout.

## Left to the builder

The exact wording, and the layout of the two buttons.
