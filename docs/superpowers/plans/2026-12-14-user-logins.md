# Users as Buyers and Supplier Staff, with Login History: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Moderators see every user's registration, login history per app, buyer status and supplier-staff link. One person can be both a buyer and supplier staff.

**Architecture:**
- `role` shrinks to `buyer | admin`. Staff status is `User.supplierId`.
- `POST /auth/otp/verify` takes an `app` tag. It refuses the wrong accounts per app and records a `Login` row plus `User.lastLoginAt`.
- admin-api exposes list and detail endpoints over this. admin-app renders a Users list and a user page.

**Tech Stack:** Prisma 6 / Postgres, Express 5 + `ApiRouter.route` (Zod, OpenAPI), vitest + supertest, Next.js 16 App Router, openapi-fetch clients.

**Spec:** `docs/superpowers/specs/2026-12-14-user-logins-design.md`

## Global Constraints

- `UserRole` = `buyer | admin`. `LoginApp` = `buyer | supplier | admin`.
- The verify body's `app` is optional and defaults to `buyer`.
- Error codes:
  - 403 `NO_SUPPLIER`: supplier login without a link, or supplier action without a link.
  - 403 `NOT_A_MODERATOR`: admin login by a non-admin.
  - 403 `NOT_A_BUYER`: buyer login by an admin.
  - 409 `USER_IS_ADMIN`: adding a moderator as staff (existing).
  - 409 `USER_IS_STAFF`: making staff a moderator.
  - 403 `SELF_DEMOTION` (existing).
- Rejected logins issue no token and write no `Login` row. The code is still consumed.
- Only `app: buyer` creates accounts. For an unknown phone, `supplier` returns `NO_SUPPLIER` and `admin` returns `NOT_A_MODERATOR`.
- `isBuyer` = has a `Login` with app `buyer`, or at least one order, or at least one RFQ.
- No IP or device is stored with logins.
- All new UI strings go in en, ru and tj dictionaries.
- Run tests with `pnpm test` (turbo, concurrency 1) and typecheck with `pnpm typecheck`.

## Review Focus

1. **Staff shopping on the buyer site:** `GET /orders` and `GET /rfqs` must return only orders and RFQs they placed as a buyer, never their supplier's. Test in Task 1.
2. **Moderator logging into the buyer site:** refused with `NOT_A_BUYER` and nothing recorded. An existing admin cookie session in `apps/app` must not offer checkout. Test in Task 2.
3. **Unknown phone on supplier-app or admin-app:** no account is created (`prisma.user.count()` unchanged). Test in Task 2.
4. **Sort by last login with never-logged-in users:** they sort last (`nulls: "last"`), and the page doesn't crash on `null`. Test in Task 3.
5. **Removing a staff link from someone who is also a buyer:** their orders and login history survive and they remain listed as a buyer. Test in Task 3.

---

### Task 1: Staff is a supplier link, not a role

**Files:**
- Modify: `packages/db/prisma/schema.prisma`, `packages/db/prisma/seed.ts`
- Create: `packages/db/prisma/migrations/20261214000000_user_logins/migration.sql`
- Modify: `apps/api/src/routes/{catalog,orders,rfqs}.ts`, `apps/api/src/schemas.ts`, `apps/api/src/serializers.ts`
- Create: `apps/api/src/supplier.ts`
- Modify: `apps/supplier-api/src/routes/*.ts` (access), `apps/supplier-api/src/app.ts` (description)
- Modify: `apps/admin-api/src/routes/staff.ts`, `apps/admin-api/src/schemas.ts` (`UserRole`)
- Test: `apps/api/test/helpers.ts`, `apps/api/test/*.test.ts`, `apps/supplier-api/test/supplier.test.ts`, `apps/admin-api/test/admin.test.ts`

