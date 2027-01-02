# The driver phone app and the live map (tracking, part 2)

Status: approved by the owner on 2027-01-02. Part 2 of [tracking a delivery](2027-01-02-tracker-design.md), which stays in force: this
document adds the app and settles what that one left open. Details marked *(my call)* were settled while writing this down.

## Intent

A buyer waiting for a truck wants to see it coming. The position can only come from the driver's phone while it is locked or shows
another app, so the driver needs an app. They should then need nothing else for their work.

## Decided by the owner

- The map works only while the driver's phone app is installed and running.
- A full app for the driver (approach A), Android first.
- A buyer sees the truck only while their own order is the next one being delivered.
- Order of work: 1. the driver app, 2. the map on the buyers' website, 3. upgrading the buyer and supplier apps, and the map in the buyer app.

## Non-goals

- Orders from the old load board, signing up as an independent driver, ratings. They stay on the drivers' website.
- Directions inside the app: "Open in maps" hands the place to the driver's own maps app.
- Notifications to drivers in the app. They keep getting SMS as today *(my call: a later step)*.
- The iPhone release. The code is written for both, and only Android is tested and released *(iPhone needs Apple's account)*.

## Anti-goals

- A driver who is followed without knowing it, or after the last delivery.
- An app that blocks the work when the network, the position or `tracker-api` is missing.

## Approaches

| | What | Trade-off |
|---|---|---|
| **A. Full app (picked by the owner)** | orders, calls, pickup, time, next, delivered, position | most work; one place for the driver |
| B. The website inside an app | the drivers' website in a frame, plus position | less work; weak on bad connections, and Apple often rejects it |
| C. Position only | one button | smallest; the driver needs two tools |

Permission for the position: **"while using the app" with a visible notification**, started by the driver *(my call)*, and not "always". Expo's
location module supports this on Android and iPhone without the background permission. Google asks for a declaration of the
foreground service, and the driver is never asked for "always allow".

## The app

`apps/driver-mobile`, "StroyBazaar Driver", `tj.stroybazaar.driver`, on the newest Expo (58), because the stores no longer take apps
built like the two existing ones (Expo 51). It shares `packages/shared` and `packages/api-client` with the rest. Tajik, Russian, English.

**Signing in**: phone, password and code, as on the drivers' website, and proving the number when it isn't proved. The login is kept in the phone's
secure storage. It lasts 30 days; in the last 3 days the app asks for a new sign-in when it is opened, but not while an order is on the way *(my call)*.

**Screens**

| Screen | Shows and does |
|---|---|
| Orders | to do and done, as on the website; the next one marked; a line on top while the position is shared, with "Stop" |
| Order | cash to collect, pickup, drop-off, goods; call; open in maps; when will you be there; "I have the goods"; "Deliver this one next"; "The buyer has the goods" |
| Profile | language, password, sharing and its permission, privacy policy, delete my account, sign out |

Orders last seen stay readable without a connection, marked with their age. Steps need a connection: without one the app says so and
nothing is lost *(my call: a step sent hours later would tell the buyer a wrong time)*.

**Sharing the position**

1. Before the first time, a screen says what is shared, with whom, and when it ends. Then Android asks its own question.
2. It starts when the driver has an order on the way that is tracked and next, by itself after "I have the goods" once they agreed.
3. It goes on with the phone locked, with a notification: "Your position is shared with the buyer of the order you deliver next".
4. One position every 15 seconds while moving, every minute while standing. Without a connection only the newest is kept and sent later.
5. It stops when no tracked order is on the way, on "Stop", on signing out, or when the server says there is nothing to share. Turning it off lasts
   until the driver turns it on again *(my call)*.
6. Refusing changes nothing else: steps and times work as on the website.

Some phones (Xiaomi, Huawei and others) stop apps to save battery. The app then starts again when it is opened, and the buyer sees
"last seen 14:20" meanwhile. The profile links to the phone's battery setting.

## The server (`tracker-api`)

- New table `Position`, at most one row per order: latitude, longitude, accuracy, time. A new position replaces the last. No trail, nothing in logs.
- `POST /driver/position` and `DELETE /driver/position` as designed. The server decides which order is next, and answers whether to go on sharing.
  A position is written under the order's lock, so one sent together with "Delivered" can't bring it back.
- It is deleted when the order is delivered, received or cancelled, gets another driver, stops being next, or when tracking or sharing is turned off.
  The half-minute check also deletes any left behind and any older than 30 minutes.
- The buyer's pin: `PUT`, `DELETE /buyer/orders/{id}/place`. Two columns on `Tracking`. Hidden from the driver a day after delivery.
- Road time from OSRM, as designed: ×1.3, at most once a minute per order, 1 second at most, else the driver's time.
- The supplier sees what the buyer sees, without a map: steps, time, "position updated 1 minute ago", and a link to open it in maps.

## The map (buyers' website)

On the order, while it is next and a position exists: the truck, the pin, "Position updated 1 minute ago". Grey after 5 minutes, gone after 30.
MapLibre with OpenFreeMap; the map's address is a setting. The page asks for news every 15 seconds while it is in front. If the map can't
load, the text stays. "Mark the place on the map" opens at the order's city, with "I'm here now".

## What the stores ask for

StroyBazaar has neither of these today, and **every** app needs them, not only this one:

- **A privacy policy** at a public address. I write a draft in three languages from what the system really keeps; the owner, and best a lawyer, must approve it.
- **Deleting an account.** "Delete my account" sends a request to StroyBazaar's help desk, and a page on the website explains the same *(my call)*.
  Staff do it by hand at first: orders must be kept for the supplier, so a name and phone are removed rather than the orders.
  Android's rules allow a request; whether Apple does must be checked before the iPhone release.

The owner needs: a Google Play developer account (company if possible: a new personal one must first test with 12 people for 14 days), an Expo account for
builds, screenshots and a short video of the sharing for Google's declaration. I prepare the texts and the video script.

## Upgrading the two existing apps (step 3)

From Expo 51 to 58, one app at a time, each with its own checks. Google takes new apps and updates only for Android 16, and Apple only from its newest tools, so neither
can be released before this. Then the map goes into the buyer app. This step gets its own short plan when steps 1 and 2 are done.

## Going live

- One deploy for steps 1 and 2: the migration only adds. New container `osrm`, reachable only from inside, about 130 MB of memory; the server's free memory is checked first.
- Drivers need real SMS codes in production to prove their number. Until then the app is of no use there.
- Nothing is published or deployed before the owner asks.

## Tests

- All rules of the first design for positions: only the next order's buyer, every way of ending, old and inaccurate ones, two at the same moment.
- The app's rules for starting, stopping, sending and keeping the newest position, without a phone.
- On the Android emulator with a simulated drive: agree → pick up → lock the screen → the buyer's map moves → delivered → sharing ends and the row is gone.
- The same with the connection cut, the permission refused, and `tracker-api` stopped.
- By the owner: one real drive on a real phone, best a Xiaomi or Samsung.
