# Who brings the order (delivery part 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans, inline. Steps use checkbox syntax.

**Goal:** At checkout the buyer picks "Supplier delivers", "I'll choose a driver" or "I'll pick it up", and whoever arranges
the transport chooses and pays the driver.

**Architecture:** `Order.way` carries the choice; a `Load` says who arranged it. Shared rules live in
`packages/server/src/delivery.ts`; everything new beyond placing an order is in delivery-api, which already sends messages.

**Spec:** `docs/superpowers/specs/2026-12-31-delivery-choice-design.md`

## Global Constraints

- `way` left out means `supplier`; orders and app versions of today work unchanged. No new `OrderStatus`.
- Whoever chooses the driver pays. Drivers never collect money for the goods.
- Lock order: order, load, driver. Every rule is checked again after the lock.
- All texts in tj, ru, en; Tajik dates and numbers rendered on the server.

## Data (migration `20261231100000_delivery_choice`, add-only)

- `enum DeliveryWay { supplier buyer_driver pickup }`
- `Supplier.ways DeliveryWay[] @default([supplier])`
- `SupplierPickup(supplierId, city, address, area, note?)`, key `(supplierId, city)`
- `OwnDriver(id, supplierId, name, phone, vehicle, plate)`
- `Order.way`, `Order.pickupAddress?`, `Order.pickupNote?` (copied when ordered), `Order.pickupReadyAt?`, `Order.ownDriver Json?` (a copy)
- `Handover(orderId key, weightKg, pickupAddress, pickupArea, readyAt, note?)`
- `Load.arrangedBy RaterKind @default(supplier)`; `LoadEventKind` gains `buyer_dropped`

## Interfaces

`packages/server/src/delivery.ts`:
- `offeredWays(suppliers, city): Promise<Map<supplierId, { ways: DeliveryWay[]; pickup: {address, area, note} | null; prices: {size, price}[] }>>`
- `nextStepOf(order: { way, status }): "confirmed" | "out_for_delivery" | "delivered" | null`
- `moveOrderByHand(orderId, from, to, actorId)` refuses what `nextStepOf` doesn't allow after the lock.

api: `GET /delivery-ways?supplierIds=&city=`; `POST /orders` takes `way`, address optional for pickup (422 `ADDRESS_REQUIRED`,
`WAY_NOT_OFFERED`); `Order` gains `way`, `pickup {address, note, readyAt} | null`, `ownDriver | null`. supplier-api `Order` the same plus `needsHandover`.

delivery-api, supplier: `GET|PUT /supplier/delivery-settings`, `GET|POST /supplier/own-drivers`, `PUT|DELETE /supplier/own-drivers/{id}`,
`PUT /supplier/orders/{id}/own-driver {ownDriverId | null}`, `PUT /supplier/orders/{id}/handover`, `POST /supplier/orders/{id}/ready`,
`POST /supplier/orders/{id}/take-over {deliveryAddress?}`.
delivery-api, buyer: `POST /buyer/orders/{id}/way`, `GET /buyer/orders/{id}/arrangement`, `POST /buyer/orders/{id}/loads {sizeId, dropoffArea}`,
`POST /buyer/loads/{id}/choose|drop|cancel`.

## Review Focus

- An app that doesn't know `way`, ordering from a supplier who switched "Supplier delivers" off: a clear refusal.
- Supplier taking over in the moment the buyer chooses a driver: one result, the driver told if dropped.
- A supplier acting on a buyer's load, or a buyer on a supplier's: refused.
- A supplier leaving a city or deleting a pickup address after orders were placed: those orders keep their address.
- An own driver edited or deleted after being sent: past orders unchanged.

## Tasks

- [x] 1. Migration, shared rules, `GET /delivery-ways`, `POST /orders`, supplier and moderator steps. Tests: `apps/api/test/delivery-ways.test.ts`, `apps/supplier-api/test/delivery-ways.test.ts`
- [x] 2. delivery-api supplier side. Test: `apps/delivery-api/test/supplier-ways.test.ts`
- [x] 3. delivery-api buyer side, who pays, buyer pushes. Test: `apps/delivery-api/test/buyer-arranges.test.ts`
- [x] 4. API types; supplier website: settings (ways, pickup addresses, own drivers), order card
- [x] 5. Buyer website: checkout, order page, choosing
- [x] 6. Driver website (who pays), admin order and load pages, assistant
- [x] 7. Buyer and supplier phone apps
- [x] 8. Docs; every suite, type check and build; browser run of each way in three languages
