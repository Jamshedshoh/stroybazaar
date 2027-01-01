# Payments through Alif: ads, premium features and delivery

Status: waiting for the owner's approval. Details marked *(my call)* were settled while writing this down.

## Intent

StroyBazaar earns nothing yet: ad bookings record a price and charge nothing, and the assistant is free. Drivers are
paid in cash. A new service, `payment-api`, takes payments through Alif for three things: ads, premium features
(the assistant first) and delivery. Delivery money belongs to the driver, so StroyBazaar passes it on to the
driver's wallet or Korti Milli card.

## Decided by the owner

- Alif takes the payments.
- What can be paid: ads, delivery, premium features such as the assistant.
- A driver registers the phone number their wallet belongs to, and a Korti Milli card.
- Delivery money goes through StroyBazaar: the payer pays StroyBazaar, StroyBazaar pays the driver.
- From delivery, still true: whoever chooses the driver pays; StroyBazaar sets the prices; drivers never collect
  money for the goods.

## Goals

- A payment counts only when Alif confirms it, and always for the price our server set.
- Every somoni can be traced: who paid, for what, what was refunded, who was paid out, by which admin.
- Nobody pays twice for one thing, and no driver is paid twice for one delivery.
- Everything works without online payment: each part has its own switch, all off at first.

## Non-goals

- Paying for the goods themselves. They are still paid to the supplier directly.
- Commission on orders (owner, 2026-12-27), instalments (Salom), automatic renewal, saved cards.
- Automatic transfers to drivers. No way to do this was found in Alif's API; see "Questions for Alif".

## Anti-goals

- A driver told "paid" when the money didn't arrive.
- An admin sending money to a wallet that a thief put into a driver's account.
- An ad, or an assistant, that stops while its supplier has paid for it.

## Approaches

How delivery money reaches the driver:

1. **Through StroyBazaar, sent on by an admin (picked by the owner).** The app can prove and refund every payment.
   StroyBazaar holds other people's money for a short time, and an admin does the transfers.
2. **Straight to the driver's wallet.** Nothing is held, but the app can't confirm or refund anything.
3. **Alif splits the payment.** Alif holds and pays out, but each driver would probably need bank or merchant details
   with Alif.

How it is built *(my call)*:

1. **One payment service that owns money, on the shared database (picked).** `payment-api` alone talks to Alif, holds its
   keys, and in one database transaction records a payment and switches on what it paid for.
2. **Alif code inside each API.** Fewer parts, but Alif's keys and the payment rules would live in three places.
3. **A separate database for payments.** Better isolation, but a payment and the thing it pays for could disagree. The
   owner chose one database for delivery for the same reason.

## Paying, the same for all three

1. The person taps **Pay**, sees what it is for and the amount, and picks a way to pay.
2. `payment-api` works out the price from the database (never from the app), saves the payment and asks Alif for a
   payment page. The person pays there. We never see card details.
3. Alif sends the person back to our "Checking your payment" page, which updates itself. Coming back proves nothing.
4. Alif also calls `payment-api`. It checks the signature, then asks Alif for the payment's status itself. Only `ok`, for
   the right order number, terminal and (where Alif returns it) amount, makes the payment **paid**.
5. If Alif's call never comes, `payment-api` asks by itself: each minute for the first 30 minutes, then every 15 minutes
   for 24 hours.

| Payment status | Meaning |
|---|---|
| waiting | the payment page was opened |
| paid | Alif confirmed it |
| failed | declined, or not paid within 24 hours. A later `ok` from Alif still counts |
| refund due | the money must go back |
| refunding | Alif accepted the refund; waiting for its answer |
| refunded | the money went back, through Alif or by hand |

- Each try is a new payment with its own Alif order number. If two tries for one thing are both paid, the second is
  refunded.
- Paying is always for one thing at one price. A price changed by an admin applies to payments started afterwards.
- Ways to pay shown at first: Korti Milli and the Alif wallet; Visa and Mastercard have their own switch, off at first,
  because Alif's API can't refund them *(my call)*.
- All amounts are in somoni.

### Refunds

According to the developer notes, Alif refunds only the full amount, and only for Korti Milli, the Alif wallet and Salom. So:

- A full refund goes through Alif automatically.
- Anything else, or a refund Alif refuses, goes on the admins' **Refunds to do** list. The admin sends the money and
  enters the transfer number.

## Ads