**Interfaces:**
- Produces:
  - Prisma `enum UserRole { buyer admin }` and `enum LoginApp { buyer supplier admin }`.
  - `model Login { id String @id @default(cuid()); userId String; user User @relation(...onDelete: Cascade); app LoginApp; createdAt DateTime @default(now()); @@index([userId, createdAt]) }`.
  - `User.lastLoginAt DateTime?` and `User.logins Login[]`.
  - `apps/api/src/supplier.ts` exports `requireSupplierId(user: AuthUser): string`, which throws `forbidden(..., "NO_SUPPLIER")`.

- [ ] **Step 1: Update the schema and write the migration.** Run `pnpm --filter @stroybazaar/db exec dotenv -e ../../.env -- prisma migrate dev --create-only --name user_logins`, then put `UPDATE "User" SET "role" = 'buyer' WHERE "role" = 'supplier';` before the enum change in the generated SQL. Rename the folder to `20261214000000_user_logins` if needed. Apply with `pnpm db:migrate`.
  - Expected: the migration applies and `pnpm db:generate` succeeds.
- [ ] **Step 2: Update test fixtures to the new model.**
  - In `apps/api/test/helpers.ts`, staff users are created with `{ role: "buyer", supplierId }`, and likewise in supplier-api and admin-api tests.
  - The seed upserts `SUPPLIER_PHONE` with `role: "buyer"`.
- [ ] **Step 3: Write failing tests in `apps/api/test/rfq-orders.test.ts`.**

```ts
it("lets staff shop as themselves without seeing their supplier's orders", async () => {
  // staffA places an order for supplierB's rebar as a buyer
  const order = await http().post("/v1/orders").set(bearer(world.tokens.supplierA))
    .send({ items: [{ productId: world.rebar.id, quantity: 1 }], deliveryAddress: "Khujand" }).expect(201);
  const theirs = await http().post("/v1/orders").set(bearer(world.tokens.buyer))
    .send({ items: [{ productId: world.cement.id, quantity: 1 }], deliveryAddress: "Khujand" }).expect(201);
  const list = await http().get("/v1/orders").set(bearer(world.tokens.supplierA)).expect(200);
  expect(list.body.items.map((o: { id: string }) => o.id)).toEqual([order.body.id]); // not `theirs`
  await http().get(`/v1/orders/${theirs.body.id}`).set(bearer(world.tokens.supplierA)).expect(200); // linked supplier detail
});
it("refuses supplier actions without a supplier link", async () => {
  const rfq = /* buyer posts an RFQ, as existing tests do */;
  const res = await http().post(`/v1/rfqs/${rfq.id}/quotes`).set(bearer(world.tokens.otherBuyer)).send(/* quote body */).expect(403);
  expect(res.body.code).toBe("NO_SUPPLIER");
});
```

  Use the order body shape from the existing order tests. Existing tests that list RFQs or orders as supplier staff ("runs from posting to award") switch to detail endpoints or quote submission. They keep asserting the same visibility rules on details.
- [ ] **Step 4: Run them.** `pnpm --filter @stroybazaar/api test`. Expected: the new tests fail, because staff gets 403 on `POST /orders`.
- [ ] **Step 5: Implement.**
  - **api:**
    - Every `access: ["supplier"]` becomes `"authenticated"` plus `requireSupplierId(user)`.
    - `["supplier", "admin"]` becomes `"authenticated"` plus "admin, or `requireSupplierId`".
    - `GET /orders` and `GET /rfqs` filter by `buyerId: user.id` unless the user is an admin.
    - Detail visibility checks `user.supplierId` where they checked `role === "supplier"`.
    - Remove `"supplier"` from the user role in api `schemas.ts` and `serializers.ts`.
  - **supplier-api:** routes use `access: "authenticated"`. `supplierIdOf` already throws `NO_SUPPLIER`.
  - **admin-api `staff.ts`:**
    - Adding staff sets only `supplierId`. It still returns 409 `USER_IS_ADMIN` for admins and `STAFF_OF_OTHER_SUPPLIER` as before.
    - Removing staff sets `supplierId: null` and leaves `role` alone.
  - **admin-api `schemas.ts`:** `UserRole = z.enum(["buyer", "admin"])`.
