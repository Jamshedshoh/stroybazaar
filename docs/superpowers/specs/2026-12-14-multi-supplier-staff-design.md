# Staff of several suppliers

## Why

One person can work for more than one supplier, for example a manager of two yards or a sales agent for several shops. Today an account links to exactly one supplier (`User.supplierId`).

## Decided with the user

- **Login to supplier-app:**
  - linked to no supplier: refused (403 `NO_SUPPLIER`, as today);
  - linked to one: straight to the dashboard;
  - linked to two or more: after the code, a **Choose a supplier** page.
- **Switching:** the dashboard has a switcher for people with two or more suppliers. Each supplier's work stays separate. There is no combined view.

## Goals

- A user can be staff of any number of suppliers.
- supplier-app always works as exactly one chosen supplier, and the person can switch.
- Moderators add and remove staff per supplier, as today, without the "staff of another supplier" refusal. The Users list and user page show every supplier a person works for.

## Non-goals

- Permission levels per supplier (owner, staff).
- A combined dashboard across suppliers.
- Recording the chosen supplier in the login history.

## Anti-goals

- Data from one supplier showing while working as another.
- Someone acting for a supplier after being removed from it. Membership is checked on every request.

## Approaches considered

- **A. Active supplier sent with every request (chosen).** supplier-app keeps the chosen supplier in a cookie and sends it as an `X-Supplier-Id` header. supplier-api checks membership on each request. This is stateless and switching is instant.
- **B. A token bound to one supplier.** Switching would need a new token, which means more moving parts for the same result.
- **C. The supplier id in every supplier-api path** (`/suppliers/{id}/products`). Every route and client call would change, and it doesn't make the security any better.

## Design

### Data

- New `StaffMembership { userId, supplierId, createdAt }`, unique on `(userId, supplierId)`, cascading on user and supplier delete.
- `User.supplierId` is dropped. The migration copies every existing link into a membership first.

### Auth (`packages/server`)

- `AuthUser.supplierId: string | null` becomes `supplierIds: string[]`, loaded from memberships on every request (oldest first).

### supplier-api

- `supplierIdOf(user, req)` returns the active supplier:
  - the `X-Supplier-Id` header if it is one of `user.supplierIds` (otherwise 403 `NOT_STAFF_OF_SUPPLIER`);
  - with no header, the only membership when there is exactly one;
  - with no header and two or more memberships: 409 `SUPPLIER_REQUIRED`;
  - with no memberships: 403 `NO_SUPPLIER`.
- `GET /me` returns the user, the active `supplier`, and `suppliers` (all memberships: id, name, status). `GET /me` itself needs no header: with two or more memberships and none chosen, `supplier` is `null`.
- Every other route is scoped to the active supplier, as before. The header is documented in OpenAPI.

### supplier-app

- A cookie `sb_supplier_id` holds the chosen supplier. The supplier-api client sends it as `X-Supplier-Id`.
- After login:
  - one supplier: dashboard;
  - two or more: `/choose`.
- `/choose` lists the person's suppliers with their status. Picking one sets the cookie and goes to the `next` page or the dashboard.
- `requireSupplier` redirects to `/choose` when no supplier is active, or when the cookie names a supplier the person no longer belongs to (and clears it).
- The shell shows the active supplier's name. With two or more memberships it shows a switcher (a select or links). Switching sets the cookie and goes to `/`.
- Logging out clears the cookie.
- New strings in en/ru/tj.

### api (old supplier actions, kept for the mobile contract)

- `requireSupplierId(user, supplierId?)`:
  - an explicit id must be a membership (403 `NOT_STAFF_OF_SUPPLIER`);
  - with no id, the only membership;
  - with no id and two or more memberships: 422 `SUPPLIER_REQUIRED`;
  - with no memberships: 403 `NO_SUPPLIER`.
- Routes:
  - `POST /products` and `POST /rfqs/{id}/quotes` take an optional `supplierId` in the body.
  - `GET /me/products` takes an optional `supplierId` query.
  - `PATCH /products/{id}` and `PATCH /orders/{id}` use the product's or order's own supplier, and check membership.
- Order and RFQ visibility checks whether the order's supplier is in `supplierIds`.
- Reviews: refuse when `body.supplierId` is in `supplierIds` (`OWN_SUPPLIER`).
- `User` in the api returns `supplierIds: string[]` instead of `supplierId`.
- Login with `app: supplier` needs at least one membership.

### admin-api

- `POST /suppliers/{id}/staff` adds a membership. It no longer returns `STAFF_OF_OTHER_SUPPLIER`, and adding one that already exists does nothing.
- `DELETE /suppliers/{id}/staff/{userId}` deletes that membership (404 if none).
- `GET /suppliers/{id}/staff` lists members.
- `AdminUser.supplier` becomes `suppliers: {id, name}[]`, and `supplierId` is dropped.
- The `type=staff` filter means any membership. `supplierId` filters on membership.

### admin-app

- Users list and user page show one "Staff of …" badge or link per supplier.
- `no-access` page: `supplierIds.length > 0`.

### Tests

- **supplier-api:**
  - one membership works without the header;
  - two memberships without a header get 409;
  - the header scopes products, RFQs and orders to that supplier, with nothing leaking from the other;
  - a header for a supplier the person isn't staff of gets 403;
  - removing a membership takes effect at once.
- **api:**
  - staff of two suppliers must pass `supplierId` to create a product or quote, and can't use one they aren't a member of;
  - order status works for orders of either supplier;
  - a review of either own supplier is refused.
- **admin-api:**
  - one number can be added to two suppliers;
  - removing it from one leaves the other;
  - the user list shows both.
- **Browser:**
  - a one-supplier login goes straight in;
  - a two-supplier login shows the choose page; switching changes the dashboard's data.

## Left to the builder

- The switcher's look and placement in the sidebar.
- The wording of the new strings.
