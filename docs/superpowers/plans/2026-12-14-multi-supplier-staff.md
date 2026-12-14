# Staff of Several Suppliers: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One user can be staff of several suppliers. supplier-app asks which supplier to work as when there are two or more, and lets them switch.

**Architecture:**
- `User.supplierId` is replaced by a `StaffMembership` table. `AuthUser.supplierIds` lists memberships.
- supplier-api scopes every request to the supplier in the `X-Supplier-Id` header, which must be a membership. With one membership the header is optional.
- supplier-app stores the chosen supplier in a cookie and sends it as that header.

**Tech Stack:** Prisma 6 / Postgres, Express 5 + `ApiRouter.route`, vitest + supertest, Next.js 16, openapi-fetch.

**Spec:** `docs/superpowers/specs/2026-12-14-multi-supplier-staff-design.md`

## Global Constraints

- **Error codes:**
  - 403 `NO_SUPPLIER`: no memberships.
  - 403 `NOT_STAFF_OF_SUPPLIER`: the requested supplier isn't one of yours.
  - 409 `SUPPLIER_REQUIRED`: supplier-api, two or more memberships and no header.
  - 422 `SUPPLIER_REQUIRED`: api body/query, two or more memberships and no `supplierId`.
  - 403 `OWN_SUPPLIER`: kept.
- **Names:** header `X-Supplier-Id`; supplier-app cookie `sb_supplier_id` (httpOnly, path `/`, 1 year).
- `AuthUser.supplierIds: string[]`, oldest membership first.
- A membership is checked on every request. Removing it takes effect immediately.
- New UI strings go in en, ru and tj.
- Tests: run per package with `npx vitest run` while dev servers run. Use `pnpm test` only when nothing holds the Prisma engine.

## Review Focus

1. **Stale cookie:** the cookie names a supplier the person was removed from. supplier-app clears it and goes to `/choose` (or `/no-access` with zero memberships), never a 500. Test in Task 5 (browser).
2. **Header for a supplier that doesn't exist or isn't theirs:** 403 `NOT_STAFF_OF_SUPPLIER`, never data. Test in Task 2.
3. **Staff of A and B who buys from A:** their own orders list as a buyer is unaffected, and they still can't review A or B. Test in Task 3.
4. **Moderator removes someone from one of two suppliers:** the other membership and the person's buyer history stay. Test in Task 4.
5. **One-membership users:** nothing changes for them. No choose page and no header needed. Test in Tasks 2 and 5.

---

### Task 1: Memberships replace the single supplier link

**Files:**
- `packages/db/prisma/schema.prisma`
- new migration `packages/db/prisma/migrations/20261215000000_staff_memberships/migration.sql`
- `packages/db/prisma/seed.ts`
- `packages/server/src/auth.ts`
- every `user.supplierId` use in `apps/api`, `apps/supplier-api` and `apps/admin-api` src and tests
- `apps/admin-app` and `apps/supplier-app` compile fixes

**Produces:**
- `model StaffMembership { id String @id @default(cuid()); userId; supplierId; createdAt; user/supplier relations onDelete: Cascade; @@unique([userId, supplierId]) }`.
- `User.memberships StaffMembership[]` and `Supplier.staff StaffMembership[]`.
- `AuthUser.supplierIds: string[]`.

- [ ] **Step 1: Schema and migration.**
  - Migration SQL order: create the table, copy the links with `INSERT INTO "StaffMembership" (id, "userId", "supplierId", "createdAt") SELECT 'sm_' || id, id, "supplierId", "createdAt" FROM "User" WHERE "supplierId" IS NOT NULL;`, then drop the `User.supplierId` foreign key, column and index.
  - Generate with `prisma migrate diff` against a shadow DB, and strip `"public".` qualifiers.
  - Apply with `migrate deploy`.
  - Expected: the dev DB keeps 4 staff memberships.
- [ ] **Step 2: Keep behavior for one membership.**
  - `authenticate` loads `memberships: { select: { supplierId }, orderBy: { createdAt: "asc" } }`.
  - Every former `user.supplierId` check uses `supplierIds`:
    - **api:** `requireSupplierId` returns `supplierIds[0]` when there is exactly one (multi handling in Task 3). Visibility uses `supplierIds.includes(order.supplierId)`. Reviews refuse when `supplierIds.includes(body.supplierId)`. Login `app: supplier` needs `supplierIds.length > 0`, or memberships counted.
    - **supplier-api:** `supplierIdOf` returns the only membership (header in Task 2).
    - **admin-api:** staff routes create and delete memberships. Users `supplier` becomes `suppliers[]`. `typeWhere.staff` is `{ memberships: { some: {} } }`, and the `supplierId` filter is `{ memberships: { some: { supplierId } } }`.
    - **api `User` schema:** `supplierIds: string[]`.
  - Test fixtures create memberships instead of `supplierId`.