- [ ] **Step 6: Run the whole suite.** `pnpm test && pnpm typecheck`. Expected: all pass.
  - Typecheck will flag web-app references to `role === "supplier"`. Fix the supplier-app redirect by sending linked users (`session.user.supplierId`) on and the rest to `/no-access`. Task 4 replaces this.
  - Remove the role/supplier dropdown branch in `admin-app` `updateUser` that references `"supplier"`. Task 5 rewrites this page.
- [ ] **Step 7: Commit.** `git commit -m "Make supplier staff a supplier link so staff can also buy"`

### Task 2: Record logins per app at `POST /auth/otp/verify`

**Files:**
- Modify: `apps/api/src/schemas.ts` (`OtpVerify`), `apps/api/src/routes/auth.ts`
- Test: `apps/api/test/auth-catalog.test.ts`, `apps/api/test/helpers.ts`

**Interfaces:**
- Consumes: the `Login` model and `lastLoginAt` from Task 1.
- Produces: `OtpVerify` gets `app: z.enum(["buyer","supplier","admin"]).default("buyer")`. The helper `login(phone, app = "buyer")`.

- [ ] **Step 1: Write failing tests.**

```ts
it("records each login with its app", async () => {
  await login("+992925550111");                       // buyer
  const user = await prisma.user.findUniqueOrThrow({ where: { phone: "+992925550111" }, include: { logins: true } });
  expect(user.logins.map((l) => l.app)).toEqual(["buyer"]);
  expect(user.lastLoginAt).not.toBeNull();
});
it("lets staff into the supplier app and refuses everyone else", async () => {
  await login(STAFF_A_PHONE, "supplier");             // 200, Login{app: supplier}
  const res = await verify("+992925550112", "supplier");  // unknown phone
  expect(res.status).toBe(403); expect(res.body.code).toBe("NO_SUPPLIER");
  expect(await prisma.user.count({ where: { phone: "+992925550112" } })).toBe(0);
});
it("keeps moderators and buyers in their own apps", async () => {
  const before = await prisma.login.count();
  expect((await verify(BUYER_PHONE, "admin")).body.code).toBe("NOT_A_MODERATOR");
  expect((await verify(ADMIN_PHONE, "buyer")).body.code).toBe("NOT_A_BUYER");
  expect(await prisma.login.count()).toBe(before);   // rejected logins record nothing
});
```

  `verify(phone, app)` is a new helper in `helpers.ts`. It requests a code, verifies it with `app`, and returns the raw supertest response.
- [ ] **Step 2: Run them.** `pnpm --filter @stroybazaar/api test`. Expected: they fail, because `logins` is empty.
- [ ] **Step 3: Implement in `auth.ts`.**
  - After consuming the code:
    - for `buyer`, upsert as today, then reject admins;
    - for `supplier` and `admin`, `findUnique` and reject with the codes from Global Constraints.
  - Then, in one `prisma.$transaction`, create a `Login` and set `lastLoginAt: new Date()`.
  - Include `app` in the `[auth] login` log line.
  - Update the route description.
- [ ] **Step 4: Run the tests.** Expected: the whole api suite passes.
- [ ] **Step 5: Commit.** `git commit -m "Record logins per app and keep each app to its own users"`

### Task 3: admin-api user list, user detail, role change

**Files:**
- Modify: `apps/admin-api/src/routes/users.ts`, `apps/admin-api/src/schemas.ts`
- Test: `apps/admin-api/test/admin.test.ts`

**Interfaces:**
- Consumes: the Task 1 models.
- Produces (OpenAPI names, used by Task 5):
  - `AdminUser`: `{ id, phone, name, role: UserRole, language, createdAt, lastLoginAt: DateTime|null, lastLoginApp: LoginApp|null, isBuyer: boolean, supplier: { id, name } | null }`.
  - `AdminUserDetail` = `AdminUser` + `{ orderCount: number, rfqCount: number, logins: { app: LoginApp, at: DateTime }[] }` (newest first, max 100).
  - `GET /users` query: `Page + { phone?, type?: "buyer"|"staff"|"moderator", supplierId?, sort?: "registered"|"lastLogin" (default "registered") }`.
  - `GET /users/{userId}` returns `AdminUserDetail`.
  - `PATCH /users/{userId}` body `{ role: UserRole }` returns `AdminUser`.
  - `serializeUser` is still exported; staff routes use it. Its input type now includes `supplier` and the latest login.

