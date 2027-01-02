# StroyBazaar Driver in the shops

What the shops ask for, and what to answer. Android first.

## Before anything else

- [ ] The privacy policy is approved (best by a lawyer). It is a draft in `apps/app/src/lib/privacy.ts`; set `APPROVED` there to the date, and the draft notice goes.
- [ ] Real SMS works in production: drivers prove their number with a code.
- [ ] A Google Play developer account, if possible the company's: a new personal account must first run a closed test with 12 testers for 14 days.
- [ ] An Expo account, for building (`eas build`). Keep its Android signing key safe; `eas credentials` can download it.
- [ ] For iPhone: an Apple developer account. The app builds for iOS from the same code but hasn't been tried there.
- [ ] A real domain, rather than `187-77-6-137.sslip.io`: its address is built into every app that is installed.

## Building

In `apps/driver-mobile`, once: `npx eas init`. Then, with the real `BASE_DOMAIN`:

```sh
EXPO_PUBLIC_AUTH_API_URL=https://auth-api.<BASE_DOMAIN>/v1
EXPO_PUBLIC_DELIVERY_API_URL=https://delivery-api.<BASE_DOMAIN>/v1
EXPO_PUBLIC_TRACKER_API_URL=https://tracker-api.<BASE_DOMAIN>/v1
EXPO_PUBLIC_HELP_API_URL=https://help-api.<BASE_DOMAIN>/v1
EXPO_PUBLIC_WEBSITE_URL=https://app.<BASE_DOMAIN>
```

as the build profile's `env` in `eas.json` or as EAS environment variables, and `npx eas build --platform android`.
Google wants new apps and updates to target Android 16 (API 36); Expo 58 does.

## What to write in the forms

**Privacy policy address:** `https://app.<BASE_DOMAIN>/privacy`. **Account deletion address:** `https://app.<BASE_DOMAIN>/delete-account`.

**Data safety (Google) / App privacy (Apple)**

| Data | Collected | Shared | Why |
|---|---|---|---|
| Precise location | Yes, only after the driver agrees; optional | With the buyer and the supplier of the order | The app's own function |
| Phone number, name | Yes | With the driver's suppliers and the buyers of their orders | The app's own function, account |

Sent encrypted (https); people can ask for deletion; no advertising, no analytics, no tracking.

**Foreground service, type location (Google):** "A delivery driver starts sharing when they pick up an order that its buyer follows. The buyer sees the truck on a map until the order is delivered. The driver agrees first, a notification shows it (if the driver allows notifications; the app's own screen shows it anyway), and they can stop it in the app. It ends by itself at the delivery. If it stopped when the phone is locked, the buyer would lose the truck while the driver is driving." Google also wants a short video: pick up an order, the consent screen, the notification, the buyer's map, Stop sharing.

**Background location:** not asked for. The app uses "while using the app" only, so Google's background location form isn't needed.

**Background location (Apple, review notes):** the same text; `UIBackgroundModes` has `location`, with the blue indicator shown.

**A login for the reviewers:** a test driver with one order on the way, added by a test supplier.

## What to try on real phones before the release

- [ ] Xiaomi, Samsung and Tecno/Infinix phones close apps in the background to save the battery: an hour's drive with the screen locked on each.
- [ ] A drive out of town and back into coverage.
- [ ] How close the arrival time is for loaded trucks: `TRUCK` in `apps/tracker-api/src/road.ts` (1.3 now).