- With the **ads** switch on, booking a spot holds its places for 30 minutes *(my call)* and opens the payment. The booking
  shows as "Waiting for payment" and appears to buyers only when paid.
- Not paid in time: the places are freed. If the money arrives after that, the booking is restored if its places
  are still free; otherwise the money is refunded and the supplier is told.
- Cancelled before it starts, by the supplier or an admin: full refund.
- Cancelled by an admin after it started: the unused days are refunded by hand; the admin sees the amount.
- Bookings made before the switch stay as they are, free.
- Prices are the spot prices admins already set.

## Premium features

- A **pass** gives one supplier one premium feature for 30 days. The assistant is the first; the list of premium features is in
  code, and admins set each one's price and switch *(my call)*.
- Anyone on the supplier's staff can buy it, and it works for the whole staff.
- **Trial:** each supplier gets 30 free days, once, starting with their first message after the switch is turned on
  *(my call)*. Admins can change the number of days, and give any supplier a free pass.
- Buying before a pass ends adds 30 days to its end. No automatic renewal: the supplier gets a reminder 3 days before the
  end and on the last day, on the website and by push.
- Without a pass or a trial the assistant's old chats stay readable and a **Get the assistant** button takes the place of
  the message box.
- No refund for days already started, except when an admin decides so.

**Limits have to change with this.** Today all suppliers together may use 50 USD a month, so a free supplier could use up
what a paying one bought. With the switch on, that total covers trials only. A supplier with a pass gets their own limit per pass,
5 USD at first *(my call; admins can change it)*, besides today's limits per day and per person. The pass must cost more than
that limit plus Alif's fee; the settings page shows both next to the price.

## Delivery

### How the driver gets paid: their details

On the driver's site, **How I get paid** has one or both of:

- **Wallet:** phone number, which wallet or bank, and the owner's name.
- **Korti Milli:** card number and the owner's name. We never ask for the PIN, the expiry date or the code on the back.

The driver marks which one to use. Rules:

- **The wallet's number must be confirmed.** Sign-up doesn't prove a number while SMS codes are off, as in production today.
  So the number gets an SMS code; until SMS works, an admin calls it and ticks "Confirmed by phone".
- Changing details also asks for a code sent to the driver's sign-in number, once SMS works. Until then an admin confirms
  every change by calling.
- The driver sees the card's last 4 digits only. The number is stored encrypted, with a key kept outside the database. An
  admin opens it with a **Show** button on a payout, and each opening is recorded.
- For 3 days after a change, payouts carry a warning with the date and the old details' last digits.

### Paying

Prices are fixed per vehicle, so the payment belongs to the load, not to one driver.

1. A supplier or buyer posts a load as today. Drivers ask as today.
2. They tap **Choose** on a driver. If the delivery switch is on and this driver has confirmed details, they pick
   **Pay online** or **Cash**. Otherwise it is cash, as today.
3. Online: after the payment is confirmed, the driver is chosen automatically and told. The driver never sees "paid" before
   Alif confirmed it.
4. If that driver was taken or withdrew while the person was paying, the money stays with the load and the page says
   "Paid. Choose another driver." A paid load can only go to drivers with confirmed details.
5. The driver sees **"Paid online. StroyBazaar pays you"** in place of "The buyer pays you, on delivery".

| What happens | The money |
|---|---|
| The driver is dropped or cancels | stays with the load for the next driver |
| The load is taken off the board, or expires | full refund |
| The order is cancelled, or goes another way, before pickup | full refund |
| Delivered | owed to the driver |
| An admin ends the load after pickup as not delivered | the admin decides: refund the payer or pay the driver |
| The buyer confirms receipt, but the driver never tapped "Picked up" | the admin decides, after asking both |

### Paying out

- A payout is made in the same database step that marks a load delivered, once per load. The driver gets the full delivery
  price; StroyBazaar covers Alif's fee *(my call)*.
- It becomes ready when the buyer confirms receipt, or 24 hours after "Delivered" if nobody reported a problem *(my call:
  the driver taps "Delivered" alone, so the buyer needs a chance to object)*. The payer and the buyer have
  **There's a problem with this delivery** on the order until then; it puts the payout on hold for an admin.
- Admin site, **Payments → To pay**: driver, amount, where to send it, warnings, the delivery. Payouts to one driver can be sent
  as one transfer.
