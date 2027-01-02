# Driver App and Live Map Implementation Plan (tracking, part 2, steps 1 and 2)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** A driver works from a phone app that shares their position, and the next order's buyer sees the truck on a map.

**Architecture:** `tracker-api` keeps one `Position` row per order and decides who sees it. `apps/driver-mobile` (Expo 58) talks to auth-, delivery- and tracker-api. The buyers' website draws the map with MapLibre. OSRM runs as a private container.

**Spec:** `docs/superpowers/specs/2027-01-02-driver-app-design.md`, on top of `2027-01-02-tracker-design.md`.

## Global Constraints

- Work in the worktree; never touch the owner's running `pnpm dev` or its database. Commit locally; push and deploy only when asked.
- Lock order: `Order`, then `Tracking`, then `Position`. Positions are never logged.
- A position is accepted only from the proved phone of the driver whose next, tracked order is on the way: at most 5 minutes old, at most 500 m inaccurate, newer than the stored one.
- Buyers see a position only while their order is next; grey after 5 minutes, gone after 30.
- Road time = OSRM × 1.3, from a position no older than 5 minutes, at most once a minute per order, 1 second at most, else the driver's time.
- Steps, times and every page work without position, map, OSRM or `tracker-api`.
- All texts in Tajik, Russian and English. No "always allow location" permission.

## Review Focus

- Position and "Delivered" at the same moment: no row comes back. (Task 1)
- The order stops being next, changes driver, or tracking goes off while the phone keeps sending. (Task 1)
- Phone offline for a while, or its clock is wrong: an old position is never shown as current. (Tasks 1, 5)
- Permission refused or withdrawn in the middle; signed out while sharing. (Task 5)
- OpenFreeMap or OSRM down. (Tasks 2, 3)

---

### Task 1: Positions in `tracker-api`
**Files:** schema + migration `20270107090000_positions`; `packages/server/src/{tracking,delivery}.ts`; `apps/tracker-api/src/{positions,orders,schemas,notices}.ts`, `routes/{driver,buyer,supplier}.ts`; `apps/delivery-api/src/routes/{buyer,supplier-orders}.ts`; tests.
**Produces:** `model Position { orderId @id, lat, lng, accuracy Float, at DateTime }`; `Tracking.placeLat/placeLng`; `endTracking(tx, where)` in `@stroybazaar/server`; `POST /driver/position {lat,lng,accuracy,secondsAgo}` → `{share: boolean}`; `DELETE /driver/position`; `Tracking.position {lat,lng,at,old}|null`, `Tracking.place {lat,lng}|null`; `DriverTracking.place`.
- [ ] Tests: accepted and replaced; refused old, inaccurate, older than stored, not proved, not next, not tracked, not on the way (`share:false`); only the next order's buyer and supplier see it; moving "next" deletes it; gone after delivered, received, cancelled, other driver, tracking off, sharing off; not resurrected by a simultaneous delivery; sweep after 30 minutes.

### Task 2: The marked place and road time
**Files:** `apps/tracker-api/src/{road,arrival}.ts`, buyer and driver routes, tests.
**Produces:** `PUT`/`DELETE /buyer/orders/{id}/place`; `POST /driver/orders/{id}/road-time {lat,lng}` → `{minutes|null}`; `arrival.by: "road"`; env `OSRM_URL`.
- [ ] Tests: ×1.3 and rounding; road before driver's time; stale position → driver's time; at most one call a minute; slow, missing and nonsense answers; the pin is hidden from the driver a day after delivery and refused outside Tajikistan's bounds.

### Task 3: The buyers' website and the supplier's view
**Files:** `apps/app/src/components/{order-tracking,order-map}.tsx`, `lib/{api,actions,config}.ts`, `apps/supplier-app/src/components/tracking-card.tsx`, `apps/supplier-mobile/src/components/TrackingCard.tsx`, `packages/shared/src/{places,tracking-texts}.ts`.
- [ ] Map with truck, pin and credit line; "Mark the place", "I'm here now", save, remove; 15 s refresh; text only when the map fails; suppliers get the position's age and a link.

### Task 4: The app: signing in and orders
**Files:** `apps/driver-mobile/` from `supplier-mobile`'s foundations, Expo 58.
- [ ] Sign in, prove the number, orders, order, steps, time, next, call, open in maps, profile, languages; orders readable offline; tests of the API client and the time form.

### Task 5: The app: sharing
**Files:** `apps/driver-mobile/src/sharing/{rules,share,task}.ts`, explanation screen, banner.
**Produces:** `shouldShare(...)`, `nextToSend(...)` as pure functions.
- [ ] Tests: starts only when agreed, tracked, next and on the way; 15 s moving, 60 s standing; only the newest kept offline; stops on `share:false`, 401, Stop, sign-out.

### Task 6: Android build and a simulated drive
- [ ] Debug APK builds here; the walk from the design's "Tests" on the emulator, with a locked screen, cut connection, refused permission and `tracker-api` stopped.

### Task 7: Privacy, account deletion, deployment, docs
**Files:** `apps/app/src/app/{privacy,delete-account}/page.tsx`, `deploy/{compose.prod.yaml,README.md,osrm/prepare.sh}`, `docs/`, store texts in `docs/store/driver-app.md`.
- [ ] Privacy draft marked as a draft in the docs, not linked from the site until approved.

### Task 8: Everything together
- [ ] Every suite, types, builds; one fresh review; one pass of fixes, each with a test that failed first.

## Changed after the review

- The answer about sharing belongs to a phone number: another driver on the same phone is asked again.
- Location turned off, or only an approximate place allowed, is said on screen; sharing starts by itself once it is put right.
- Stop waits for a position on its way and deletes after it; a delete that failed is tried again while the app is open.
- The suggested drive time before leaving is asked for only when the driver agreed to share.
- The road service writes no log: its addresses contain the truck's place and the building site.
- A wrong clock on the phone is corrected from the fixes themselves.
- "Delivered" asks in a dialog, so a double tap cannot confirm it.