- [ ] **Step 3: Verify.** Run all three API suites. Expected: they pass, with only fixture and field-name changes in assertions. `pnpm exec turbo run typecheck --only` passes after `pnpm api:types`. Rename `supplier` to `suppliers` in admin-app types and use `supplierIds` in supplier-app and admin-app.
- [ ] **Step 4: Commit.** `"Staff memberships replace the single supplier link"`

### Task 2: supplier-api works as the supplier in `X-Supplier-Id`

**Files:**
- `apps/supplier-api/src/supplier.ts`
- `apps/supplier-api/src/routes/*.ts`
- `apps/supplier-api/src/schemas.ts` (`Me`)
- `apps/supplier-api/test/supplier.test.ts`

**Produces:**
- `supplierIdOf(user: AuthUser, req: Request): string`.
- `Me = { user, supplier: SupplierProfile | null, suppliers: { id, name, status }[] }`.

- [ ] **Step 1: Failing tests.** Fixtures add a member of both the main supplier and `otherSupplierId`.

```ts
it("works as one supplier at a time when staff of several", async () => {
  const both = /* token for user with memberships in supplierId and otherSupplierId */;
  expect((await http().get("/v1/products").set(bearer(both)).expect(409)).body.code).toBe("SUPPLIER_REQUIRED");
  const me = await http().get("/v1/me").set(bearer(both)).expect(200);
  expect(me.body.supplier).toBeNull();
  expect(me.body.suppliers.map((s: { id: string }) => s.id)).toEqual([supplierId, otherSupplierId]);
  const asMain = await http().get("/v1/products").set(bearer(both)).set("X-Supplier-Id", supplierId).expect(200);
  const asOther = await http().get("/v1/products").set(bearer(both)).set("X-Supplier-Id", otherSupplierId).expect(200);
  // each list holds only that supplier's products
  const meAs = await http().get("/v1/me").set(bearer(both)).set("X-Supplier-Id", otherSupplierId).expect(200);
  expect(meAs.body.supplier.id).toBe(otherSupplierId);
});
it("refuses a supplier the user isn't staff of", async () => {
  const res = await http().get("/v1/products").set(bearer(staffToken)).set("X-Supplier-Id", otherSupplierId).expect(403);
  expect(res.body.code).toBe("NOT_STAFF_OF_SUPPLIER");
  await http().get("/v1/products").set(bearer(staffToken)).set("X-Supplier-Id", "nope").expect(403);
});
it("still works without the header for one supplier", /* existing staffToken calls unchanged */);
it("stops working for a supplier as soon as the membership is removed", /* delete membership, same header → 403 */);
```

