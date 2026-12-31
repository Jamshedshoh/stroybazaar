# Delivery, part 1: load board for independent drivers

Status: approved by the owner on 2026-12-30. Details marked *(my call)* were settled while
writing this down.

## Intent

Suppliers deliver with their own trucks today, and an order carries only an address. A supplier without a free
truck has to find a driver by phone. Delivery lets the supplier put an accepted order on a load board;
independent drivers with their own vehicles ask for it, the supplier chooses one, and supplier and buyer both
see where the order is.

## Decided by the owner

- Drivers are independent, sign up to the service and use their own vehicles.
- Fixed prices, set by StroyBazaar. (The first idea, "first driver to accept gets the job", was replaced by the
  next two points.)
- A load board: drivers ask for loads.
- The supplier decides who goes, by the driver's rating, delivery history and how soon they can arrive.
- Part 1 is the supplier's side and the connection to orders.
- Drivers never collect money for goods.
- On production, delivery runs as its own Docker application, `stroyporter`, separate from StroyBazaar's.

## Goals

- A supplier gets a driver for an accepted order without a phone call, from the website or the phone app.
- The supplier can compare drivers at a glance.
- The driver's "Picked up" and "Delivered" move the order, so nobody updates it twice.
- Suppliers who deliver themselves notice no change.

## Non-goals (part 1)

- Buyers adding delivery at checkout (part 2) and the driver phone app with push notifications (part 3).
- Drivers naming their own price, maps, live location, prices by distance.
- Delivery between cities: pickup and drop-off are in the same city *(my call: one price per city and size
  doesn't fit a Khujand to Dushanbe trip)*.
- Payments through the platform, insurance, driver payouts, several orders on one load.

## Anti-goals

- A buyer's address or phone, or a driver's licence photo, visible to people who don't need it.
- A driver sent to a load their vehicle can't carry, or chosen for two loads at once.
- An order that says "delivered" on one screen and "looking for a driver" on another.

## Approaches

1. **A separate `delivery-api` the apps call directly (picked).** Holds drivers, loads, requests, ratings and
   prices, on the shared database and sign-in. The driver phone app can use it later unchanged.
2. **`delivery-api` behind `supplier-api`.** One connection for the supplier apps, but every feature built twice.
3. **Everything inside `supplier-api`.** Less to set up; drivers aren't suppliers, and it would be split later.

## What part 1 contains

| Piece | What |
|---|---|
| `apps/delivery-api` | Port 4009, host `delivery-api.<BASE_DOMAIN>`; built like the other APIs |
| `apps/delivery-app` | Driver website for a phone's browser, port 3003, host `delivery.<BASE_DOMAIN>`; tj, ru, en |
| `supplier-app`, `supplier-mobile` | "Send a StroyBazaar driver" on an accepted order; choosing; status; rating |
| `app`, `mobile-app` | Delivery status and driver on the buyer's order; rating |
| `admin-app` | Delivery pages: drivers to approve, vehicle sizes and prices, loads |
| `auth-api` | Sign-in and sign-up for the driver website (a new `driver` app beside buyer, supplier, admin) |
| `supplier-api`, `api` | Order steps respect a load; see "Orders" |

## Drivers

- Anyone can sign up with phone and password, as buyers do. An existing account can apply too: being a driver is
  added to an account, as supplier staff is.
- The application: name, vehicle size, load capacity in kg, plate number, cities, a photo of the driving licence
  and one of the vehicle.
- Status: pending, approved, rejected (with a reason; can apply again), suspended. Only approved drivers see the
  board. Changing the vehicle, plate or licence puts the driver back to pending; loads already taken continue.
- **Licence photos are private.** media-api serves its images publicly, so these don't go there: delivery-api
  keeps them and gives them only to admins and the driver.

## Vehicle sizes and prices

Admins manage sizes (name in three languages, most weight in kg, order in the list, on or off) and a price in TJS
for each size in each city. No price for a city means that size isn't offered there. The price is copied to the
load when it is posted, so later changes don't affect it.

## A load's life

```
open ──► assigned ──► picked_up ──► delivered
 │  ▲        │
 │  └────────┘ driver cancels, or supplier picks again (before pickup)
 └──► cancelled (supplier)  /  expired
```

1. **Posting.** The order must be `confirmed` with no active load, in a city with prices. The supplier gives the
   size, pickup address, area names for pickup and drop-off, weight, when it is ready and an optional note.
   Suppliers have no stored street address, so the last pickup address is filled in for next time *(my call)*.
2. **On the board.** Approved drivers see loads in their cities: goods, weight, areas, ready time, size, price
   and how many drivers asked. Never the exact address, the buyer's name or a phone. Loads heavier than the
   driver's capacity, or for a bigger size, are shown but can't be asked for.
3. **Asking.** The driver gives the time they can be at the pickup. They can change or withdraw it until chosen.
4. **Choosing.** The supplier sees each driver's card: name, vehicle, rating and number of ratings (or "New
   driver"), deliveries done, cancellations after being chosen, late pickups, past deliveries for this supplier,
   and arrival time. Sorted by soonest; can be sorted by rating or deliveries.
5. **Chosen.** The driver gets an SMS and sees the full address and both phones; the supplier and buyer see the
   driver's name, phone, vehicle and plate. Their requests for other loads arriving within 2 hours either way
   are withdrawn *(my call)*, and a driver can't be chosen for two loads that close. Others are told on their
   "My loads" page.
6. **Pickup and delivery.** The driver taps "Picked up", then "Delivered". Pickup more than 30 minutes after the
   promised time counts as late *(my call)*.
7. **When it goes wrong.** Driver cancels before pickup: counted, the load reopens, earlier requests still stand.
   Supplier drops the driver before pickup: the load reopens, not counted against the driver. After pickup only
   an admin can change the load. If nobody has been chosen an hour after posting, the supplier sees a reminder
   to choose, take a bigger size or deliver themselves. An open load expires 24 hours after its ready time.

Two people acting at once (two staff choosing, a driver withdrawing while being chosen) must end in one clear
result; the loser gets a "this changed, reload" answer, as orders do today.

## Orders

- "Picked up" moves the order to `out_for_delivery`; "Delivered" moves it to `delivered`, in the same
  transaction as the load.
- While a load is assigned or picked up, the supplier can't move the order by hand. This holds in `supplier-api`,
  in `api` (which has the same step for staff) and for the suppliers' assistant, which moves orders through
  `supplier-api`.
- Moving the order by hand while the load is still open cancels the load: the supplier delivered it themselves.
- Buyers can confirm receipt from `confirmed` on. Doing so closes the load: delivered if a driver had picked it
  up, cancelled if not.
- The order total doesn't change. The delivery price is the supplier's cost and the buyer doesn't see it.

## Money

- The supplier pays the driver in cash at pickup *(my call)*. The platform takes no cut, as with sales.
- **Cash on delivery orders:** drivers never collect the buyer's money for the goods (owner,
  2026-12-30). When the order is cash on delivery, the supplier must tick "The buyer has paid, or we agreed
  how they will" before posting, and the driver's page says "Don't collect money for the goods".

