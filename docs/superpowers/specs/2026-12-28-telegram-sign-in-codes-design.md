# Sign-in codes in Telegram — design

Date: 2026-12-28. Size: a project. Owner-approved choices are marked **(owner)**; the rest are my calls.

## Why

Today a sign-in either needs no code or needs an SMS code for everyone, depending on the admins' "sign-in code"
switch. The owner wants each person to be able to protect their own account with a second step that costs nothing
to send: connect Telegram once on their profile, and from then on every sign-in asks for a code that arrives in
Telegram.

**(owner)** The Telegram code is a second sign-in step (two-factor), after the password. It never proves the phone
number: that stays the job of SMS codes.

## What

- **(owner)** Sign-up stays as it is: phone number, password, and an SMS code while the "sign-up code" switch is on.
- **(owner)** Everyone can connect Telegram: buyers, supplier staff and admins.
  - Buyer website: the Account page (/account).
  - Buyer app: the Profile screen.
  - Supplier website: the Settings page.
  - Supplier app: the Settings screen.
  - Admin console: a "Your account" card at the top of the Settings page.
- **(owner)** Once a person has connected Telegram, every sign-in with phone and password asks for a code, and that
  code is sent to their Telegram by the StroyBazaar bot. This holds in every app and whether or not the admins'
  "sign-in code" switch is on.
- People who haven't connected Telegram sign in exactly as today. While the switch is on, their code still comes by
  SMS.
- **(owner)** The code step for a Telegram code has a "Send by SMS instead" button. Losing access to Telegram never
  locks anyone out.
- Connecting:
  1. The section explains what connecting does and has a "Connect Telegram" button.
  2. The button opens the bot through a one-time link (`https://t.me/<bot>?start=<token>`). The link is valid for
     10 minutes and works once.
  3. The person presses Start in Telegram. The bot connects that chat to the account that asked for the link and
     answers, in the language of the site or app they came from, that sign-in codes will come here.
  4. Meanwhile the section says "Open Telegram and press Start". It checks every 3 seconds whether the connection is
     made, and when it is, it shows the connected state without a reload. It stops checking after 10 minutes and
     offers the button again.
- Connected state: "Sign-in codes come to Telegram (<Telegram name or @username>), connected <date>", and a
  "Disconnect" button with a confirmation. Disconnecting stops the codes in Telegram at once. The bot tells the chat
  that sign-in codes for this account were turned off.
- Connecting a different Telegram account replaces the old connection. The old chat is told that codes now go
  elsewhere.
