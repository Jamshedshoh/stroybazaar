# Supplier Mobile App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A new Expo app, `apps/supplier-mobile`, that does everything the supplier website does, against the same supplier-api and media-api.

**Architecture:** A copy of the buyer app's shell (Expo 51, React Navigation tabs + stacks, TanStack Query, persisted Zustand, theme and UI pieces), with its own small `fetch` client for the public api (login), supplier-api and media-api. Pure logic (query strings, request headers, form → request conversion, translations) lives in plain modules covered by Vitest; screens are checked by bundling and by screenshots of the web build driven against the dev APIs.

**Tech Stack:** Expo SDK 51, React Native 0.74.5, TypeScript, React Navigation 6, TanStack Query 5, Zustand 4, `expo-image-picker` + `expo-image-manipulator` (SDK 51 versions via `npx expo install`), Vitest, types from `@stroybazaar/api-client`, `createTranslator` from `@stroybazaar/shared`.

**Spec:** `docs/superpowers/specs/2026-12-19-supplier-mobile-app-design.md`

## Global Constraints

- `apps/supplier-app` and `apps/mobile-app` are not changed. API behaviour is not changed; the only server edit is the CORS origin list (Task 1).
- Same versions as `apps/mobile-app` for every shared dependency (expo ~51.0.0, react 18.2.0, react-native 0.74.5, navigation 6, react-query ^5.51.0, zustand, i18n via `createTranslator`, not i18next).
- `@stroybazaar/api-client` is imported **as types only** (`import type`); runtime calls use the app's own `fetch` client. Query strings are built by hand, never with `URLSearchParams`.
- Every supplier-api and media-api request sends `Authorization: Bearer <token>` and `X-Supplier-Id: <active supplier id>`; every request sends `Accept-Language: <locale>`. A 401 clears the session.
- Env: `EXPO_PUBLIC_API_URL` (default `http://localhost:4000/v1`), `EXPO_PUBLIC_SUPPLIER_API_URL` (default `http://localhost:4002`), `EXPO_PUBLIC_MEDIA_API_URL` (default `http://localhost:4003`).
- Metro port 8082 (`expo start --port 8082`).
- Wording: the website's dictionary (`apps/supplier-app/src/lib/dictionaries.ts`) is copied, keys and text unchanged; app-only keys are added in all three languages.
- Uploads: JPEG/PNG/WebP, at most 5 MB, multipart field `file`, optional `caption`.

## Review Focus

1. **Staff of several suppliers** who switch supplier: every cached query must be dropped, or the screens show the previous supplier's orders. Test: Task 2 `session.test.ts` "switching supplier clears the query cache".
2. **Numbers typed with a comma** (`78,5`, common in ru/tj): price, stock, tier and quote fields must accept them or say why not, never send `NaN`. Test: Task 5 `productForm.test.ts` and Task 4 `quoteForm.test.ts` "comma decimal".
3. **A big camera photo** (often 4–12 MB): must be shrunk under 5 MB before upload, not rejected. Test: Task 5 `imageFit.test.ts`.
4. **Expired or revoked token** mid-session: 401 must return to sign-in, not loop on errors. Test: Task 2 `client.test.ts` "401 clears session".
5. **Supplier pending verification** trying to quote: the API's 403/409 message is shown on the quote form, not swallowed. Test: Task 2 `client.test.ts` "error message from API body".

---

### Task 1: App shell, translations, CORS

**Files:**
- Create: `apps/supplier-mobile/{package.json,app.json,index.js,App.tsx,babel.config.js,metro.config.js,tsconfig.json,tsconfig.typecheck.json,vitest.config.ts,.env.example,README.md}`, `src/env.d.ts`, `src/theme/index.ts` (copy of buyer theme), `src/components/ui.tsx` (copy of buyer `ui.tsx`: Button, Card, Chip, EmptyState, ErrorState, LoadingState, Badge), `src/i18n/dictionaries.ts`, `src/i18n/index.ts`, `assets/icon.png` (copy)
- Modify: `apps/supplier-api/src/app.ts:54` (origin list), `apps/media-api/src/app.ts:48` (default list), `docs/development.md` (new app, port 8082, env vars), `README.md` (apps table), `.env.example`
- Test: `apps/supplier-mobile/src/i18n/dictionaries.test.ts`, `apps/supplier-api/test/cors.test.ts`

**Interfaces:**
- Produces: `dictionaries: Record<Locale, SupplierDictionary>`; `useT(): Translator<SupplierDictionary>` (from `createTranslator`, re-created when locale changes); `colors, spacing, radius, shadow` theme; UI components with the buyer app's props.

