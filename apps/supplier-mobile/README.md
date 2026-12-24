# StroyBazaar Supplier (mobile)

Expo app for supplier staff: everything the supplier website (`apps/supplier-app`) does, on a phone.

- **Overview**: sales, orders to handle, quote requests waiting, products, rating.
- **Orders**: filter by status, move an order to its next status.
- **Quote requests**: open / quoted / awarded, send a quote with a catalog estimate.
- **Products**: add and edit in Tajik, Russian and English, wholesale tiers, hide/show,
  image from the library, your uploads, or the camera/gallery (shrunk to fit 5 MB).
- **Settings**: cities you serve, email sign-in, language, switch supplier, log out.

Sign-in is phone + password (no SMS), or email + password + emailed code once added in Settings, as on the website. An account without a password gets one SMS code to set one; **Forgot password?** sends a code by email or SMS. The password is changed in Settings, and the login renews itself while the app is used. Only phone numbers that are staff of a
supplier get in; staff of several suppliers choose one (and can switch later).

## Run

Start Postgres/MongoDB and the APIs (`auth-api` 4004, `supplier-api` 4002, `media-api` 4003), then:

```bash
pnpm dev --filter=@stroybazaar/supplier-mobile   # Metro on 8082; press w for web, or scan with Expo Go
```

On a phone with Expo Go, the app calls the APIs (and loads images) on the computer it was loaded
from, e.g. `192.168.1.65`; in the laptop's browser it uses `localhost`. No `.env` is needed; the
phone must be on the same Wi-Fi. In development codes are printed in the `auth-api` log as `[sms]` and `[email]`.

## Checks

```bash
pnpm --filter @stroybazaar/supplier-mobile test        # Vitest: forms, numbers, API client, session, i18n
pnpm --filter @stroybazaar/supplier-mobile typecheck
```

`scripts/drive.mjs` drives the web build in headless Edge for manual end-to-end checks
(JSON step plans: click, type, eval, screenshot).

Text comes from `src/i18n/dictionaries.ts`, a copy of the website's dictionaries plus a few
app-only keys; a test checks every language has the same keys and the website's text unchanged.
