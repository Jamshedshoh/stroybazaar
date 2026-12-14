# Users as buyers and supplier staff, with login history

## Why

Moderators need one place to see who is on the platform: when each person registered, when they last logged in, whether they buy, and whether they work for a supplier. Today the admin Users page shows only phone, name and sign-up date. Each account also has a single role, so a supplier's employee can't buy with the same phone number.

## What "buyer" and "staff" mean (decided)

- **Buyer:** has logged into the buyer site (`apps/app`) or the mobile app. Accounts that already have orders or quote requests also count as buyers, since they bought before login tracking existed.
- **Staff of a supplier:** linked to a supplier. Moderators add and remove links from the supplier page's Staff logins card, which already exists. Logins to supplier-app are recorded and shown.
- One person can be both. A staff member logging into the buyer site buys as themselves: they see their own orders, not their supplier's.
- **Moderator:** stays a separate role. Moderators can't buy and can't be staff (current rule kept).

## Goals

- The admin Users list shows, for each user:
  - phone and name;
  - registered date;
  - last login, and which app it was in;
  - Buyer ✓;
  - Staff of *supplier*, linked to that supplier's page;
  - Moderator badge.
- Filters: phone, type (buyer / staff / moderator), supplier. Sort: newest registered (default) or most recent login.
- A user detail page shows the full login history (app and time) plus a short buyer summary (number of orders and quote requests).
- Every successful login is recorded with the app it came from.

## Non-goals

- Blocking or deactivating accounts.
- Editing names or phone numbers.
- Storing IP addresses or devices with each login. Only the app and time are kept (my call: enough for support, avoids storing personal data we don't need).
- Changing the mobile app, which runs on mock data.

## Anti-goals

- Staff losing the ability to manage their supplier, or buyers losing access to anything they have now.
- Supplier data leaking to a staff member while they shop as a buyer.

## Approaches considered

- **A. Last-login dates on each user.** Simple and fast, but only the latest login is visible.
- **B. Login history (chosen).** Every login is stored with app and time. It supports a timeline per user and answers "did they log in yesterday?".

## Design

### Data (`packages/db`)

- New model `Login { id, userId, app: LoginApp, createdAt }`, where `LoginApp = buyer | supplier | admin`. Indexed on `(userId, createdAt)`.
- `User.lastLoginAt DateTime?`, updated on every login. It duplicates the newest `Login` row so the list can sort by it (Prisma can't sort by a related max).
- `UserRole` loses `supplier` and becomes `buyer | admin`. Staff status is just `supplierId`. The migration turns existing `supplier` users into `buyer` and keeps their `supplierId`.
- Backfill: none for logins. History and `lastLoginAt` start empty, shown as "never".

### Login (`apps/api` `POST /auth/otp/verify`)

- The request gets an optional `app` field (`buyer` default, `supplier`, `admin`). Existing clients keep working.
- The api only creates new accounts for `app: buyer`.
- `app: supplier` rejects accounts without a supplier link with 403 `NO_SUPPLIER`. `app: admin` rejects non-moderators with 403 `NOT_A_MODERATOR`. Rejected logins issue no token and record nothing, so the history only shows real access. The code still counts as used.
- `app: buyer` rejects moderators with 403 `NOT_A_BUYER`.
- On success: insert a `Login`, set `lastLoginAt`, return the token as today.
- Each web app sends its own `app` value. On those 403s, supplier-app and admin-app show their existing "no access" message on the login form instead of redirecting to `/no-access`.

### Permissions

- **api:** buyer routes keep `access: ["buyer"]`, which now covers staff.
  - The old supplier endpoints stay, because the mobile contract test (`apps/api/test/openapi.test.ts`) requires submit quote and order status change. These are `/me/products`, product create/update, submit quote and order status change. They check the supplier link instead of the role: 403 `NO_SUPPLIER` without one. Admin keeps access where it has it today.
  - Lists (`GET /orders`, `GET /rfqs`) show only the caller's own buyer data; admins still see all. A staff member shopping never sees their supplier's orders there.
  - Detail views (`GET /orders/{id}`, `GET /rfqs/{id}`, `GET /rfqs/{id}/quotes`) also allow the linked supplier, under today's supplier visibility rules, so the supplier-side write endpoints stay usable.
- **supplier-api:** routes switch from `access: ["supplier"]` to `"authenticated"` plus the existing `supplierIdOf` check (403 `NO_SUPPLIER`).
- **admin-api staff routes:** adding staff sets only `supplierId`, and removing clears it. Roles are untouched. Moderators can't be added (409 `USER_IS_ADMIN`, kept).
- **buyer site:** "signed in" means any signed-in user with role `buyer`. Behaviour is unchanged, but staff now qualify.

### admin-api

- `GET /users` returns, per user: `id, phone, name, role, createdAt, lastLoginAt, lastLoginApp, isBuyer, supplier {id,name} | null`.
  - Query: `phone, type (buyer|staff|moderator), supplierId, sort (registered|lastLogin), page, pageSize`.
  - `isBuyer` = has a buyer login, an order or a quote request.
- `GET /users/{id}` returns the same, plus `orderCount, rfqCount` and `logins` (newest 100).
- `PATCH /users/{id}` changes only `role` (`buyer | admin`).
  - Making a staff member a moderator returns 409 `USER_IS_STAFF`.
  - You can't change your own role (existing rule).
  - The supplier link is managed only through the Staff logins card.

### admin-app

- `/admin/users`: the list described above. Rows link to the user page. The inline role and supplier dropdowns go away.
- `/admin/users/[userId]`: header with phone, name and badges; buyer summary; staff link to the supplier page; "Make moderator / Remove moderator" button; login history table (date and time, app).
- Translations for en/ru/tj.

### Tests

- **api:** login records the app; `lastLoginAt` is set; supplier/admin logins are rejected for the wrong accounts; staff can place an order and see only their own orders.
- **admin-api:** list fields, filters and sort; detail with logins; role change rules.
- **supplier-api:** existing tests are updated to the role change.

## Left to the builder

- Exact column layout and badge styling, following the existing console UI.
- Wording of new strings.
- Whether the type filter and sort live in the existing FilterBar or as tabs.
