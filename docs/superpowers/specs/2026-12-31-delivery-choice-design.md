# Delivery, part 2: who brings the order

Status: waiting for the owner's approval. Details marked *(my call)* were settled while writing this down.
Builds on [part 1](2026-12-30-delivery-part-1-design.md), the load board for independent drivers.

## Intent

Today every order needs an address and only the supplier arranges the transport. Buyers also collect goods
themselves or have a driver in mind, and many suppliers have drivers of their own. The buyer says at checkout how
the goods get to them, and whoever arranges the transport chooses the driver.

## Decided by the owner

- The supplier can choose a driver when needed, and can send a driver of their own.
- The buyer can choose a driver when needed, or pick the order up.
- Whoever chooses the driver pays the driver: the buyer pays when the buyer chooses, the supplier when the supplier does.
- A supplier sets on their dashboard whether delivery is covered or not covered (owner, while it was being built).
- From part 1, still true: prices are fixed by StroyBazaar; drivers never collect money for the goods.

## Goals

- One clear question at checkout, with only the ways this supplier offers.
- The person at the door is known: buyer and supplier see the driver's name, phone, vehicle and plate, whoever chose.
- Orders and suppliers of today go on without anyone changing a setting.

## Non-goals

- Paying drivers through the platform, delivery between cities, one driver for several orders.
- Accounts, tracking or ratings for suppliers' own drivers; the driver phone app (part 3).

## Anti-goals

- A buyer who chose a price that later turns out not to fit the goods.
- An order nobody is bringing while each side thinks the other is.

## Approaches

1. **The order carries the way it was chosen, and the load board learns who arranges (picked).** One new field on the
   order; a load says whether supplier or buyer posted it. The rules for choosing, carrying and rating stay one set.
2. **A separate "buyer's load" beside the supplier's.** Nothing in part 1 changes, but every rule exists twice and can
   drift apart.
3. **Buyer's choice as a note to the supplier, who arranges everything.** Very small, but the buyer doesn't really
   choose, and can't pay the driver.

## The three ways

| Way | At checkout | Who arranges | Who pays the driver |
|---|---|---|---|
| **Supplier delivers** | address | supplier: own driver, StroyBazaar driver, or no driver named | supplier |
| **I'll choose a driver** | address | buyer, on the load board | buyer, in cash on delivery |
| **I'll pick it up** | no address | nobody | nobody |