## Ratings

After delivery the supplier and the buyer can each rate the driver once, 1 to 5 stars with an optional comment,
within 30 days *(my call)*. The rating is the average of all. Comments are seen by the driver and admins only.

## Notices

- SMS through message-api, with delivery-api's own key: to a driver when chosen or when their load is cancelled;
  to a driver when approved or rejected. SMS costs money, so nothing else uses it.
- Production needs a real SMS provider in message-api. Until then messages are only logged; the supplier sees the
  chosen driver's phone and can call.
- The load board and the supplier's order refresh themselves while open.

## Switching it on

A `delivery` supplier switch joins the existing ones in admin settings (off, chosen suppliers, all verified).
Off by default: nothing changes for anyone until an admin turns it on. Turning it off stops new loads; running
ones finish.

## Production: the `stroyporter` application

- `deploy/stroyporter/` holds its own `compose.prod.yaml` (project name `stroyporter`), Dockerfile and `.env.example`,
  with two services: `delivery-api` and `delivery-app`. Its image, `stroyporter:latest`, builds only those two.
- It starts, stops and updates without touching the `stroybazaar` containers.
- It joins StroyBazaar's private Docker network to reach its Postgres, auth-api and message-api.
- Delivery has a database of its own, `stroyporter`, in its own Postgres container (see below), with its own migrations.
- If `stroyporter` is stopped, StroyBazaar keeps working: order pages show that delivery can't be reached.

## Two databases (owner's change, 2026-12-30)

The first design kept one shared database. The owner asked for a separate one, first called `stroybor`, then `stroyporter`.

- **`stroyporter`** holds vehicle sizes, prices, drivers, their photos, loads, requests, history and ratings. A load keeps a
  copy of what the order was when it was posted: the goods, the delivery address and whether it is cash on delivery.
- **StroyBazaar** keeps accounts, suppliers and orders, plus one row per order with a load (`OrderDelivery`): which load,
  and its status. supplier-api and api decide from that row alone, so orders work while `stroyporter` is down.
- **delivery-api** connects to both. A step locks the order in StroyBazaar, then the load in `stroyporter`, changes both,
  saves the load, then the order. Everything refused is refused before either is saved.
- **If it dies between the two saves,** the load is marked `orderBehind` and the order follows on the next request, or
  with the upkeep every 5 minutes.
- **The other way,** when the supplier moves an order themselves or the buyer confirms receipt, StroyBazaar saves the
  order and marks the row `loadBehind`; delivery-api ends the load before it answers its next request.

## Admin pages

Drivers (filter by status, licence and vehicle photos, approve, reject, suspend, history), sizes and prices, and
loads (filter by status and city, see every step and who did it, cancel or correct a stuck load).

## Testing

- API tests for every step and refusal above, including two people acting at once and who may see addresses,
  phones and licence photos.
- Tests in `supplier-api` and `api` for order steps with an open, assigned and picked-up load.
- One full run in a browser: driver applies, admin approves, supplier posts, two drivers ask, supplier chooses,
  driver picks up and delivers, buyer confirms, both rate.

## Order of work

1. Data, delivery-api and the order rules.
2. Admin pages. 3. Driver website. 4. Supplier website, then phone app. 5. Buyer order pages.
6. Deployment files and docs.

## Left to the builder

Table and route names, page layout within the existing look, refresh interval, photo limits (follow media-api's).