- The admin taps **I'm sending this**, which reserves it for that admin so two admins can't pay it twice, sends
  the money in StroyBazaar's wallet or bank app, and enters the transfer number. That number can't be used twice.
- The driver gets an SMS, and sees **Owed to me** and **Paid to me** with dates and transfer numbers.
- If a transfer bounces, the admin reopens the payout with a reason; the first try stays in its history.
- No confirmed details: the payout waits, and the driver is reminded.

## The admin site

A new **Payments** page:

- **All payments:** who, what for, amount, status, Alif's number, each step's time. Filters, and a CSV for the accountant.
- **To pay**, **Refunds to do** and **To decide**, each with a count.
- **Money that isn't ours:** paid deliveries not yet paid out or refunded. This much must always stay in StroyBazaar's account.
- **Settings:** one switch each for ads, premium and delivery; ways to pay; premium prices, trial days and limits.

A switch turned off stops new payments only. Payments, refunds and payouts already started go on.

## Under the hood

- `apps/payment-api`, port 4010, public like the other APIs because Alif must reach it. Same stack, same database, one
  add-only migration. Private admin routes, as in delivery-api.
- New tables: payments with a history of every step, refunds, payouts, drivers' payout details with their changes, premium
  passes, payment settings.
- **Alif sits behind one small module.** It has a stand-in for local work and tests, with its own fake payment page where you
  choose "paid" or "declined". The stand-in refuses to start in production, so nobody can pay with fake money.
- The rules that switch things on (book the ad, start the pass, choose the driver, owe the payout) live in `packages/server`,
  because several APIs trigger them. Choosing a driver moves there from delivery-api.
- Refunds and checks run on a timer. Each job is claimed in the database first, so a restart never does it twice.
- Alif's calls are answered with 200 once saved, and a repeated call changes nothing.
- New secrets in `deploy/.env`: Alif's terminal id and password, the card encryption key, payment-api's key for
  message-api. Losing the card key means drivers enter their cards again, so it is backed up apart from the database.
- If payment-api is down: cash deliveries, running ads and passes go on; paying says "Try again later".
- Logs never hold card numbers, passwords or signatures.

## The apps

- Supplier website: pay for ads, the pass, delivery, and a **My payments** list.
- Buyer website: pay for a driver.
- Driver website: How I get paid, Owed to me, Paid to me.
- Both phone apps: the same for delivery, and the pass in the supplier app. The payment page opens in the phone's browser. Older
  app versions go on with cash; for the assistant they show its general "not available" message. For that, the API
  keeps the reason `off`, which they know, and tells newer apps about the pass in a separate field.
- All texts in Tajik, Russian and English.

## Build order

1. **Core, ads and premium.** This money is StroyBazaar's own, so it only needs Alif's contract.
2. **Delivery:** drivers' details, paying, payouts.

Each is released with its switch off. With Alif's test terminal, every way to pay is tried and refunded there first; then one real
small payment and refund in production before a switch goes on.

## Testing

Automated tests for: signatures against fixed examples; a wrong signature, order number or amount; a repeated and a late call
from Alif; two payments for one thing; ad places taken while paying; a driver taken while someone else pays; every row of the
delivery table; two admins paying one payout; a changed wallet; the limits of trial and paying suppliers.
Then a browser run of each flow with the stand-in.

## Questions for Alif

The owner's `docs/payment/alif-pay.md` is an AI summary and Alif's documentation site refused our reader, so the details come from
that file and another developer's notes. They agree on signatures and disagree on names of ways to pay and on split payments. Building
starts on the stand-in; before going live we need from Alif:

1. A test terminal, the current documentation, the fees, and when money reaches our account.
2. **May StroyBazaar take delivery payments and pass them on to drivers?** Is there an API to send money to a wallet or card?
3. Which ways to pay does the terminal allow, and can someone with another company's wallet pay?
4. Refunds: which ways to pay, partial or not, until when, and is the fee returned?
5. How long does a payment page stay open, and does the status answer include the amount?
6. May we store drivers' Korti Milli numbers, or is the phone number enough for a transfer?

## For the owner to settle before the switches go on

- **With an accountant or lawyer:** holding money for drivers, tax on it, receipts for ads and passes, and terms of payment and refund.
- The price of the assistant's pass.
- A working SMS provider. Until then an admin confirms drivers' numbers by phone, and SMS notices don't reach most drivers.

## Left to the builder

Names of fields and routes, page layout within today's design, exact wording, and how the timer jobs are split.
