# Supplier mobile app — design

Date: 2026-12-19 · Branch: `supplier-mobile`

## Intent

Supplier staff should be able to do everything on their phone that they can do on the
supplier website (`apps/supplier-app`), with the same accounts and the same data. The
website stays exactly as it is; the phone app is a second way in, not a replacement.

## Goals

- A new Expo app, `apps/supplier-mobile`, with the same features as the supplier website:
  1. **Sign in** with phone number and SMS code (the public api's `/auth/otp/request` and
     `/auth/otp/verify`, as the website and buyer app do).
  2. **Choose supplier**: staff of several suppliers pick which one to act as (website
     `/choose`); a "switch supplier" action is available later from Settings. Staff of one
     supplier skip this. An account linked to no supplier sees the website's "no access"
     message and can sign out.
  3. **Overview** (website `/`): the pending/suspended banner, sales (last 30 days and all
     time), orders to handle, completed orders, requests to quote, quotes won, listed
     products (hidden / out of stock), rating; lists of orders to handle and new quote
     requests, each opening its detail. Data: `GET /dashboard`, `/orders`, `/rfqs`.
  4. **Products** (website `/products`, `/products/new`, `/products/{id}`): list with the
     website's active/hidden filter; add and edit with the same fields (name, category,
     unit, price, stock, attributes, active) and the same image choice: library image, one
     of your uploads, or a new upload. Data: `GET/POST/PATCH /products`, `GET /categories`;
     images from media-api `GET /library`, `GET/POST /uploads`.
  5. **Quote requests** (website `/rfqs`, `/rfqs/{id}`): list with the website's filter;
     detail shows the buyer's items, city, delivery place and date; send a quote (total,
     delivery days, note) while it's open; shows won / lost / waiting afterwards.
     Data: `GET /rfqs`, `GET /rfqs/{id}`, `POST /rfqs/{id}/quotes`.
  6. **Orders** (website `/orders`): list with the website's status filter, lines,
     city, payment method; the button that moves an order to its next status
     (`nextStatus`). Data: `GET /orders`, `GET /orders/{id}`, `PATCH /orders/{id}`.
  7. **Settings** (website `/settings`): the cities you serve (`PUT /me/cities`), language
     (en / ru / tj), switch supplier, sign out.
- Works on Android and iOS through Expo Go, and on web (`expo start --web`) for checking.
- Labels and messages in English, Russian and Tajik, worded as on the website.

## Non-goals

- No changes to `apps/supplier-app`, and no changes to API behaviour. The one server
  change is configuration (see CORS below). If a gap appears, it is raised, not worked
  around on the server.
- No push notifications, offline mode, barcode scanning or app-store publishing (later
  work, if wanted).
- No buyer features; the buyer app (`apps/mobile-app`) is untouched.

## Anti-goals

- Behaviour that differs from the website for the same action (e.g. different rules for
  when a quote can be sent or an order advanced). The API decides; the app shows what the
  API says (`nextStatus`, the RFQ's status and your quote, error messages).
- Breaking the buyer app or the website while building this.

## Constraints

- Expo SDK 51 / React Native 0.74.5, same versions as `apps/mobile-app`, in the pnpm
  workspace. Metro ignores package `exports` (see `packages/shared` `main`).
- React Native's `URLSearchParams` is incomplete: build query strings by hand (as the
  buyer app's `src/api/client.ts` does). Prefer a small `fetch` client over running
  `openapi-fetch` at runtime; use `@stroybazaar/api-client` for **types only**
  (`SupplierApi`, `MediaApi`, `Api`).
- Every supplier-api and media-api request sends `Authorization: Bearer <token>` and
  `X-Supplier-Id: <active supplier>`; on 401 the session is cleared and sign-in shown.
- Base URLs from env: `EXPO_PUBLIC_API_URL` (default `http://localhost:4000/v1`),
  `EXPO_PUBLIC_SUPPLIER_API_URL` (default `http://localhost:4002`),
  `EXPO_PUBLIC_MEDIA_API_URL` (default `http://localhost:4003`). On a phone these use the
  computer's LAN address, and `MEDIA_PUBLIC_URL` on the server must match.
- Uploads: media-api's 5 MB limit and PNG/JPEG/WebP only; the app shrinks a photo before
  sending if needed and shows the API's error otherwise.
- Metro port 8082 so it can run next to the buyer app on 8081.

## Approaches

- **A. Separate Expo app `apps/supplier-mobile` (chosen).** Suppliers get their own app;
  copies the buyer app's theme, basic UI pieces and sign-in form. Cost: those pieces exist
  twice.
- B. Supplier mode inside the buyer app. One install, but buyers carry a second app and
  every supplier change ships to buyers. Rejected.
- C. A, plus first extracting the shared pieces into a package. No duplication, but it
  reorganises the buyer app before any supplier screen exists. Possible later.

The user chose to keep the supplier website as is and build a new, separate supplier
mobile app similar to it (A).

## Decided "how" (builder's calls, stated to the user)

- Stack mirrors the buyer app: React Navigation (bottom tabs: Overview, Products, Quotes,
  Orders, Settings; stacks for details and forms), TanStack Query, Zustand persisted to
  AsyncStorage (token, phone, active supplier, language), Ionicons, the same orange theme.
- Text: reuse the website's dictionary keys and wording (copied into the app, translated
  via `createTranslator` from `@stroybazaar/shared`), so both say the same thing.
- Image upload from the phone's camera or gallery via `expo-image-picker` (SDK 51
  version), sent as multipart to media-api `POST /uploads`.
- CORS (my call): phones are not affected, but checking on web from `localhost:8082` is
  blocked, because supplier-api allows only `SUPPLIER_APP_ORIGIN` (one origin, default
  `http://localhost:3002`) and media-api's `MEDIA_CORS_ORIGINS` default lists 3000–3002.
  `SUPPLIER_APP_ORIGIN` becomes a comma-separated list like `MEDIA_CORS_ORIGINS`, and both
  defaults add `http://localhost:8082`. A single origin keeps working as before.
- List filters match the website: products `?active=true|false`, quote requests
  `?filter=open|quoted|won|lost`, orders `?status=<order status>`.

## Left to the builder

- Exact layout of each screen, within the buyer app's look.
- Pull-to-refresh, loading and empty states, error display (as in the buyer app's
  `ErrorState`).
- Tests: typecheck plus a web bundle and a scripted run through sign-in → product edit →
  quote → order advance against the dev APIs.

## Done means

- Every feature above works against the running dev APIs, checked on web via headless
  browser screenshots; typecheck clean; buyer app and website unchanged and still
  typecheck; README for the new app (run instructions, env vars, LAN note); root docs list
  the new app and its port.
