# API integration guide

This document connects the React Native app to a real backend. The canonical
contract is the OpenAPI 3.0.3 document that `apps/api` generates from its own
route definitions, so it always matches what the server validates and returns:

- **http://localhost:4000/openapi.json** (or `/openapi.yaml`): the document
- **http://localhost:4000/docs**: Swagger UI, with "Try it out"

The app currently talks to an in-memory mock in `src/api/client.ts`; replacing
that one file is enough to switch to a live API.

The supplier app and admin console use the same tokens. Platform
management lives in `apps/admin-api` (admin role only), documented at
http://localhost:4001/openapi.json and http://localhost:4001/docs. Supplier
staff use `apps/supplier-api`, documented at http://localhost:4002/docs.
Following a delivery (the supplier's switch, about when it arrives, the driver's next order) is on `apps/tracker-api`, documented at http://localhost:4011/docs.
Suppliers' payments to StroyBazaar (ads, the assistant) are on `apps/payment-api`, documented at http://localhost:4010/docs. Buyers
don't pay online: they pay the supplier for the goods and the delivery together, in cash or by bank transfer.

Before ordering, ask api `GET /delivery-ways?supplierIds=&city=` what each supplier offers, and send the buyer's choice as
`way` in `POST /orders`. Left out, it is `supplier`, which is refused with 422 `WAY_NOT_OFFERED` when the supplier doesn't cover
delivery. An order with `way: "pickup"` has an empty `deliveryAddress`; show `pickup.address`.

