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
route takes `app` (`"buyer"`, `"supplier"` or `"admin"`); auth-api refuses accounts the app is not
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

**Sign in:** `POST /auth/password/login` with `{ "phone", "password", "app" }` answers either
`AuthToken` (`{ token, expiresAt, user }`) or `CodeRequired`
(`{ codeRequired: true, challengeToken, expiresIn, to }`, where `to` is the masked phone). Tell them
apart by `codeRequired`. A wrong phone or password gets `401 INVALID_CREDENTIALS` and no code is
sent. Store the JWT and send `Authorization: Bearer <token>` on protected requests to every API.

**Sign-in code step:** `POST /auth/password/login/verify` with `{ "challengeToken", "code" }`
returns `AuthToken`. "Send again" is `POST /auth/password/login/resend` with `{ "challengeToken" }`
(at most 3 codes per 10 minutes; extra requests get the same answer and no SMS). The challenge token
lasts 10 minutes, and a password reset or logout ends it: `401 CHALLENGE_INVALID` means the user
enters the password again. A wrong code gets `401 OTP_INVALID` (5 tries per code).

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

**Forgot password:** `POST /auth/password/reset/request` with `{ "phone" }` or `{ "email" }` plus
`app` sends a code by email if the account has one, else by SMS, and says which
(`{ channel, to }`, masked). `POST /auth/password/reset/confirm` with the same phone or email,
`code`, `password` and `app` saves the new password and signs in.

**Sessions:** tokens last 30 days. Renew with `POST /auth/refresh` (authenticated) once a token
is a day old, so people who use the app stay signed in. `POST /auth/logout`,
`POST /auth/password/change` (`{ currentPassword, newPassword }`, returns a new token for this
device) and a reset end every other session of the account: their tokens get `401 UNAUTHORIZED`.
Treat only `401 UNAUTHORIZED` as "signed out"; a wrong current password is
`401 INVALID_CREDENTIALS`.

**Email sign-in** (second method, for accounts that added an email). Each sign-in needs the
account's password and a fresh emailed code:

1. `POST /auth/email/request` with `{ "email", "password" }`. A wrong password and an unknown email
   both get `401 INVALID_CREDENTIALS`, and nothing is sent.
2. `POST /auth/email/verify` with `{ "email", "code", "app" }` returns the same token.

Adding the email, signed in: `POST /auth/email/link/request` with `{ "email" }`
(`409 EMAIL_TAKEN` if another account has it), then `POST /auth/email/link/confirm` with
`{ "email", "code" }`. `GET /me` shows the email.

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
| `fetchCategories` | `GET /categories` | public | |
| `fetchProducts(categoryId?)` | `GET /products?categoryId=...` | public | Optional `search`, `Accept-Language` |
| `fetchProduct(id)` | `GET /products/{productId}` | public | |
| `fetchSuppliers` | `GET /suppliers` | public | |
| `fetchSupplier(id)` | `GET /suppliers/{supplierId}` | public | |
| `fetchReviews(supplierId)` | `GET /suppliers/{supplierId}/reviews` | public | |
| `fetchRFQs` | `GET /rfqs` | buyer | Current buyer only |
| `fetchRFQ(id)` | `GET /rfqs/{rfqId}` | buyer | Includes quotes |
| `createRFQ(input)` | `POST /rfqs` | buyer | Body: `items[]`, `deliveryLocation`, `neededBy` |
| `simulateSupplierQuotes` | `POST /rfqs/{rfqId}/quotes/simulate` | — | **Demo only** — delete this button in production |
| `awardQuote(id, quoteId)` | `POST /rfqs/{rfqId}/award` | buyer | Body: `{ quoteId }` |
| `fetchOrders` | `GET /orders` | buyer | Current buyer only |
| `createOrder(input)` | `POST /orders` | buyer | Server recalculates prices |
| `advanceOrderStatus(id)` | `PATCH /orders/{orderId}` | supplier/admin | Remove the buyer-side "advance" button in production |
| `confirmReceipt(id)` | `POST /orders/{orderId}/confirm-receipt` | buyer | Idempotent; triggers commission + review prompt |
| `submitReview(input)` | `POST /reviews` | buyer | One review per order |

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
import type { Product, RFQ, RFQItem, Order, Review } from '@/types';

export const fetchProducts = (categoryId?: string) =>
  api<Product[]>(`/products${categoryId ? `?categoryId=${categoryId}` : ''}`);

export const fetchProduct = (id: string) => api<Product>(`/products/${id}`);

export const fetchRFQs = () => api<RFQ[]>('/rfqs');

export const createRFQ = (input: {
  items: RFQItem[];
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
   `unitPrice`/`total` sent by a client (§3, §4).
2. **Commission on confirmation only** — create a commission ledger entry when
   an order transitions to `confirmed_receipt`. This prevents leakage from
   cash-on-delivery (§4).
3. **Idempotency** — `confirm-receipt` and `POST /reviews` must be safe to retry;
   return `409` on duplicate review per order.
4. **Access checks** — only supplier staff can PATCH order status or submit
   quotes, and only for suppliers they are staff of; only an order's
   buyer can confirm receipt; nobody reads other buyers' RFQs/orders.
5. **Supplier verification** — `verified` is set by the platform after license
   check / shop visit / sample orders (§8).
6. **Localization** — store supplier-written text verbatim; platform-owned
   categories, units and attributes are translated in all three languages (§7).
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
http://localhost:4000/docs. In development SMS and email codes are printed in the
auth-api console instead of being sent.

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

# List products (Russian labels)
curl http://localhost:4000/v1/products?categoryId=cement \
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
  commission by never marking an order delivered. Commission rate is
  `COMMISSION_RATE` (default `0.02`).
- **Supplier accounts:** users sign up as buyers; an admin links them to a
  supplier with `PATCH /v1/users/{userId}` on `admin-api`. Only `verified`
  suppliers can quote. Suspended suppliers vanish from the catalog.
- **OTP:** 6-digit codes, 5-minute expiry, 5 attempts, at most 3 codes per phone
  or email (and purpose) per 10 minutes (silently), plus per-IP limits (`429`): `OTP_RATE_LIMIT` (default 10 per 15 minutes) on requests that send
  a code, and `LOGIN_RATE_LIMIT` (default 30) on password and code checks. SMS is sent only for
  sign-up, the one-time password setup and resets. Plug a real SMS provider into
  `apps/auth-api/src/sms.ts`.
- **Demo endpoint:** `POST /rfqs/{rfqId}/quotes/simulate` exists only when
  `DEMO_ENDPOINTS=true` or `NODE_ENV` is not `production`.