- [ ] **Step 1: Write the failing tests**
  - `dictionaries.test.ts`: `it('has the same keys in en, ru and tj')` — `Object.keys(ru).sort()` equals `Object.keys(en).sort()`, same for `tj`; `it('keeps every website key')` — every key of the website's `en` (import the website file by relative path in the test only) is in the app's `en` with the same English text; `it('has no empty strings')`.
  - `cors.test.ts`: with `SUPPLIER_APP_ORIGIN="http://localhost:3002,http://localhost:8082"`, an `OPTIONS /products` with `Origin: http://localhost:8082` gets `access-control-allow-origin: http://localhost:8082`; with the variable unset, origin `http://localhost:8082` is allowed (new default) and `http://evil.test` is not.
- [ ] **Step 2: Run, expect FAIL** — `pnpm --filter @stroybazaar/supplier-mobile test` (module missing) and `pnpm --filter @stroybazaar/supplier-api test cors` (8082 not allowed).
- [ ] **Step 3: Implement**
  - Package `@stroybazaar/supplier-mobile`, scripts like the buyer app plus `"dev": "expo start --port 8082"`, `"test": "vitest run"`; deps = buyer app's minus i18next/react-i18next, plus `expo-image-picker`, `expo-image-manipulator` (via `npx expo install`); devDeps add `vitest` (same version as supplier-api), `@stroybazaar/api-client`.
  - `app.json` name "StroyBazaar Supplier", slug `stroybazaar-supplier`, image-picker plugin with camera/photos permission text.
  - Metro/babel/tsconfig copied from the buyer app (same singleton resolver, `@` alias, api-client `paths`).
  - supplier-api: `cors({ origin: (process.env.SUPPLIER_APP_ORIGIN ?? "http://localhost:3002,http://localhost:8082").split(",") })`; media-api default list gains `http://localhost:8082`.
  - Dictionary: website keys copied verbatim; app-only keys (tab labels if missing, `photo.camera`, `photo.gallery`, `photo.permission`, `common.retry`, `common.pullToRefresh`) in en/ru/tj.
- [ ] **Step 4: Run, expect PASS** — both test commands; `pnpm --filter @stroybazaar/supplier-mobile typecheck`; `pnpm --filter @stroybazaar/supplier-api test` (all pass).
- [ ] **Step 5: Commit** — "Supplier mobile app: shell, translations; supplier-api allows the app's web origin"

### Task 2: API client, session, sign-in, choose supplier

**Files:**
- Create: `src/api/query.ts`, `src/api/client.ts`, `src/store/session.ts`, `src/navigation/{index.tsx,types.ts}`, `src/screens/{SignInScreen,ChooseSupplierScreen,NoAccessScreen}.tsx`, `src/hooks/useMe.ts`
- Test: `src/api/query.test.ts`, `src/api/client.test.ts`, `src/store/session.test.ts`

**Interfaces:**
- Produces:
  - `query(params: Record<string, string | number | boolean | undefined>): string` → `''` or `?a=1&b=x%20y`.
  - `class ApiError extends Error { status: number; code?: string }`.
  - `api.requestOtp(phone)`, `api.verifyOtp(phone, code): Promise<{ token: string; user: {...} }>` (public api).
  - `supplier.get<T>(path)`, `supplier.post<T>(path, body)`, `supplier.patch<T>(path, body)`, `supplier.put<T>(path, body)`; `media.get<T>(path)`, `media.upload(file: { uri: string; name: string; type: string }, caption?: string): Promise<MediaApi["Media"]>`.
  - `useSession` (Zustand, persisted): `{ token, phone, supplierId, locale, signIn(token, phone), chooseSupplier(id), signOut(), setLocale(l) }`. `chooseSupplier` and `signOut` call `queryClient.clear()`.
  - `queryClient` exported from `src/api/queryClient.ts`.
  - Routing: no token → SignIn; token, `GET /me` has `suppliers.length === 0` → NoAccess; no `supplierId` and several suppliers → ChooseSupplier; one supplier → chosen automatically; else the tabs.
