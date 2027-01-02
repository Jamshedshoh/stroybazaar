# Tracking a delivery: `tracker-api`, arrival times and a live map

Status: approved by the owner on 2027-01-02. Details marked *(my call)* were settled while writing this down.
Builds on [suppliers' own drivers](2027-01-01-supplier-drivers-design.md).

## Intent

Once goods leave, the buyer today sees "on the way" and a phone number. They have to call to learn when to be on site. With
tracking on, they see how the delivery is going and when it should arrive.

## Decided by the owner

- A separate service, `tracker-api`.
- The supplier turns tracking on. The buyer then sees how the order is being delivered, with estimated times.
- Both: steps with the driver's own time, and a live map.
- A buyer sees the truck only while their own order is the next one being delivered.
- The map works only while the driver's phone app is installed and running. The drivers' website shares no position.
- Two parts, following from that:

| | Part 1 | Part 2 |
|---|---|---|
| Where the driver works | drivers' website | driver phone app (the website stays) |
| The buyer sees | steps, the driver's time, whose turn it is | also the truck on a map and a time worked out from the road |
| Needs | `tracker-api` | the app in both stores, the map page, the route service |

What follows describes both. Everything about positions, the map, the marked place and road times is **part 2**, and may change in its own
design; part 1 stores and shows none of it.

## Goals

- The buyer knows roughly when to be there, and hears about it when that changes.
- It is useful without any position: steps and the driver's time always work.
- A driver's position is seen only by the people waiting for that delivery, and only while it is under way.

## Non-goals

- Watching drivers between deliveries, route history, speed or mileage reports.
- Turn-by-turn directions; drivers keep using their own maps app.
- Working out the best order of several stops.
- Traffic. Google's coverage table marks live traffic as not available for Tajikistan, so paying would not buy it either.
- Orders the buyer picks up, and orders from the old load board.

## Anti-goals

- A precise-looking time that is wrong. Times are shown as "about", and an old position is never shown as a current one.
- A delivery that gets stuck because tracking is down or a driver refuses to share.

## Approaches

Where the position comes from: the drivers' website, or a phone app (**picked by the owner**: a website gives no position once the phone
locks or another app is in front).

Maps and routes:

| | Map | Routes | Cost | Notes |
|---|---|---|---|---|
| **1. OpenStreetMap, our own route service (picked, my call)** | OpenFreeMap, drawn with MapLibre | OSRM in our own container | free | Addresses and positions used for routes stay on our server |
| 2. Google | Google | Google Routes | about 10,000 free calls a month for each service, then $5 per 1,000 basic route calls | Needs a billing account; covers Tajik roads, not traffic |
| 3. 2GIS | 2GIS | 2GIS | by subscription; I found no price or coverage for Tajikistan | Would have to ask their sales team |

Tested for option 1 on 2027-01-02:

- Street-level map data exists for the centres of Dushanbe, Khujand, Bokhtar and Kulob. The other five cities were not tested.
- Routes look sensible: Dushanbe centre to the south 10.4 km, 14 min; Khujand across the river 6.3 km, 9 min; Dushanbe–Bokhtar 96 km, 76 min.
- With the Tajikistan map (49 MB), OSRM uses about 130 MB of memory while running and answers in about 12 ms. Preparing the map took 24 seconds
  and a peak of about 870 MB.

OpenFreeMap allows commercial use without limits, but promises no uptime. The map's address is therefore a setting, so another
provider can replace it, and every screen works without the map. Its credit line must stay visible on the map.

## How it works

**1. The supplier turns it on.** "Let the buyer track this delivery" is a switch on the order's delivery card, next to choosing the driver. In
the delivery settings, "Track every delivery" does it for all orders; it starts off. A choice made on an order wins over the
setting *(my call)*. It can be changed until the goods are delivered.

**2. The buyer marks the place (optional, part 2).** On a tracked order: "Mark the place on the map, so we can estimate the time". The map
opens at the order's city; they move the pin or press "I'm here now". Shown until delivery. The written address stays what counts;
the driver sees both, and can open the pin in their maps app.

**3. The driver sets off.** On the order page, before "Picked up", they choose when they expect to arrive: 30 min, 1 h, 2 h, 3 h, or a time.
It is asked only when tracking is on, and can be skipped *(my call: a pickup must never wait for it)*. When the order has a pin
and the pickup location is known from the driver's phone, the page suggests a time.

**4. The driver shares their position (part 2).** In the phone app, after pickup, also while the phone is locked or a maps app is in front.
The driver can stop it at any time.

**One delivery at a time.** When a driver has several orders, one of them is *next*, and the position goes only to
its buyer. Drivers still see all their orders, as today. Buyers further back see the steps, the driver's time and "The driver has another delivery first", with no map, so
nobody sees the truck at someone else's address. When an order is delivered, the following one becomes next and its buyer is told.
The driver decides which is next *(my call: they know the road)*: the order picked up first, until they press "Deliver this one next" on
another one.

**5. The buyer follows.** On the order, on the website and in the phone app:

```
On the way                         Arrives about 15:40
✓ Confirmed   ✓ Picked up 14:55   ● On the way   ○ Delivered
┌──────────────────────────────────────────┐
│                map: truck, pin           │
└──────────────────────────────────────────┘
Position updated 1 minute ago
Rustam · Hyundai Porter · 1234 AB 01 · call
```

The page checks for news every 15 seconds while it is in front.

**6. It ends.** With "Delivered", with the buyer's confirmation, or when the order is cancelled. The position is deleted then.

Without an own driver (the supplier moves the order by hand), the supplier can enter the time; there is no map.