- [ ] **Step 1: Write failing tests.** Replace the old role/supplier PATCH test.

```ts
it("lists users with buyer and staff status and last login", async () => {
  // fixtures: buyer with a buyer Login, staff (supplierId) with a supplier Login + an order, admin, never-logged-in buyer
  const res = await get("/v1/users?sort=lastLogin");
  expect(res.body.items.at(-1).lastLoginAt).toBeNull();               // nulls last
  expect(find(res, staffId)).toMatchObject({ isBuyer: true, supplier: { id: supplierId, name: "Cement Yard" }, lastLoginApp: "supplier" });
  expect((await get(`/v1/users?type=staff`)).body.items.map(id)).toEqual([staffId]);
  expect((await get(`/v1/users?type=buyer`)).body.items.map(id)).toEqual(expect.arrayContaining([buyerId, staffId]));
  expect((await get(`/v1/users?type=moderator`)).body.items.map(id)).toEqual([adminId]);
  expect((await get(`/v1/users?supplierId=${supplierId}`)).body.total).toBe(1);
});
it("shows a user's login history and activity", async () => {
  const res = await get(`/v1/users/${staffId}`);
  expect(res.body).toMatchObject({ orderCount: 1, rfqCount: 0 });
  expect(res.body.logins[0]).toMatchObject({ app: "supplier" });
});
it("changes roles safely", async () => {
  expect((await patch(staffId, { role: "admin" })).status).toBe(409);   // USER_IS_STAFF
  expect((await patch(buyerId, { role: "admin" })).body.role).toBe("admin");
  expect((await patch(adminId /* self */, { role: "buyer" })).status).toBe(403);
});
it("keeps a removed staff member's buyer history", async () => {
  // DELETE /suppliers/{id}/staff/{staffId}, then GET /users/{staffId}
  // expect supplier: null, isBuyer: true, orderCount: 1, logins.length unchanged
});
```

- [ ] **Step 2: Run them.** `pnpm --filter @stroybazaar/admin-api test`. Expected: they fail.
- [ ] **Step 3: Implement.**
  - `type` maps to these filters:
    - `buyer`: `OR: [{ logins: { some: { app: "buyer" } } }, { orders: { some: {} } }, { rfqs: { some: {} } }]`;
    - `staff`: `supplierId: { not: null }`;
    - `moderator`: `role: "admin"`.
  - `sort=lastLogin` orders by `{ lastLoginAt: { sort: "desc", nulls: "last" } }`.
  - Include `supplier: { select: { id, name } }`, `logins: { take: 1, orderBy: { createdAt: "desc" } }` and `_count: { select: { orders, rfqs, logins: { where: { app: "buyer" } } } }`. `isBuyer` is any of these counts being greater than 0.