- Orders of today, and orders from app versions without the question, are "Supplier delivers".
- **Covered or not covered** is a switch on the supplier's dashboard. Covered: "Supplier delivers" is offered, the supplier pays
  for it, and checkout says delivery costs the buyer nothing. Not covered: it isn't offered; the buyer picks the order up, or
  chooses a driver and pays them *(my reading of the owner's wish)*. Everyone starts covered, as today.
- The other two ways are switched on the supplier's Delivery page. They need a pickup address in the order's city, so they start
  off *(my call)*. "Not covered" needs one of them, with a pickup address in every city the supplier serves; a city added later
  without one can't be ordered to until it has one.
- "I'll choose a driver" also needs the admins' Delivery switch for this supplier and a vehicle price in the city.
  Pickup and own drivers don't need that switch *(my call)*.
- A cart with several suppliers asks once per supplier, as each gets its own order.
- Changing the switch affects new orders only.
- An order from a quote request goes on as today; this doesn't change quote requests.

## Supplier delivers

On an accepted order the supplier picks one:

- **Our driver.** From a saved list (name, phone, vehicle, plate), or added on the spot. No account and no vehicle test:
  the supplier answers for them. The buyer sees those details. The supplier moves the order by hand, as today, and
  can change the driver until the order is delivered. The driver's details are copied to the order, so editing or
  removing one later leaves past orders as they were.
- **StroyBazaar driver.** Part 1, unchanged.
- **Nobody named.** Moves the order by hand as today.

One at a time: naming an own driver while a load is open cancels the load; once a StroyBazaar driver is chosen, the
supplier drops them first.

## The buyer chooses a driver

1. Checkout shows the price per vehicle in the city ("Minivan 60 … Long truck 700 TJS"), apart from the goods total,
   and says it is paid to the driver in cash. The vehicle isn't chosen yet: the buyer rarely knows the weight.
2. The supplier accepts, then gives weight, pickup address (filled in from the profile) and ready time. Until then the
   buyer sees "Waiting for the supplier's details" and the supplier a reminder on the order.
3. The buyer picks a vehicle. Those too small for the weight can't be picked; the smallest that fits is picked already.
   The buyer gives an area name for the drop-off and posts it.
4. Drivers ask, as in part 1. Their page says **the buyer pays you, on delivery**. The buyer sees the same driver cards as
   suppliers do and chooses one.
5. The supplier sees who is coming (name, phone, vehicle, plate), so the goods go to the right person, but can't change the driver.
6. "Picked up" and "Delivered" move the order, as in part 1. The buyer can drop the driver or take the load off the board
   until pickup.

**Paying for the goods.** With "cash", the goods are paid to the supplier, never to the driver. The supplier ticks "The buyer
has paid, or we agreed how they will" when giving the details, as in part 1. Checkout tells the buyer this beforehand.

## Pickup

- The buyer sees the pickup address before ordering, and the supplier's phone and opening note on the order.
- The supplier accepts, then taps **Ready for pickup**, and **Handed over** once the goods are gone. The order goes from
  accepted straight to delivered; "ready" is a time on the order, not a new status, so older phone apps keep
  working *(my call)*.
- Paying in cash means paying at the pickup.

## Changing one's mind

| When | Buyer | Supplier |
|---|---|---|
| Not accepted yet | any way the supplier offers | nothing |
| Accepted, no driver chosen | "I'll choose" ↔ "I'll pick up" | can take it over: "We'll deliver it" |
| Driver chosen | drops the driver first | nothing on a buyer's driver |
| Goods have left | nothing | nothing |

- Changing the way cancels an open load. Moving to a way with an address asks for one.
- A buyer can't push the delivery back to the supplier: they call, and the supplier takes it over.
- When nobody asks within an hour, the buyer gets part 1's reminder: a bigger vehicle, pickup, or calling the supplier.

## Notices

The buyer hears by push on the phone app, and sees on the website: the supplier's details are in, a driver asked (the first one
only), the order is ready for pickup. Nothing here is sent by SMS to buyers *(my call: each SMS costs money)*. Drivers get
part 1's SMS.

## Who sees what

- Drivers on the board: areas only, and who pays. The chosen driver: both addresses and phones.
- The buyer sees drivers' cards only for their own load; the supplier's phone and pickup address are for buyers with an order,
  except the pickup address, which is public once pickup is offered.
- A supplier's own drivers are seen by that supplier's staff, admins, and the buyer whose order they bring.

## Where it goes

Buyer website and phone app (checkout, order page); supplier website and phone app (offered ways, own drivers, order page);
the driver website (who pays); admin order and load pages (way, own driver, who arranged). The suppliers' assistant follows
the same order steps: it can't send out a pickup order. All texts in Tajik, Russian and English.

## Testing

- API tests for each way, each row of "Changing one's mind", old apps without the question, and who may see addresses,
  phones and drivers.
- Two people at once: buyer chooses a driver while the supplier takes over; the supplier hands over while the buyer changes the way.
- In a browser: one order each way from checkout to receipt, and phone width in three languages.

## Order of work

1. Data and rules in the APIs. 2. Supplier website: offered ways, own drivers, orders. 3. Buyer website: checkout, orders,
choosing. 4. Driver and admin pages. 5. Both phone apps. 6. Docs and Help answers.

Production keeps working in between: a way shows up only after a supplier turns it on.