- [ ] **Step 2: Run them.** `cd apps/supplier-api && npx vitest run`. Expected: they fail (409 isn't produced, and `suppliers` is missing).
- [ ] **Step 3: Implement.**
  - Pass `req` to `supplierIdOf`/`supplierOf` from each handler. The `ApiRouter` handler gets `req`, as in api's auth route.
  - Add an `X-Supplier-Id` header parameter to the OpenAPI docs, using the route `headers`/`request` support if `ApiRouter` has it. Otherwise document it in the app description and ledger a ruling.
  - Add 409 to `errors` on every route except `/me`.
- [ ] **Step 4: Run.** Expected: they pass.
- [ ] **Step 5: Commit.** `"supplier-api works as the supplier chosen in X-Supplier-Id"`

### Task 3: api supplier actions with several memberships

**Files:**
- `apps/api/src/supplier.ts`
- `apps/api/src/routes/{catalog,rfqs,orders}.ts`
- `apps/api/src/schemas.ts`
- `apps/api/test/*.test.ts`

**Produces:** `requireSupplierId(user: AuthUser, supplierId?: string): string`.

- [ ] **Step 1: Failing tests.** Make the staffA fixture also a member of supplierB.
  - `POST /products` without `supplierId` → 422 `SUPPLIER_REQUIRED`.
  - With `supplierId: supplierB` → 201, and `supplierId` is B.
  - With an unknown or non-member supplier → 403 `NOT_STAFF_OF_SUPPLIER`.
  - A quote with `supplierId` works for either supplier.
  - `PATCH /orders/{id}` works on an order of either supplier.
  - Reviewing A or B → 403 `OWN_SUPPLIER`.
  - `GET /orders` still lists only their own purchases.
- [ ] **Step 2: Run them.** Expected: they fail.
- [ ] **Step 3: Implement.**
  - Add optional `supplierId` to `ProductInput`, the quote body, and the `/me/products` query.
  - `PATCH /products/{id}` checks `supplierIds.includes(product.supplierId)`; `soldOrder` checks `supplierIds.includes(order.supplierId)`.
  - Add 422 to `errors` where `supplierId` is accepted.
- [ ] **Step 4: Run.** Expected: they pass, and the contract test passes.
- [ ] **Step 5: Commit.** `"Supplier actions in the api say which supplier they act for"`

### Task 4: admin-api staff of several suppliers

**Files:**
- `apps/admin-api/src/routes/{staff,users}.ts`
- `apps/admin-api/src/schemas.ts`
- `apps/admin-api/test/admin.test.ts`

- [ ] **Step 1: Failing tests.**
  - Adding a number to Mine and then to Other gives 201 both times (no `STAFF_OF_OTHER_SUPPLIER`).
  - `GET /users/{id}` returns `suppliers` with both, in membership order.
  - `?supplierId=Other` finds them.
  - `DELETE` from Mine leaves `suppliers` as `[Other]`, keeps the person a buyer, and keeps their login history.
  - Deleting again → 404.
- [ ] **Step 2: Run them.** Expected: they fail on the 409.
- [ ] **Step 3: Implement.** Remove the `STAFF_OF_OTHER_SUPPLIER` check. Adding upserts the user, then upserts the membership. The response still comes from `serializeUser` with `suppliers`.
- [ ] **Step 4: Run.** Expected: they pass.
- [ ] **Step 5: Commit.** `"Moderators can add one number as staff of several suppliers"`

### Task 5: supplier-app choose page and switcher

**Files:**
- `apps/supplier-app/src/lib/{api,session,actions,dictionaries}.ts`
- create `apps/supplier-app/src/app/choose/page.tsx`
- `apps/supplier-app/src/components/shell.tsx`
- `apps/supplier-app/src/app/(dashboard)/layout.tsx`

**Interfaces:**
- `getActiveSupplier(): Promise<string | undefined>` and `setActiveSupplier(id | null)` in `session.ts`.
- `supplierApi()` sends `X-Supplier-Id` when the cookie is set.
- `getViewer()` returns `{ status: "anonymous" | "no-access" | "choose", suppliers } | { status: "ok", user, supplier, suppliers }`:
  - `choose` when `supplier` is null;
  - on 403 `NOT_STAFF_OF_SUPPLIER`, clear the cookie and retry once without it.
- Actions: `chooseSupplier(form)` sets the cookie and redirects to `safeNext(next)`, or `/`.
- `logout` clears the cookie.

- [ ] **Step 1: Implement.**
  - `requireSupplier` redirects to `/choose?next=…` for `choose`.
  - After login, `verifyOtp` redirects to `/choose?next=…` when `session.user.supplierIds.length > 1`; otherwise it clears any old cookie and goes to `next`.
  - `/choose` lists the suppliers (name and status badge), with one form button per supplier.
  - The shell shows the active supplier's name. With `suppliers.length > 1` it adds a switch form: a select plus a button, or a list of buttons, which calls `chooseSupplier` with `next=/`.
  - Add dictionary keys (`choose.title`, `choose.subtitle`, `nav.switchSupplier`, …) in en/ru/tj.
- [ ] **Step 2: Verify.** `pnpm exec turbo run typecheck --only` and `next build` for supplier-app.
- [ ] **Step 3: Browser check.** Run the stack, with the api started separately (`OTP_RATE_LIMIT=1000`) and the rest via `turbo run dev --only`.
  - Link a test number to two suppliers through admin-api.
  - Log in: expect `/choose`. Pick A: the dashboard shows A's name and products. Switch to B: the products change.
  - Remove the B membership while B is active: the next page load lands on `/choose` or the dashboard for A, with no error.
  - A one-supplier number goes straight to `/`.
  - Take screenshots.
- [ ] **Step 4: Commit.** `"Choose a supplier after login and switch between suppliers"`

### Task 6: admin-app, docs, final check

**Files:**
- `apps/admin-app/src/components/user-badges.tsx`
- `apps/admin-app/src/app/admin/users/[userId]/page.tsx`
- `apps/admin-app/src/app/no-access/page.tsx`
- `README.md`, `docs/development.md`, `docs/api-integration.md`

- [ ] **Step 1: Admin pages.** One "Staff of X" badge per supplier, and the user page lists every supplier with links. Browser check on the two-supplier user.
- [ ] **Step 2: Docs.** Document memberships, the `X-Supplier-Id` header, the choose and switch flow, and the optional `supplierId` on api supplier actions.
- [ ] **Step 3: Full check.** With the servers stopped: `pnpm typecheck && pnpm test`, then `next build` for the three apps. Expected: all green.
- [ ] **Step 4: Commit.** `"Show every supplier a user works for; document staff of several suppliers"`