- [ ] **Step 1: Failing tests**
  - `query.test.ts`: drops undefined/empty; encodes `&`, space, Cyrillic; `query({})` is `''`.
  - `client.test.ts` (mock `global.fetch`): sends Bearer, `X-Supplier-Id`, `Accept-Language`; "401 clears session" — `useSession.getState().token` becomes null and an `ApiError` with status 401 is thrown; "error message from API body" — a 409 `{ error: { message: "Your supplier account is not verified yet." , code: "NOT_VERIFIED" } }` throws `ApiError` with that message and code (match the server's actual error shape in `packages/server/src/errors.ts`); network failure → message containing the base URL.
  - `session.test.ts`: "switching supplier clears the query cache" — seed `queryClient.setQueryData(['orders'], [1])`, `chooseSupplier('s2')`, `getQueryData(['orders'])` is undefined.
- [ ] **Step 2: Run, expect FAIL** (modules missing).
- [ ] **Step 3: Implement** per Interfaces; sign-in screen copies the buyer `SignInForm` flow (phone, then 6-digit code; dev hint "code is in the api log"), using website text keys `login.*`.
- [ ] **Step 4: Run tests, typecheck, expect PASS.**
- [ ] **Step 5: Commit** — "Supplier mobile app: sign in, choose supplier, API client"

### Task 3: Overview and orders

**Files:**
- Create: `src/screens/OverviewScreen.tsx`, `src/screens/OrdersScreen.tsx`, `src/screens/OrderDetailScreen.tsx`, `src/components/{StatCard,OrderRow,StatusBadge,FilterChips}.tsx`, `src/utils/format.ts` (money `TJS`, dates, city label via `@stroybazaar/shared`)
- Test: `src/utils/format.test.ts`

**Interfaces:**
- Consumes: `supplier.get`, `supplier.patch`, `useT`, `queryClient`.
- Produces: query keys `['me']`, `['dashboard']`, `['orders', status?]`, `['order', id]`, `['rfqs', filter?]`; `FilterChips<T>({ value: T | undefined, options: { value: T; label: string }[], onChange })`; `StatusBadge({ status })` for order and RFQ statuses.
- [ ] **Step 1: Failing test** — `format.test.ts`: `money(1234.5, 'ru')` contains `1` `234` and `TJS`; `cityLabel('khujand','en') === 'Khujand'`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement**
  - Overview: website `dashboard.*` cards (sales 30 days + all time, orders to handle + awaiting receipt, completed, requests to quote + quoted, won, products + hidden/out of stock, rating + reviews from `GET /me`), pending/suspended banner from `me.supplier.status`, then "Orders to handle" (`/orders`, statuses placed/confirmed/out_for_delivery, first 5) and "New quote requests" (`/rfqs?filter=open`, first 5), each row opening its detail. Pull to refresh.
  - Orders: status chips (all + the five statuses), rows with id, date, city, total, status; detail shows lines, address, payment method, and a button labelled by `nextStatus` that `PATCH /orders/{id}` `{ status: nextStatus }`, then invalidates `orders`, `order`, `dashboard`. No button when `nextStatus` is null. API error shown under the button.
- [ ] **Step 4: Tests + typecheck PASS.**
- [ ] **Step 5: Commit** — "Supplier mobile app: overview and orders"

### Task 4: Quote requests

**Files:**
- Create: `src/screens/RfqsScreen.tsx`, `src/screens/RfqDetailScreen.tsx`, `src/lib/quoteForm.ts`
- Test: `src/lib/quoteForm.test.ts`

**Interfaces:**
- Produces: `toQuoteRequest(input: { total: string; deliveryDays: string; note: string }): { ok: true; body: SupplierApi["CreateQuoteRequest"] } | { ok: false; field: 'total' | 'deliveryDays' }`.
- [ ] **Step 1: Failing tests** — `'34000'`,`'2'`,`'ok'` → body `{ total: 34000, deliveryDays: 2, note: { en: 'ok', ru: 'ok', tj: 'ok' } }`; "comma decimal": `'34 000,50'` → `34000.5`; `'0'` total → `{ ok: false, field: 'total' }`; `'-1'` days → field `deliveryDays`; `'abc'` → field `total`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** — list with chips open/quoted/won/lost (website `rfqs.*` text), rows show items count, city, needed by, quote count. Detail: items (name, quantity, unit), city, delivery place, needed by, quote count; if `status === 'open'` and no `myQuote`: form (total, delivery days, note) → `POST /rfqs/{id}/quotes`, field errors from `toQuoteRequest`, API errors shown; otherwise show my quote and won/lost/waiting as the website does.
- [ ] **Step 4: Tests + typecheck PASS.**
- [ ] **Step 5: Commit** — "Supplier mobile app: quote requests and sending quotes"

### Task 5: Products and images

**Files:**
- Create: `src/screens/ProductsScreen.tsx`, `src/screens/ProductFormScreen.tsx` (new + edit), `src/components/ImagePicker.tsx`, `src/lib/productForm.ts`, `src/lib/imageFit.ts`
- Test: `src/lib/productForm.test.ts`, `src/lib/imageFit.test.ts`

**Interfaces:**
- Produces:
  - `type ProductDraft = { categoryId: string; name: LocalizedText; unit: LocalizedText; attributes: LocalizedText; price: string; stock: string; image: string; mediaId: string | null; tiers: { minQty: string; pricePerUnit: string }[]; active: boolean }`
  - `draftFrom(product?: SupplierApi["Product"]): ProductDraft`
  - `toProductRequest(d: ProductDraft): { ok: true; body: SupplierApi["CreateProductRequest"] } | { ok: false; field: string }`
  - `fitSteps(width: number, height: number, bytes: number, maxBytes = 5_000_000): { width: number; quality: number }[]` — resize/compress attempts, largest first.
- [ ] **Step 1: Failing tests**
  - `productForm.test.ts`: full draft → body with numbers, trimmed texts, `image: null` when empty, `mediaId` passed through; tiers with blank or zero values dropped (as the website does); "comma decimal" `'78,5'` → `78.5`; stock `'1.5'` → `{ ok:false, field:'stock' }`; missing `name.ru` → `field: 'name'`; no category → `field: 'categoryId'`; `draftFrom(product)` round-trips through `toProductRequest` to the product's values.
  - `imageFit.test.ts`: 4000×3000 at 8 MB → first step width ≤ 2000 and quality ≤ 0.8; 1200×900 at 1 MB → `[]` (no change needed); every step's width ≤ the original.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement**
  - Products list: chips all/active/hidden (`?active=`), rows with image (media url → image → category icon), name, price/unit, stock, hidden badge; "+" opens the form.
  - Form: category picker (`GET /categories`), name/unit/attributes in en/ru/tj, price, stock, tiers (add/remove rows), active switch, ImagePicker; save → POST or PATCH, invalidate `products`, `dashboard`, go back; API error shown.
  - ImagePicker: tabs Library (`media GET /library`), My uploads (`GET /uploads`), Upload (camera or gallery via `expo-image-picker`, shrink with `expo-image-manipulator` per `fitSteps` until ≤ 5 MB, optional caption, `media.upload`), "No image" option; shows the selected one with its caption status.
- [ ] **Step 4: Tests + typecheck PASS.**
- [ ] **Step 5: Commit** — "Supplier mobile app: products, wholesale tiers and images"

### Task 6: Settings, docs, end-to-end check

**Files:**
- Create: `src/screens/SettingsScreen.tsx`, `apps/supplier-mobile/scripts/screenshot.mjs` (headless Edge/Chrome over DevTools: open URL, optional clicks by text, save PNG, print console errors; browser path from `BROWSER` env)
- Modify: `apps/supplier-mobile/README.md`

- [ ] **Step 1: Implement Settings** — cities as toggles (`CITIES` from shared), save → `PUT /me/cities` (website `settings.*` text, API error shown); language en/ru/tj (stored in session); switch supplier (only when `me.suppliers.length > 1`); sign out; signed-in phone.
- [ ] **Step 2: Typecheck, all tests, web export PASS** — `pnpm --filter @stroybazaar/supplier-mobile typecheck && pnpm --filter @stroybazaar/supplier-mobile test && npx expo export --platform web` (in the app folder). Also `pnpm -r typecheck` and supplier-api + media-api tests: all pass, buyer app and website untouched (`git diff --stat main... -- apps/mobile-app apps/supplier-app` empty for this branch's commits).
- [ ] **Step 3: Drive it against the dev APIs** (start `pnpm dev` APIs and the app on 8082; sign in as the demo supplier phone with the code from the api log): screenshots of sign-in, overview, products list, edit product with library image chosen and saved, quote request detail with a quote sent, orders with one order advanced, settings with a city toggled and saved, and the Russian language. Every screenshot shows real data and no error; console has no exceptions. Revert any test data changes made (city toggled back).
- [ ] **Step 4: README** — what the app is, `pnpm --filter @stroybazaar/supplier-mobile dev`, env vars, phone LAN note (`EXPO_PUBLIC_*` and `MEDIA_PUBLIC_URL`), tests.
- [ ] **Step 5: Commit** — "Supplier mobile app: settings, docs"
