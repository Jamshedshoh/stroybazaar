# Delivery, part 3: suppliers' own drivers, and a delivery price the buyer accepts

Status: approved by the owner on 2027-01-01, including drivers collecting cash for the supplier. Details marked *(my call)* were settled while writing this down.
Replaces the load board of [part 1](2026-12-30-delivery-part-1-design.md), "I'll choose a driver" of
[part 2](2026-12-31-delivery-choice-design.md), and the delivery half of [payments](2026-12-31-payments-design.md).

## Intent

Suppliers already know drivers and agree prices by phone. StroyBazaar should follow that: the supplier brings their own
drivers and a price, the buyer sees one final price before anything leaves, and the driver has the order on their phone.

## Decided by the owner

- The supplier always chooses the driver and always pays them, outside StroyBazaar.
- Delivery not covered: checkout shows the products total and a range of delivery prices. The supplier talks to a driver
  outside StroyBazaar and gives the total; the buyer accepts the total.
- At checkout the buyer chooses one of two: pick the order up, or let the supplier deliver it.
- Suppliers add their own drivers, verify them and answer for them. Those drivers pick up and deliver the orders.

## Goals

- The buyer knows the final price before the goods leave, and can say no.
- Supplier, driver and buyer see the same order move.
- Orders under way when this goes live are finished, not lost.

## Non-goals

- Finding, checking, rating or paying drivers; delivery between cities; live tracking; a driver phone app.
- Negotiating in the app: the supplier sends a price, the buyer accepts it or not.

## Anti-goals

- Goods sent out at a price the buyer never accepted.
- A buyer who believes StroyBazaar checked the driver.
- An order waiting for an answer with no way out.

## Approaches

Where the delivery price lives:

1. **A new way, "the supplier arranges, you pay the delivery", with the price on the order (picked).** The products total
   stays as it is, so sales figures and old orders keep their meaning; the final price is products + delivery.
2. **Add the delivery to the order's total.** Fewer fields, but sales figures would mix in transport, and nobody could
   see what the buyer had agreed to before.
3. **A new order with the delivery as a product line.** No new rules, but the buyer orders twice.

Who verifies drivers:

1. **The supplier, drivers sign in with their phone number (picked by the owner).** Starts at once, no work for admins.
   StroyBazaar vouches for nobody.
2. **StroyBazaar's admins, as today.** Safer for buyers, but suppliers wait for it.

## The ways an order arrives

The buyer sees two choices, **I'll pick it up** and **The supplier delivers**. Whether delivery costs them something depends on the
supplier's "covered" setting, so inside there are three ways:

| Way | Offered when | Buyer pays the supplier |
|---|---|---|
| **The supplier delivers** | delivery is covered | products |
| **The supplier arranges, you pay the delivery** (new) | delivery is not covered | products + delivery |
| **I'll pick it up** | the supplier has a pickup address in the city; no separate switch *(my call, following the owner's two choices)* | products |

"Not covered" no longer needs a pickup address or another way set up first: the supplier can always arrange it.
Without a pickup address in the city, only "The supplier delivers" is shown, and the supplier is asked on their dashboard to add one.

## Delivery not covered, step by step

1. **Checkout.** "Products 3,400 TJS. Delivery usually 60–700 TJS, not included. The supplier confirms the final price, and you
   accept it before anything is sent." The range is the lowest and highest vehicle price of the city, as admins set them. A city
   without prices shows the sentence without a range.
2. **The supplier accepts the order and enters the delivery price**, together or one after the other. StroyBazaar shows the
   final price as they type. The range is a guide: a price outside it is allowed, and the supplier is asked once if it's right
   *(my call)*. The products total can't change here. 0 is allowed.
3. **The buyer sees** "Products 3,400 + delivery 250 = 3,650 TJS" and accepts or declines. They accept the price they saw: if the
   supplier changed it meanwhile, they see the new one first.
4. **Accepted:** the price is fixed for both. The supplier can now name the driver and send the goods, not before.
5. **Declined:** the supplier sees it, with the buyer's words if any, and can send another price. The buyer can also pick it up,
   if that is offered, or cancel.

