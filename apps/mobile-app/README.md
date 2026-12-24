# StroyBazaar — Construction Materials Marketplace (Tajikistan)

A React Native (Expo + TypeScript) buyer app for StroyBazaar, running on the real
public API (`apps/api`): catalog, suppliers, cart and orders, quote requests and
reviews, in the buyer's chosen city, with product images from `apps/media-api`.

## What is implemented

| Business-model feature | Where in the app |
|---|---|
| Retail flow (browse → cart → checkout) | Catalog → Product detail → Cart → Checkout (COD / bank transfer) |
| Wholesale RFQ flow (the key differentiator) | **RFQ** tab → post a materials list → suppliers reply with quotes → accept a quote |
| Low-touch commission model | Orders are only counted/confirmed when the buyer confirms receipt in-app |
| Supplier verification, ratings & reviews | Supplier list/detail with `verified` badge, rating and review screen |
| Multilingual (Tajik / Russian / English) | Language selector in **Profile**; categories, units and UI translated via i18next |
| Cities | City chip on **Home** and **Catalog** (and in **Profile**); the catalog, suppliers and quote requests show suppliers that deliver there, and the cart blocks items from suppliers that don't. Default Dushanbe |
| Product images | Image chosen by the supplier from the media library or their uploads, with its moderator-approved caption (read by screen readers and shown on the product page); category icon otherwise |
| Sign-in | Phone + password (no SMS), or email + password + emailed code, when ordering, requesting quotes, reviewing, or opening **Orders** / **RFQ**. New buyers sign up in the same card with one SMS code. Email sign-in and password changes are under **Profile**; the login renews itself while the app is used |
| Order tracking | **Orders** tab with status timeline and "Confirm receipt" action |
| Metrics hooks | Data layer exposes orders, RFQs, response times (ready for analytics) |

## Tech stack (from section 11 of the model)

- React Native with Expo + TypeScript
- React Navigation (bottom tabs + native stack)
- TanStack Query for server state (`src/api/client.ts`, the public API)
- Zustand for client state (cart, language, city, login) with AsyncStorage persistence
- i18next / react-i18next for Tajik, Russian, English
- Expo Vector Icons

## Project structure

```
src/
├── api/          public API client used by TanStack Query
├── components/   reusable UI (ProductCard, ProductImage, CityPicker, SignIn, etc.)
├── i18n/         translations and i18next setup
├── navigation/   navigators and param types
├── screens/      app screens
├── store/        Zustand stores
├── theme/        colors and shared styles
└── types/        domain models (the API's types from @stroybazaar/api-client)
```

## Run it

This app is a member of the StroyBazaar pnpm/Turbo workspace. From the repo root:

```bash
pnpm install
pnpm dev --filter=@stroybazaar/mobile-app                 # Expo/Metro
pnpm build --filter=@stroybazaar/mobile-app               # export to apps/mobile-app/dist
pnpm typecheck --filter=@stroybazaar/mobile-app
```

Running `pnpm dev`, `pnpm build` or `pnpm typecheck` without a filter includes this
app alongside the other apps. You can also run Expo directly from this folder with
`pnpm start` (or `pnpm android`, `pnpm ios`, `pnpm web`).

Then open with Expo Go (Android/iOS) or press `w` for web. Expo reads
`apps/mobile-app/.env`, so set `EXPO_PUBLIC_API_URL` there (or export it in your
shell) to point at a backend. Turbo hashes `EXPO_PUBLIC_*` variables.

## Workspace notes

- `index.js` is the app entry instead of `expo/AppEntry.js`: pnpm's symlinked
  `node_modules` breaks Metro's resolution of Expo's relative entry import.
- `metro.config.js` adds the workspace root to `watchFolders`/`nodeModulesPaths`
  so Metro can find packages in pnpm's virtual store.
- `tsconfig.typecheck.json` pins React 18 types for `tsc` only. The React 19 types
  used by the Next.js apps otherwise leak into this app's `.d.ts` resolution in a
  pnpm workspace. Metro keeps reading the plain `tsconfig.json`.

## Backend API

The app calls `EXPO_PUBLIC_API_URL` (default `http://localhost:4000/v1`). Start the
APIs first (`pnpm dev` from the repo root, or at least `apps/api`, `apps/auth-api` and `apps/media-api`).

- **Web and simulators** reach `localhost` as is.
- **A phone with Expo Go** uses the computer it loaded the app from (e.g. `192.168.1.65`),
  for the API and for images. No `.env` is needed; the phone must be on the same Wi-Fi.

Sign up with any phone number, or log in with phone + password; in development SMS and email codes (sign-up, first password, reset) are printed in the auth-api log (`[sms]`, `[email]`).
The live contract is http://localhost:4000/openapi.json; `docs/openapi.yaml` is the
original design document and is no longer kept in sync.

## Notes / next steps

- Supplier and moderator work happens in `apps/supplier-app` and `apps/admin-app`.
- The supplier dashboard and admin console already exist as `apps/admin-app` (model §11).
- Add local wallet/card payments (Alif) and contractor credit in later phases
  (model §5).
- Translate supplier-written listing text with machine translation later
  (model §7); today only categories, units and UI are translated.