With `way: "supplier_priced"` the order's `delivery` says what it waits for (`needs_price`, `waiting_buyer`, `declined`, `accepted`),
and `finalTotal` is what the buyer pays. The buyer answers on `apps/delivery-api` (http://localhost:4009/docs) with
`POST /buyer/orders/{orderId}/delivery-price/accept` or `/decline`, sending the price shown; 409 `PRICE_CHANGED` means the supplier
has given another one. Receipt can't be confirmed before the price is accepted. `canCancel` says whether
`POST /buyer/orders/{orderId}/cancel` is possible. Ask delivery-api about a driver only when `hasDelivery` is true (an old load), and
show the order without it when it doesn't answer.

---

## 1. Configure the base URL

Create a `.env` file in the project root:

```dotenv
EXPO_PUBLIC_API_URL=http://localhost:4000/v1
```

Expo exposes `EXPO_PUBLIC_*` variables to the client bundle. Restart Metro
(`npm start -- --clear`) after changing it.

Use a real HTTPS URL in production. For a physical device, `localhost` points
at the phone — use your machine's LAN IP (e.g. `http://192.168.1.10:4000/v1`)
or a tunnel.

---

## 2. Authentication

Sign-in is **phone + password**, so signing in costs no SMS. Sign-in is on auth-api
(`http://localhost:4004/v1`, `EXPO_PUBLIC_AUTH_API_URL`); everything else is on api. Every sign-in
route takes `app` (`"buyer"`, `"supplier"`, `"admin"` or `"driver"`); auth-api refuses accounts the app is not
for (403) and records the login in the user's login history.

Passwords need 12+ characters including a special character (`422 WEAK_PASSWORD`,
`details.reason` `short` or `special`). Five wrong passwords lock the account for 15 minutes
(`429 ACCOUNT_LOCKED`, `details.retryAfter` in seconds).

**Admin switches.** Admins choose in admin-app (**Sign-in settings**) whether phone sign-up and
phone sign-in need an SMS code. auth-api reads the switches on every request, and each answer says
whether a code step comes next, so clients never read the switches themselves:

| Code at sign-up | Code at every sign-in | Phone verified? | Sign-in asks for |
|---|---|---|---|
| off | off | either | password only |
| on | off | yes | password only |
| on | off | no | password, then a code once (it marks the phone verified) |
| any | on | either | password, then a code every time |

**Countries.** Admins choose on admin-app's Settings which countries' phone numbers can sign up, sign in
and be added as staff (the table is `packages/shared` `countries.ts`; Tajikistan is always on).
`GET /auth/countries` (public) answers `{ countries }`, e.g. `["tj", "uz"]`: with more than one, show a
country picker before the number (`phoneCountries` gives names and codes in the app's language) and
send the number as E.164. Every route that takes a phone checks it first, before any code is sent:
`403 COUNTRY_NOT_ALLOWED` (`details.country`: the number's country, or `null` for a country not in the
table) or `422 PHONE_INCOMPLETE` (`details.country`: its country, whose numbers have another digit
count). Show them in the app's language with the country's name. Turning a country off signs its
people out: their tokens get `401 UNAUTHORIZED` until it is back on.

**Sign in:** `POST /auth/password/login` with `{ "phone", "password", "app" }` answers either
`AuthToken` (`{ token, expiresAt, user }`) or `CodeRequired`
(`{ codeRequired: true, challengeToken, expiresIn, to, channel }`, where `to` is the masked phone).
Tell them apart by `codeRequired`. A wrong phone or password gets `401 INVALID_CREDENTIALS` and no code is
sent. Store the JWT and send `Authorization: Bearer <token>` on protected requests to every API.

**Sign-in code step:** `channel` says where the code went: `"sms"`, `"telegram"` (an account with
Telegram connected), or `null`, when nothing was sent yet. An account with Telegram connected always
gets `null` (unless the code proves the phone, which goes by SMS): ask "Telegram or SMS?", then send
`POST /auth/password/login/resend` with `{ "challengeToken", "channel": "telegram" | "sms" }`. Its
answer `{ sent, expiresIn, to, channel }` says which way the code went (`"telegram"` falls back to SMS
when Telegram refuses). `POST /auth/password/login/verify` with `{ "challengeToken", "code" }`
returns `AuthToken`, with a code from either way. "Send again" is the same resend route (without
`channel` it goes to Telegram for a connected account, else by SMS; `"channel": "sms"` is "Send by SMS
instead"), at most 3 codes per way per 10 minutes; an extra request sends nothing and answers
`sent: false`, so say "New code sent" only when `sent` is true. The challenge token
lasts 10 minutes, and a password reset or logout ends it: `401 CHALLENGE_INVALID` means the user
enters the password again. A wrong code gets `401 OTP_INVALID` (5 tries per code).

**Codes Twilio Verify sends.** When SMS go through Twilio with a Verify service, Twilio makes and sends the
code in its own English wording, and asking again within 10 minutes resends the same code. Nothing else
changes for the apps, except one error on every step that checks an SMS code (`/auth/otp/verify`,
`/auth/signup/confirm`, `/auth/password/login/verify`, `/auth/password/reset/confirm`):
`503 CODE_NOT_CHECKED` ("We couldn't check the code. Try again in a minute.") when Twilio couldn't be asked.
It isn't a wrong code and uses up no try: show the message and let the user send the same code again.

**Sign up (buyers):** `POST /auth/signup/request` with `{ "phone" }` answers
`{ codeSent: true, expiresIn }` after texting a code, or `{ codeSent: false }` while the sign-up
code is off (`409 PHONE_TAKEN`, nothing sent, if the phone has an account). Then
`POST /auth/signup/confirm` with `{ "phone", "code"?, "password", "name"? }` creates the buyer and
signs in. Send `code` only when one was sent. If the switch was turned on in between,
`409 CODE_REQUIRED` means start again from the request.

**Accounts without a password** (created before passwords): password login answers
`409 PASSWORD_NOT_SET`. Then, once:

1. `POST /auth/otp/request` with `{ "phone", "app" }` texts a code. Nothing is sent to unknown
   phones (`404 NO_ACCOUNT`), to accounts the app is not for (403), or to accounts that already
   have a password (`409 PASSWORD_SET`).
2. `POST /auth/otp/verify` with `{ "phone", "code", "app" }` returns `{ setupToken }` (10 minutes).
3. `POST /auth/password/setup` with `{ "setupToken", "password" }` saves it and signs in.

**Forgot password:** `POST /auth/password/reset/request` with `{ "phone", "app" }` texts a code
to the phone and says where (`{ channel: "sms", to }`, masked). `POST /auth/password/reset/confirm`
with the same phone, `code`, `password` and `app` saves the new password and signs in.

**Sessions:** tokens last 30 days. Renew with `POST /auth/refresh` (authenticated) once a token
is a day old, so people who use the app stay signed in. `POST /auth/logout`,
`POST /auth/password/change` (`{ currentPassword, newPassword }`, returns a new token for this
device) and a reset end every other session of the account: their tokens get `401 UNAUTHORIZED`.
Treat only `401 UNAUTHORIZED` as "signed out"; a wrong current password is
`401 INVALID_CREDENTIALS`.

Sign-in is by phone only: there is no email sign-in, and accounts show no email.

Add the token to the existing persisted Zustand store:

```ts
// src/store/useStore.ts — add to AppState and the store initializer
token: string | null;
setToken: (token: string | null) => void;

// initializer
token: null,
setToken: (token) => set({ token }),
```

`AsyncStorage` persistence is fine for the MVP; use `expo-secure-store` for
production tokens.

Public endpoints (catalog, suppliers, reviews) need no token. Everything under
`/rfqs`, `/orders`, `/reviews` (POST), and `/me` requires one.

---

## 3. Mapping the mock client to endpoints

| `src/api/client.ts` function | Method & path | Auth | Notes |
|---|---|---|---|
| `fetchRootNodes(city?)` | `GET /catalog/nodes` | public | The departments |
| `fetchHomeNodes(city?)` | `GET /catalog/home` | public | The nodes chosen for the home screen |
| `fetchNode(id, city?)` | `GET /catalog/nodes/{nodeId}` | public | Its path and children |
| `fetchFacets(filter)` | `GET /catalog/facets` | public | The filters for a list (section 3a) |
| `fetchProducts(filter)` | `GET /products?nodeId=...&filters=...` | public | Optional `search`, `priceMin`, `priceMax`, `supplierId`, `city`, `Accept-Language` |
| `fetchProduct(id)` | `GET /products/{productId}` | public | |
| `searchProducts(search, city)` | `GET /catalog/product-suggestions?search=...&city=...` | public | For the quote request form: best matches first, small typos forgiven, except in grades and sizes |
| `fetchSuppliers` | `GET /suppliers` | public | |
| `fetchSupplier(id)` | `GET /suppliers/{supplierId}` | public | |
| `fetchReviews(supplierId)` | `GET /suppliers/{supplierId}/reviews` | public | |
| `fetchRFQs` | `GET /rfqs` | buyer | Current buyer only |
| `fetchRFQ(id)` | `GET /rfqs/{rfqId}` | buyer | Includes quotes |
| `createRFQ(input)` | `POST /rfqs` | buyer | Body: `items[]`, `city`, `deliveryLocation`, `neededBy`. An item is `{ productId, quantity }`, or `{ name, unit, description?, quantity }` for something not in the catalog |
| `simulateSupplierQuotes` | `POST /rfqs/{rfqId}/quotes/simulate` | — | **Demo only** — delete this button in production |
| `awardQuote(id, quoteId)` | `POST /rfqs/{rfqId}/award` | buyer | Body: `{ quoteId }` |
| `fetchOrders` | `GET /orders` | buyer | Current buyer only |
| `createOrder(input)` | `POST /orders` | buyer | Server recalculates prices |
| `advanceOrderStatus(id)` | `PATCH /orders/{orderId}` | supplier/admin | Remove the buyer-side "advance" button in production |
| `confirmReceipt(id)` | `POST /orders/{orderId}/confirm-receipt` | buyer | Idempotent; triggers the review prompt |
| `submitReview(input)` | `POST /reviews` | buyer | One review per order |

A quote request item that isn't in the catalog comes back with `custom: true`, an empty `productId`, the
buyer's `description` (or null), and the text they typed as `productName` and `unit` in every language.
Don't link such an item to a product or use `productId` as a list key.

New endpoints the mock has no equivalent for: the sign-in and sign-up routes on auth-api
(section 2), `GET /me`, `PATCH /me` (name, language),
`GET /rfqs/{rfqId}/quotes`, and for the supplier dashboard
`POST /rfqs/{rfqId}/quotes`, `POST /products`, `PATCH /products/{productId}`.
`GET /rfqs` and `GET /orders` accept an optional `status` filter and return
the caller's own RFQs and orders as a buyer. Users are multirole, so supplier
staff and moderators also buy and see only their own purchases here.
Supplier actions (`POST /rfqs/{rfqId}/quotes`, `PATCH /orders/{orderId}`,
product create/update, `GET /me/products`) need an account that is staff of a
supplier and return `403 NO_SUPPLIER` otherwise. One user can be staff of
several suppliers (`User.supplierIds`). Creating a product, quoting and
`GET /me/products` then take a `supplierId` (body or query) saying which one
to act for: it is required for staff of two or more suppliers
(`422 SUPPLIER_REQUIRED`) and must be one of theirs
(`403 NOT_STAFF_OF_SUPPLIER`). Editing a product or an order's status uses
that record's own supplier.

### 3a. The product catalog

Products are classified in a five-level catalog: Department → Category → Group → Subgroup →
Product Type. Each product type has its own labels (grouped P1–P6: identity, material,
application, performance, technical specifications, standards), and a product's values for them
are its specs. The catalog's content and how it was built are in [docs/catalog](catalog/README.md).

**Browsing (public, on `api`).** Every route takes an optional `city` and then leaves out
branches with nothing listed by suppliers serving that city.

| Method & path | Returns |
|---|---|
| `GET /catalog/nodes` | The departments |
| `GET /catalog/home` | The nodes an admin chose for the home screen |
| `GET /catalog/nodes/{nodeId}` | A node, its path from the department and its children. A shortcut answers with the node it points at |
| `GET /catalog/types?search=...` | Product types whose name matches in any language (at most 20) |
| `GET /catalog/facets` | The filters for a list: same `nodeId`, `filters`, `city` and `search` as `GET /products`, each value counted with the other filters applied |
| `GET /products` | Products under `nodeId` (any level), filtered |

**The filter string.** `filters` holds spec filters joined by `;`, each one `label:...`:

| Form | Meaning | Example |
|---|---|---|
| `label:v1,v2` | any of these values (single and multiple choice labels) | `finish:matte,polished` |
| `label:min..max` | a range for a number label, in the label's unit; either end may be left out | `thickness:8..12`, `power:..900` |
| `label:true` | a yes/no label that is yes | `frost-resistant:true` |

For example `GET /products?nodeId=tiles&filters=finish:matte;thickness:8..12&priceMax=120`.
Unknown labels and values are ignored, so an old link keeps working after the catalog changes.
Price has its own `priceMin` and `priceMax`. The facets name each filter's label, kind
(`values`, `range` with its `unit`, or `boolean`) and counts. Show only those: they are the
filters that make sense for that list.

**New product fields.** `productTypeId`, `unitId` (the selling unit, from `GET /units` on
`supplier-api`), `productTypePath` (where the type sits, for breadcrumbs) and `specs` (what its
page shows, by family). `unit` is now the selling unit's name in each language. A supplier's own
products (`GET /me/products`, and every product on `supplier-api`) also carry `incomplete`
(required specs are missing, so it can't be listed), `typeNote` (what the product is, when it is
filed under a category's catch-all "Other ..." type) and `catalogNotice` (a note from the catalog
team).

**Writing products** (`POST /products`, `PATCH /products/{productId}` on `api` and
`supplier-api`) takes `productTypeId`, `unitId`, `specs` (an object of label key to value:
a value key, a list of value keys, a number, `true`/`false` or text, as the label's field type
says; on `PATCH` it replaces all the specs), optional `suggestions` (a value missing from a label's list, for labels that allow
suggestions; it waits for the catalog team) and `typeNote`. `supplier-api` has the form's data:
`GET /catalog/types?search=...`, `GET /catalog/types/{typeId}` (its labels, values and
requirements) and `GET /units`. Errors, all `422` with `error.code`:

| Code | When |
|---|---|
| `PRODUCT_TYPE_REQUIRED`, `UNIT_REQUIRED` | Creating a product without a type or a unit |
| `UNKNOWN_PRODUCT_TYPE`, `UNKNOWN_UNIT` | The type or unit does not exist (a shortcut is not a type) |
| `TYPE_NOTE_REQUIRED` | The type is a catch-all ("Other ...") and `typeNote` is empty |
| `INVALID_SPECS` | Some specs are wrong. `error.details.problems` lists `{ label, code }`, `code` one of `UNKNOWN_LABEL`, `UNKNOWN_VALUE`, `WRONG_TYPE`, `TOO_LONG` |
| `INCOMPLETE` | Switching an unlisted product on (`PATCH` with `active: true`) while required specs are missing. `error.details.missing` lists the labels. A new product with specs missing is saved unlisted instead, with `incomplete: true` |

**Removed.** `GET /categories` (on `api` and `supplier-api`) and admin-api's
`/categories` routes are gone, with the flat categories they served. Products no longer
have `categoryId`, and requests no longer take `categoryId` or a free-text `unit`: a client that
still sends them has them ignored. Use `nodeId` to list products under a catalog node: the old
category ids are catalog nodes now (`cement`, `rebar`, `bricks`, `tiles`, `paint`, `plumbing`,
`electrical`, `timber`, `tools`), so `?categoryId=cement` becomes `?nodeId=cement`.

**Managing the catalog** is on `admin-api`, under `/catalog`: nodes (`/catalog/nodes`), labels
and their values (`/catalog/labels`), each type's labels (`/catalog/types/{typeId}/labels`),
units (`/catalog/units`), supplier suggestions (`/catalog/suggestions`), products missing specs
(`/catalog/incomplete`), moving a product to another type
(`/catalog/products/{productId}/move`) and the names waiting for review (`/catalog/review`).

---

## 4. Replace the mock client

Create `src/api/http.ts`:

```ts
import { useStore } from '@/store/useStore';

const BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000/v1';

export class ApiClientError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { token, language } = useStore.getState();
  const response = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'Accept-Language': language,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
  });

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as
      | { code?: string; message?: string }
      | null;
    throw new ApiClientError(
      response.status,
      body?.code ?? 'HTTP_ERROR',
      body?.message ?? response.statusText,
    );
  }

  return response.status === 204 ? (undefined as T) : ((await response.json()) as T);
}
```

Then rewrite the exported functions in `src/api/client.ts` while keeping their
signatures — no screen needs to change:

```ts
import { api } from './http';
import type { Product, RFQ, Order, Review } from '@/types';

export const fetchProducts = (nodeId?: string, filters?: string) =>
  api<Product[]>(`/products?${new URLSearchParams({ ...(nodeId && { nodeId }), ...(filters && { filters }) })}`);

export const fetchProduct = (id: string) => api<Product>(`/products/${id}`);

export const fetchRFQs = () => api<RFQ[]>('/rfqs');

export const createRFQ = (input: {
  items: ({ productId: string; quantity: number } | { name: string; unit: string; description?: string; quantity: number })[];
  deliveryLocation: string;
  neededBy: string;
}) => api<RFQ>('/rfqs', { method: 'POST', body: JSON.stringify(input) });

export const confirmReceipt = (orderId: string) =>
  api<Order>(`/orders/${orderId}/confirm-receipt`, { method: 'POST' });
```

Do the same for the remaining functions. Keep the `delay()` calls out of the
real implementation — TanStack Query already handles loading state.

### Error handling in screens

TanStack Query mutations expose the thrown error:

```tsx
const mutation = useMutation({
  mutationFn: () => confirmReceipt(order.id),
  onError: (error) => {
    if (error instanceof ApiClientError && error.status === 401) {
      // navigate to login / clear token
    }
    Alert.alert(error.message);
  },
});
```

The standard error body is `{ "code": "ORDER_ALREADY_CONFIRMED", "message": "...", "details": {} }`.

---

## 5. Server-side rules to enforce

These come straight from the business model and must not be client-side only:

1. **Price integrity** — on `POST /orders` and `POST /rfqs/{id}/quotes`,
   recompute unit prices from the catalog and wholesale tiers. Never trust
   `unitPrice`/`total` sent by a client; suppliers set prices and tiers (§1).
2. **Receipt confirmation in the app** — `confirm-receipt` moves an order to
   `confirmed_receipt` and opens it for a review (§4). The platform takes no
   commission on sales.
3. **Idempotency** — `confirm-receipt` and `POST /reviews` must be safe to retry;
   return `409` on duplicate review per order.
4. **Access checks** — only supplier staff can PATCH order status or submit
   quotes, and only for suppliers they are staff of; only an order's
   buyer can confirm receipt; nobody reads other buyers' RFQs/orders.
5. **Supplier verification** — `verified` is set by the platform after license
   check / shop visit / sample orders (§8).
6. **Localization** — store supplier-written text verbatim; the platform-owned
   catalog (nodes, labels, values and units) is translated in all three languages (§7).
7. **Rate limit OTP** requests and log auth attempts.

---

## 6. Getting quotes into the buyer app

The mock uses a button that calls `simulateSupplierQuotes`. In production,
suppliers submit quotes through their dashboard (`POST /rfqs/{rfqId}/quotes`).
Choose one delivery mechanism:

| Option | Implementation | Pros / cons |
|---|---|---|
| **Polling (simplest MVP)** | `useQuery({ queryKey: ['rfq', id], queryFn: ..., refetchInterval: (q) => q.state.data?.status === 'open' ? 15000 : false })` | No extra infra; slight delay |
| **FCM push** | Send a notification on quote creation; app refetches on `onNotification` (FCM is already in the model's stack, §11) | Instant, needs push setup |
| **WebSocket** | `subscribe /rfqs/{id}` and invalidate the query on events | Instant, needs a socket server |

Recommended: polling during the concierge/MVP phase, add FCM in the growth
phase alongside the wallet payments work.

---

## 7. Try the API

Start the stack (`podman compose up -d`, `pnpm db:seed`, `pnpm dev`), then open
http://localhost:4000/docs. In development SMS codes are printed in the message-api console
instead of being sent.

The document is generated from the route definitions in `apps/api/src/routes`.
To change the contract, change the route or its Zod schema in
`apps/api/src/schemas.ts`. Validate it with:

```bash
pnpm validate:api
```

For client code generation (e.g. `openapi-typescript`), save a snapshot:

```bash
pnpm --filter @stroybazaar/api openapi:export openapi.yaml
```

Example requests:

```bash
# Sign in with phone + password
curl -X POST http://localhost:4004/v1/auth/password/login \
  -H 'Content-Type: application/json' \
  -d '{"phone":"+992925550101","password":"<password>","app":"buyer"}'

# List matte tiles 8-12 mm thick (Russian labels)
curl 'http://localhost:4000/v1/products?nodeId=tiles&filters=finish:matte;thickness:8..12' \
  -H 'Accept-Language: ru'

# Confirm receipt (requires token)
curl -X POST http://localhost:4000/v1/orders/A7X2/confirm-receipt \
  -H 'Authorization: Bearer <JWT>'
```

---

## 8. Backend implementation notes

The backend is `apps/api` (Express 5 + Prisma + PostgreSQL). The data model is
in `packages/db/prisma/schema.prisma`. Decisions behind the rules in section 5:

- **Prices:** order lines use the best wholesale tier the quantity unlocks.
  Quote totals are the supplier's own offer, since negotiating that price is
  the point of an RFQ.
- **One supplier per order:** `POST /orders` with lines from several
  suppliers returns `422 MULTIPLE_SUPPLIERS`; the app should split the cart.
- **Stock** is checked (`409 INSUFFICIENT_STOCK`) but not decremented.
  Suppliers own their stock figures (business model section 1).
- **Receipt confirmation** is allowed once the supplier has accepted the order
  (`confirmed`, `out_for_delivery` or `delivered`), so a supplier cannot block
  the buyer's confirmation and review by never marking an order delivered.
- **Supplier accounts:** users sign up as buyers; an admin links them to a
  supplier with `PATCH /v1/users/{userId}` on `admin-api`. Only `verified`
  suppliers can quote. Suspended suppliers vanish from the catalog.
- **OTP:** 6-digit codes, 5-minute expiry, 5 attempts, at most 3 codes per phone
  (and purpose) per 10 minutes (silently), plus per-IP limits (`429`): `OTP_RATE_LIMIT` (default 10 per 15 minutes) on requests that send
  a code, and `LOGIN_RATE_LIMIT` (default 30) on password and code checks. SMS is sent only for
  sign-up, the one-time password setup and resets. Plug a real SMS provider into
  `apps/auth-api/src/sms.ts`.
- **Demo endpoint:** `POST /rfqs/{rfqId}/quotes/simulate` exists only when
  `DEMO_ENDPOINTS=true` or `NODE_ENV` is not `production`.