## The arrival time

Two sources: the **driver's time**, and the **road time** = now + OSRM's time from the last position to the pin × 1.3 *(my call: loaded
trucks are slower than OSRM's cars; to be adjusted after the first real deliveries)*.

| What we have | What the buyer sees |
|---|---|
| A road time | the road time: the driver is heading there now |
| Only the driver's time | the driver's time |
| Only the driver's time, and it has passed | "Running late: was expected about 15:40", with the driver's phone |
| Neither | the steps, no time |

- A road time needs the order to be next, a pin, and a position no older than 5 minutes. It is calculated at most once a minute per order.
- Times are rounded up to 5 minutes and shown with "about". On another day, the date is shown too.
- After 5 minutes without a position, the truck turns grey with "last seen 14:20". After 30 minutes it is hidden.
- The driver or the supplier can change the time at any moment until delivery.

**Notices** (push only, no SMS *(my call: SMS cost money)*): "Your order is on the way, arrives about 15:40" at pickup, "You are
next" when other deliveries came first, and one when the driver or supplier moves the time by 30 minutes or more. Changes of the road time alone send nothing.

## Who sees what

| | Steps and time | Position | Can change |
|---|---|---|---|
| The order's buyer | yes | while their order is next | the pin |
| That supplier's staff | yes | while their order is next | tracking on or off, the time |
| The order's driver | yes | their own | the time, sharing, which order is next |
| Admins | no screen in part 1 | no | – |

- Only the latest position is stored, overwriting the one before. There is no trail.
- Positions are accepted only from the order's driver, with a proved phone number, for their next order, when it is tracked.
- Positions are never written to logs.
- Drawing the map makes the viewer's phone load map pieces from OpenFreeMap, which can see roughly which area is viewed. It gets no names,
  orders or the truck's position.
- The pin goes with the order's address: hidden from the driver a day after delivery.

## The parts

**`apps/tracker-api`**, port 4011, built like `delivery-api` and `payment-api`, same database, normal sign-in tokens:

| Who | Call | Does |
|---|---|---|
| Buyer | `GET /buyer/orders/{id}/tracking` | steps, time, position, pin |
| Buyer | `PUT`, `DELETE /buyer/orders/{id}/place` | the pin |
| Supplier | `GET /supplier/orders/{id}/tracking` | the same view |
| Supplier | `PUT /supplier/orders/{id}/tracking` | on or off for this order |
| Supplier | `PUT /supplier/orders/{id}/arrival` | the time |
| Supplier | `GET`, `PUT /supplier/tracking-settings` | every delivery |
| Driver | `GET /driver/tracking` | their orders on the way: which is next, which are tracked, and the pins |
| Driver | `PUT /driver/orders/{id}/arrival` | the time |
| Driver | `POST /driver/orders/{id}/road-time` | a suggested time, before setting off |
| Driver | `PUT /driver/next` | which order they deliver next |
| Driver | `POST /driver/position` | one position, for their next order |
| Driver | `DELETE /driver/position` | stop sharing: the position is deleted at once |

The position call takes latitude, longitude, accuracy and how many seconds old it is. The website sends one every 15 seconds while moving and every minute
while standing. Ones older than the stored one, ones more than 5 minutes old and ones less accurate than 500 m are ignored.

**Database**: a table `Tracking`, one row per order (on or off, when it was made next, the driver's time and who gave it, the pin, the last position), and a
setting on the supplier. Steps come from the order's existing times and are not copied.

**Ending in one place**: the shared order functions that deliver, confirm or cancel an order also delete the position, in the same
transaction. It is gone even when `tracker-api` is down. Giving an order to another driver deletes the driver's time.

**Route service**: an `osrm` container, reachable only from inside. If it is down or slow (1 second), there is no road time and everything else
works. The map file is prepared when deploying and renewed by a script when wanted.

**Screens**: the supplier's website and phone app (switch, setting, time, map on the website), the drivers' website (time, sharing, pin), the buyers'
website and phone app. In the buyers' phone app the map is a small web page inside the app; positions are handed to it by the app.
The supplier's phone app shows the steps, the time and the position's age, with a link to open it in a maps app *(my call)*. All texts in
Tajik, Russian and English.

**When `tracker-api` is down**, orders can be placed, given to drivers, picked up and delivered as today. The tracking part of the page
is simply missing.

## Tests

- Rules: which time is shown in each row of the table, rounding, old positions, late deliveries.
- Several orders: only the next one's buyer gets the position; it moves when the driver chooses another or delivers.
- Access: another buyer, another supplier's staff, a driver no longer on the order, an order that isn't tracked or not on the way.
- Ending: delivered, confirmed, cancelled, sharing stopped; the position is really gone from the database.
- A position sent at the same moment as "Delivered" doesn't bring the position back.
- The route service missing, slow or answering nonsense.
- In a browser with a simulated position: supplier on → driver sets off and shares → buyer sees the truck and the time → delivered.
- By the owner: one real drive with a phone, before telling suppliers.

## Going live

- The server needs about 130 MB of free memory for the route service; to be checked before deploying. The map can be prepared elsewhere if
  the 870 MB peak is too much for it.
- A new address, `tracker-api.<domain>`, and the new container in the same compose file.
- New releases of the buyers' and suppliers' phone apps. Installed ones keep working without tracking.
- Drivers need real SMS codes in production to sign in, as before.

## Left for part 2

The driver phone app, with its own design. It needs developer accounts with Google and Apple, whose reviews ask why an app needs the position
in the background. Also positions and their deletion when a delivery ends, the map page, the marked place, and road times from OSRM.