- One Telegram chat may be connected to several StroyBazaar accounts. Each account still has one chat.
- If Telegram refuses the code (the person blocked the bot, or Telegram can't be reached), auth-api sends the code by
  SMS instead. The code step then says it was texted. The connection stays as it is; the next sign-in tries Telegram
  again.
- If the bot isn't set up on the server (no bot username for auth-api), the Telegram section says that connecting
  Telegram isn't available yet, and nobody can start connecting. If message-api has no bot token, codes for
  connected people go by SMS, as above.

## How

**(owner) message-api sends the Telegram code.** auth-api asks message-api for it the way it asks for an SMS today.
message-api gets a fourth channel, `telegram`, beside sms, email and push:
- It sends through the Telegram Bot API's `sendMessage` with the bot token, to a chat id.
- The message log records Telegram codes like SMS codes: confidential, with the code masked, the purpose and the
  account. The cost is zero.
- Errors follow the existing `NOT_SENT` shape. A blocked bot (Telegram 403) is not retriable.
- The same bot token is also given to message-api. Only help-api receives updates (webhook in production, polling
  locally); message-api only sends, which Telegram allows alongside.

**The bot (help-api)** handles `/start <token>` before its help flow:
- It looks the token up, checks it is unused and unexpired, and saves the connection.
- It marks the token used and answers in the token's language.
- An expired or used token gets a plain message saying to press "Connect Telegram" again.
- A start with that payload doesn't reset or start the help conversation. A plain `/start` behaves as today.

**auth-api:**
- New routes for a signed-in person:
  - Create a link: returns the t.me URL and its expiry. Rate-limited.
  - Read the connection: whether the feature is available, whether the account is connected, the Telegram name and
    the date.
  - Disconnect.
- Phone + password sign-in asks for a code when any of these holds:
  - the "sign-in code" switch is on;
  - the account has Telegram connected;
  - the "sign-up code" switch is on and the phone was never verified (as today).
- The code goes to Telegram when the account has it connected, otherwise by SMS. The answer that asks for a code
  also says which way it went (`channel: "telegram" | "sms"`).
- One exception (my call): when the code is there to prove the phone (the "sign-up code" switch is on and the phone
  was never verified), it goes by SMS even for a connected account. Only an SMS code proves the phone; a Telegram
  code never marks it verified. The help bot and the admin's count of unverified accounts rely on that mark.
- The bot's notices for a disconnect or a move to another Telegram account are sent by auth-api through message-api's
  `telegram` channel, like the codes (my call).
- "Resend" sends again the same way. "Send by SMS instead" asks for an SMS explicitly. Either code (Telegram or SMS)
  works until it expires. The limits are the same as for SMS codes today: 3 per 10 minutes, counted per way, and
  5 tries per code.
- The bot's username comes from auth-api's settings, to build the link. Locally that is telegram_dev_bot's username;
  in production, telegram_bot's.

**Data:**
- A connection per account: the account, the Telegram chat id, the Telegram name to show, and when it was connected.
  It is deleted with the account.
- One-time link tokens: only the hash is stored, with the account, the language, the expiry and when it was used.
- `OtpChannel` and `MessageChannel` each gain `telegram`.

**Screens:**
- All five sign-in screens' code step:
  - says the code was sent to Telegram, or texted;
  - offers "Send by SMS instead" for a Telegram code.
  The three websites share one sign-in screen (packages/ui); the two apps each have their own.
- The five Telegram sections: as above.
- The admin "sign-in code" switch's description mentions that people who connected Telegram always get a code, in
  Telegram.

## What this protects against

The Telegram code protects an account against someone who knows or guesses the password, as an SMS code does.

The "Send by SMS instead" button, the automatic SMS when Telegram refuses, and password reset by SMS all accept the
phone instead of Telegram. So someone who takes over the person's SIM card can still get in, as today.

**(owner)** The owner kept the button knowing this.

## Must not happen (anti-goals)

- Someone attaching their Telegram to another person's account: a link is made only for the signed-in account, works
  once, and expires in 10 minutes.
- A connected person signing in without any code because Telegram failed: the SMS takes over, never "no code".
- Someone locked out because Telegram can't deliver.
- A code in clear text in any log: the bot, message-api's log and auth-api's log never hold it.
- The help conversation reset or started by a sign-in link.
- Anything changing for people who never connect Telegram.

## Not part of this

- Telegram for sign-up codes, or for password reset codes. Reset stays SMS: it is how a person who lost everything
  else proves the phone.
- Telegram's paid code service (Telegram Gateway).
- Authenticator apps, backup codes, "don't ask again on this device".
- Admins requiring Telegram for staff, or connecting and disconnecting it for someone else.
- Linking help requests to the account through this connection: the help bot's "share your number" link stays as it
  is.

## Approaches considered

- **Who sends the Telegram code:**
  - **(owner) message-api** (chosen): one delivery service, one message log, the same retries.
  - **help-api**: the token stays in one service, but sign-in would depend on the support service being up.
  - **auth-api calling Telegram itself**: a third holder of the token, and no record in the message log.
- **How Telegram gets the code at all:**
  - **(owner) The person connects the bot once from their profile** (chosen): free.
  - **Telegram's own code service (Gateway)**: about $0.01 per code, to any number with Telegram, no connecting.
    Paid and prepaid.
- **How the bot knows the account** (my call):
  - **A one-time link** (chosen): it works even when Telegram uses another number than the StroyBazaar account.
  - **Sharing the phone number with the bot**, as help does: Telegram's number must match the account.
- **Whether a Telegram code proves the phone** (my call): no. Otherwise someone who signed up with another person's
  number while the sign-up code was off could get it marked verified without that phone.

## Texts

New texts in English, Russian and Tajik on the three websites, the two apps and the bot:
- the Telegram section: explanation, "Connect Telegram", waiting, connected, "Disconnect", its confirmation,
  "not available yet";
- the code step's "sent to your Telegram" and "Send by SMS instead";
- the bot's connected, expired-link, disconnected and moved-elsewhere messages.

The Tajik texts get a native read before release.

## Before release

- **(owner) Real SMS first.** Production SMS still only goes to the server log. Every way around a Telegram failure
  (the button, the automatic SMS, password reset) ends in an SMS. So Telegram codes go live in production only once
  admins have chosen a real SMS provider on the Messages page. Until then, nothing is built to stop connecting; it
  is a release step: the bot's username is not given to auth-api, and the Telegram sections say "not available yet".
- The production bot token goes in deploy/.env (still missing). message-api must receive it too, in
  compose.prod.yaml, and auth-api must receive the bot's username.
- A migration adds the two new tables and the two enum values.

## Left to the builder

- Route paths and names, the token's length and alphabet (Telegram allows 64 characters of `A-Za-z0-9_-` in a start
  payload).
- How the code step tells a Telegram code from an SMS code when checking it.
- The exact layout of each Telegram section, following the page it sits on.
- How the websites check every 3 seconds while waiting (a small client piece calling a server action), and the apps
  (react-query's `refetchInterval`).