- [ ] **Step 4: Run the tests.** `pnpm --filter @stroybazaar/admin-api test`. Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -m "Admin users list with login history, buyer and staff status"`

### Task 4: Regenerate clients and tag logins in each web app

**Files:**
- Modify: `packages/api-client/src/generated/*` (via `pnpm api:types`)
- Modify: `apps/app/src/lib/actions.ts`, `apps/supplier-app/src/lib/actions.ts`, `apps/admin-app/src/lib/actions.ts`
- Modify: the `cart/page.tsx` signed-in check in `apps/app/src/app/cart/page.tsx` if it needs one (`viewer?.role === "buyer"` stays correct)
- Modify: dictionaries for any new login error text

**Interfaces:**
- Consumes: `OtpVerify.app` (Task 2) and the admin-api types (Task 3).

- [ ] **Step 1: Regenerate the clients.** Run `pnpm api:types`. Expected: the generated files change, and `pnpm typecheck` shows errors only in admin-app users pages and the actions.
- [ ] **Step 2: Send the app tag from each web app.**
  - The verify bodies send `app: "buyer"`, `"supplier"` and `"admin"` respectively.
  - On a 403 with `NO_SUPPLIER` or `NOT_A_MODERATOR`, supplier-app and admin-app return `{ step: "code", phone, error: t("noAccess.title") }`, or the existing no-access copy. They don't redirect.
  - After a successful supplier-app login, redirect to `safeNext(next)` unconditionally.
  - In admin-app, `homeFor` is unchanged.
  - The buyer app shows `NOT_A_BUYER` as a form error.
- [ ] **Step 3: Verify.** `pnpm typecheck` passes for app and supplier-app (admin-app users pages are Task 5). Then run api + app + supplier-app + admin-app locally and log in through each:
  - staff phone `+992900000001`: logs into supplier-app; logs into the buyer site and reaches checkout;
  - a random phone in supplier-app: error on the form;
  - admin `+992900000000` in the buyer site: error on the form.
- [ ] **Step 4: Commit.** `git commit -m "Tag logins with the app they come from"`

### Task 5: admin-app Users list and user page

**Files:**
- Modify: `apps/admin-app/src/app/admin/users/page.tsx`
- Create: `apps/admin-app/src/app/admin/users/[userId]/page.tsx`
- Modify: `apps/admin-app/src/lib/actions.ts` (`updateUser` becomes `setModerator(userId, makeModerator: boolean)`)
- Modify: `apps/admin-app/src/lib/dictionaries.ts`

**Interfaces:**
- Consumes: `GET /users`, `GET /users/{userId}` and `PATCH /users/{userId}` from Task 3, and `Admin["AdminUser"]`, `Admin["AdminUserDetail"]` and `Admin["LoginApp"]` from the client.

- [ ] **Step 1: Build the list page.**
  - Filters in the existing `FilterBar`: phone, type (`FilterSelect`: all/buyer/staff/moderator), supplier (`FilterSelect` of suppliers), sort (registered / last login).
  - Columns:
    - phone and name, linked to `/admin/users/{id}`;
    - registered (`date`);
    - last login (date and time plus the app label, or "never");
    - buyer (✓ or —);
    - staff of (supplier name linking to `/admin/suppliers/{id}`, or —);
    - a moderator badge.
  - `Pagination` keeps all query params.
- [ ] **Step 2: Build the user page.**
  - Header: phone, name and badges.
  - Cards: buyer (order and RFQ counts, linking to `/admin/orders?buyer…` only if such a filter exists, otherwise plain numbers); staff (supplier link, plus a note that links are managed on the supplier page).
  - A moderator toggle form (hidden for yourself); errors from `USER_IS_STAFF` show inline.
  - A login history table (date and time, app).
  - Use `notFound()` on a 404.
- [ ] **Step 3: Add the dictionary keys** in en/ru/tj. These cover type labels, app labels (`buyer site`, `supplier app`, `admin console`), "never", column headers and toggle labels. Remove unused keys from the old dropdown UI.
- [ ] **Step 4: Verify.** `pnpm typecheck && pnpm --filter @stroybazaar/admin-app build` passes. Run the admin app against the dev database after logging in through each app (Task 4 step 3). The list shows the staff user as buyer ✓ and Staff of Ghafurov Cement Yard with a supplier-app last login; the user page shows both logins; sort by last login puts never-logged-in users last. Take screenshots.
- [ ] **Step 5: Commit.** `git commit -m "Admin Users list and user page with login history"`

### Task 6: Docs and final check

**Files:**
- Modify: `README.md`, `docs/development.md`, `docs/api-integration.md` (login `app` field, role model, error codes)

- [ ] **Step 1: Update the docs.** Document the `app` field and its 403 codes, "staff = supplier link, staff can buy", and the Users page.
- [ ] **Step 2: Run the full check.** `pnpm typecheck && pnpm test`, then `next build` for app, admin-app and supplier-app. Expected: everything passes.
- [ ] **Step 3: Commit.** `git commit -m "Document login tracking and the staff model"`