**Cancelling.** Orders can't be cancelled today. New, only for this way and only until a price is accepted *(my call)*:
the buyer can cancel, and the supplier can cancel with a reason, such as no driver found. A cancelled order is its own status,
isn't counted as a sale, and can't be reviewed.

"We'll deliver it at our cost" stays for orders a buyer would pick up, and is offered here too.

## Suppliers' drivers

- The list on the supplier's Delivery page stays: name, phone, vehicle, plate. Adding one says "You have checked this driver's
  licence and vehicle, and you answer for them", to be ticked.
- **The driver signs in** on the driver website with that phone number, proved once by an SMS code. No application, photos or waiting.
  A number nobody added sees "Ask your supplier to add this number".
- One number can be on several suppliers' lists. The driver sees each order's supplier.
- Changing a driver's number, or removing them, ends their access to that supplier's orders at once.
- **Giving an order:** the supplier picks a driver on an order that is ready to go. It works the same whether delivery is covered
  or not. They can change the driver until pickup; naming nobody stays possible.
- **The driver sees** only orders given to them: goods, pickup address and note, buyer's address, both phones. They tap **Picked up**,
  then **Delivered**. A day after delivery the addresses and phones are hidden, as today.
- **The supplier can tap the same steps**, for a driver without a smartphone *(my call)*. Whoever taps first moves it.
- **The buyer sees** name, phone, vehicle and plate as "The supplier's driver". Nothing says verified or checked by StroyBazaar.
- **Pickup address:** filled in from the supplier's saved one for the city; otherwise the supplier types it when naming the driver.

**Cash on delivery.** Until now drivers never collected money for the goods, because they were strangers to the supplier. These
drivers work for the supplier, so on a cash order the driver's page says "Collect 3,650 TJS for {supplier}" *(approved by the owner)*. On a bank transfer order it says to collect nothing.

## Notices

| Who | When | How |
|---|---|---|
| Buyer | price sent or changed; driver named; order cancelled by the supplier | push, and on the order |
| Supplier | price accepted or declined; order cancelled by the buyer | as they hear about orders today |
| Driver | an order is given to them, or taken away | SMS, as today |

An order waiting over a day for a price or an answer is marked as waiting for both sides *(my call)*. Nothing is cancelled by itself.

## What goes away

- The load board, drivers asking for loads, and "I'll choose a driver", on all websites and phone apps.
- Drivers' applications, admin checks of drivers and vehicles, and driver ratings. Reviews of the supplier stay.
- Online payment of deliveries and payouts to drivers. They were never on `main`: branch `payments-part-2` stays local, unmerged.
  Payments part 1, for ads and the assistant, isn't touched.

Admins keep the vehicle prices, now called a guide range, and see on each order its delivery price, driver and every step.

## When it goes live

- Loads a driver already has are finished the old way: that driver, the supplier and the buyer keep those pages until they end.
- Loads still waiting for a driver are taken off the board. Orders where the buyer was to choose become "the supplier arranges,
  you pay the delivery", and both sides see what is expected next.
- Suppliers who offered "I'll choose a driver", or don't cover delivery, get the new way. Their own drivers and addresses stay.
- Old tables and history are kept, nothing is deleted. Removing them is a later, separate step.
- An older phone app that still asks for "I'll choose a driver" gets a clear refusal, not a wrong order.

## Who may do what

- Only the order's buyer accepts or declines; only that supplier's staff set a price or name a driver; only the named driver taps the
  driver's steps. Admins can look, not accept for a buyer.
- The suppliers' assistant can say what an order waits for. It can't set a delivery price *(my call)*.

## Testing

- API tests for each step, each refusal, and who sees addresses and phones.
- Two at once: the price changes while the buyer accepts; the buyer cancels while the supplier sends a price; supplier and driver both tap.
- The change of running orders, tried on a copy with loads in every state.
- In a browser: covered, not covered (accepted, declined, cancelled) and pickup, from checkout to receipt, in three languages at phone width.

## Order of work

1. Data, rules and the change of running orders. 2. Supplier website: price, drivers, orders. 3. Buyer website: checkout, accepting.
4. Driver website. 5. Admin pages. 6. Both phone apps. 7. Assistant, help answers and docs.
