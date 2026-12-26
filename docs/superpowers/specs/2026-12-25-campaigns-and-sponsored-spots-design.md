# Supplier campaigns and sponsored spots

## Intent and why

StroyBazaar wants suppliers to **pay for visibility** and wants to **help them sell more**. The business model
already plans "featured listings: suppliers pay for top placement in a category" (docs/business-model.md §3).
This feature gives suppliers two tools that feed each other:

- **Discount campaigns** a supplier runs on their own products: free to create, and they give a buyer a reason
  to choose that supplier now.
- **Sponsored spots** on the buyer website (home page and catalog pages) that a supplier books for days, weeks
  or months to show a campaign or a product.

The admin decides who may use what (feature switches), sets the spots and their prices, and sees which spots
are booked most. **During launch there is no payment**: prices are set and shown, each booking records its
price, and no money changes hands — the booking flow has no payment step at all (owner's decision,
2026-12-25: payment is skipped, not mocked). This proves the spots work, and the recorded prices tell the
owner what to charge, before charging is built as a later project.

Success looks like: suppliers come back to book again; products in campaigns and spots get more orders; the
admin's timeline shows which spots fill up, which tells the owner what to charge.

## Goals

1. A supplier creates a discount campaign of one of four kinds: **percent off** chosen products, a **fixed
   sale price** per product, **spend-and-save** on their cart, or **buy X get Y free**.
2. Buyers see the deal (badge, crossed-out regular price, end date, a campaign page, cart savings), and
   checkout charges exactly what the cart showed.
3. The admin sets up **spots**, each with a day, week and month price and a number of places; a supplier
   **books a spot by themselves** for a length of time; there is no payment step during launch.
4. Sponsored content appears, always labelled, on the **home page** (campaign carousel, first places in a
   "Deals this week" row) and on **every category's pages** (category banner, pinned first places), only to
   buyers in the supplier's own cities.
5. The admin turns each capability **Off / On for chosen suppliers / On for all verified suppliers** and sets
   limits. A campaign goes live as soon as the supplier creates it: there is **no approval step** (the owner's
   decision, 2026-12-25: the switches and limits are enough).
6. The admin sees a **timeline of every spot by day** with the places taken; a supplier sees **views, clicks
   and orders** for each booking.

## Non-goals

- Charging for spots: no payment step (real or mock), amounts owed, invoices, "mark paid", balances or online
  payment. A booking records its price; charging is a later project.
- Campaigns and spots in the mobile apps, beyond the buyer app's prices, cart and checkout matching what
  checkout charges, and supplier-mobile showing the price-lock message.
- Different spot prices per city (one price list per spot, paid once per city).
- Supplier-uploaded banner images (banners are built from the campaign's text for now).
- Spots in search results or on supplier pages; pay-per-click; bidding.
- Promo codes typed by buyers; discounts paid by the platform; discounts on RFQ quotes.

## Anti-goals (a failure even if it works)

- A buyer charged a different price from the one the cart or product page showed them.
- A sponsored item that looks like an ordinary listing.
- An ad shown to a buyer whose city the supplier doesn't serve.
- One supplier filling every place of a spot.
- Commission worked out on the price before the discount.

## Constraints (how the system works today)

- Prices are computed on the server: `unitPriceFor` (apps/api/src/pricing.ts) takes the retail price or the
  best wholesale tier the quantity reaches. Order placement recomputes every line and stores `unitPrice`; the
  2% commission is `Order.total × rate`, accrued at receipt confirmation (apps/api/src/routes/orders.ts).
- Buyers pay suppliers directly (cash on delivery or bank transfer). One order = one supplier.
- The web cart lives in the browser (localStorage) with a price snapshot and a client-side tier estimate
  (apps/app/src/components/cart.tsx, cart-view.tsx); the buyer mobile app has its own cart and checkout.
- Buyer-facing text exists in en / ru / tj, Russian by default; supplier-entered names are localized like
  product names (supplier-app `Localized` inputs). Dates are Tajikistan time (Asia/Dushanbe).
- There are 9 cities (`City` enum); a supplier serves `Supplier.cities`; the buyer's city is a cookie, Dushanbe
  by default. Buyers see the products of every supplier that isn't suspended (`listedProductWhere`,
  packages/server/src/catalog/nodes.ts), pending ones included.
- The buyer mobile app works out cart prices itself (`getUnitPrice` in apps/mobile-app/src/utils/format.ts,
  summed by `CartScreen` and `CheckoutScreen`). It isn't published yet.
- Retail price and wholesale tiers can be edited at any time through supplier-api, from supplier-app and
  supplier-mobile.
- Admin settings are singleton rows (`AuthSettings`, `CatalogSettings`) edited on admin-app's Settings page.
- The catalog is category › group › subgroup (`CatalogNode`); buyer pages are `/catalog/[nodeId]`.
- Engineering rules: Prisma migrations with `migrate deploy` only (never `migrate dev`; it drops the raw-SQL
  GIN index `Product_specs_gin`); API tests share the `test` schema; TDD.

## Approaches

The structural choices, with the one taken:

1. **Where the discount maths lives.** *Chosen:* one server-side pricing function, used by product listings,
   a new cart-pricing endpoint and order placement. *Rejected:* each app working out discounts itself — the
   web cart, the mobile cart and checkout would drift apart, which is the first anti-goal.
2. **Feature switches.** *Chosen:* a small generic flag store (a capability key, its mode Off / Chosen / All,
   and the chosen suppliers), with the keys defined in code, because the owner asked for feature-flag-style
   options and later capabilities (RFQ lead fees, subscriptions) can reuse it. Numeric limits and the two
   yes/no settings live in a `PromotionSettings` singleton like the existing settings. *Rejected:* one column
   per capability on a settings row — no "chosen suppliers" without a second table per capability anyway.
3. **Delivery.** *Chosen:* three parts, each shippable on its own, in this order:
   1. switches + product deals (percent, fixed price) + the price lock + buyer display + cart pricing for the
      web and mobile carts + the checkout price check;
   2. cart deals (spend-and-save, buy X get Y), in both carts;
   3. spots, booking, the admin timeline and supplier results.
   Spots promote campaigns, so campaigns come first, and suppliers get something useful while spots are built.
   *Changed 2026-12-25 (owner):* spots are built second, before cart deals. Spots need only part 1; a
   spend-and-save campaign becomes eligible for the carousel once cart deals exist.
   *Rejected:* one large release — longest wait for anything usable, hardest to review.

## Design

### Feature switches (admin-app Settings › Promotion)

| Capability key | Turns on |
|---|---|
| `campaigns` | the Campaigns menu in supplier-app; required by every deal kind |
| `deal.percent` | percent-off campaigns |
| `deal.fixedPrice` | fixed sale price campaigns |
| `deal.spendSave` | spend-and-save campaigns |
| `deal.buyGet` | buy X get Y free campaigns |
| `spots` | the Spots menu and booking |

Each is **Off**, **Chosen suppliers** (the admin picks suppliers from a list) or **All verified suppliers**.
"All" means verified suppliers only, so sponsored content comes from checked suppliers; the admin can still
pick a pending supplier under "Chosen"; a suspended supplier never has access (my call). Default: all Off. A supplier without access doesn't see the menu, and the supplier API answers
`403 FEATURE_OFF`.

Turning a capability **off** acts at once, as a kill switch: that kind's campaigns stop applying to prices
and stop showing (the supplier sees "paused by admin"); bookings stop showing and keep their dates. Turning it
back on resumes them. Nothing is deleted.

`PromotionSettings` (singleton):

| Setting | Default | Meaning |
|---|---|---|
| `maxDiscountPercent` | 50 | No campaign may cut a price by more than this |

(The earlier `spotsFree` setting is dropped: with no payment there is nothing for it to switch. The
`campaignsNeedApproval` setting is dropped too, with the approval step.)

### Campaigns (supplier-app › Promotion › Campaigns)

A campaign has: the supplier; a **title** (localized, entered like product names); **one kind**; a **start
and end date** (whole days, inclusive, Tajikistan time; start today or later; at most 90 days long — my call);
and its rule:

| Kind | Rule | Example |
|---|---|---|
| Percent off | chosen products, one percent (1 – max) | −15% on 6 products |
| Fixed sale price | chosen products, a sale price each (above 0, below the regular price, within max %) | 69 TJS instead of 78 |
| Spend-and-save | a threshold and a percent (1 – max), on the supplier's whole cart | spend 5,000 TJS, get 5% off |
| Buy X get Y | chosen products, buy N get M free of the same product | buy 10 bags, get 1 free |

Only the supplier's own listed products can be chosen. **A product is in at most one running product-level
campaign** (percent, fixed price, buy-get) on any day: overlapping dates are refused. A supplier has **at most
one spend-and-save campaign** on any day.

**Prices are locked while a campaign counts on them** (my call): while a product is in a scheduled or running
percent, fixed-price or buy-get campaign, its retail price and wholesale tiers can't be edited (supplier-api
answers `409 IN_CAMPAIGN`, saying to end the campaign first; supplier-app and supplier-mobile show that
message). This stops a supplier raising the regular price to show a bigger crossed-out discount, or lowering
it past the max-% limit. Accepted risk: raising a price shortly before creating the campaign; with no approval step
nothing checks that, and the max-% limit only bounds the cut from the raised price. The admin can switch a
supplier's deals off, which pauses its campaigns at once. Spend-and-save locks nothing.

**Lifecycle:** draft → scheduled → running → ended, live from the moment the supplier creates it. A supplier
can cancel a scheduled campaign or end a running one early; the rule and products are fixed once it is created (a change is a new campaign — my call, so a price
never changes under a buyer mid-cart from an edit). "Paused by admin" follows the switches above.

### Pricing (one function, server-side)

For a supplier's cart (product, quantity pairs) on a given day, the function returns each line's regular unit
price, the unit price charged, the campaign that set it, free units, the cart deal and the total saved:

1. **Base:** `unitPriceFor(product, quantity)` as today — retail, or the best wholesale tier reached.
2. **Product deal** (only a running, not-paused campaign):
   - percent: base × (1 − p);
   - fixed price: the lower of base and the sale price (a tier already below the sale price wins);
   - buy-get: price stays base; for every full N units, M units of the same product are added at 0
     (whole units only; a quantity of 10.5 with "buy 10 get 1" gives 1 free).
3. **Cart deal:** if the lines' subtotal (after step 2, free units excluded) reaches a running spend-and-save
   threshold, that percent comes off the subtotal as one discount amount.
4. Money is rounded half-up to 2 decimals per line and for the discount, as today.

**Orders** store, per line, the regular unit price, the charged unit price, the campaign, and whether it is a
free line; per order, the cart discount and its campaign. `Order.total` is what the buyer pays, so commission
(total × rate) follows the discount. Order placement calls the same function.

**Cart pricing endpoint** (buyer API, no sign-in needed): takes the cart's lines and city, returns the result
above. The web cart calls it to show exact prices, free units, the cart deal, "spend 1,200 TJS more for 5% off"
and the total saved. **The buyer mobile app's cart and checkout call it too**, replacing their own tier sums
(my call: it is the only way the mobile app keeps the first anti-goal; delivered with parts 1 and 2).

**No silent price changes at checkout** (my call): the order request carries the total the buyer was shown.
If the server's total differs (a campaign ended at midnight or early, an admin paused it, a price or tier
changed), the order is refused with `409 PRICES_CHANGED` and the new pricing; the cart shows the new prices
and the buyer places the order again. Web and mobile checkout both handle it.

**Product payloads** (listing, product page, buyer API) gain the running deal and the price after a product
deal for one unit, so every product card shows the price a one-unit line costs.

### Buyer website

- Product cards and pages: a badge (−15% / sale price / "Buy 10, get 1 free"), the regular price crossed out,
  and the deal's end date.
- A **campaign page** (`/deals/[id]`): title, supplier, dates, rule, and its products as cards.
- Cart: per line, regular and charged price; free units as their own line; the cart deal and how far to it;
  the total saved.

### Spots

**Placements** are built into the site; the admin creates **spots** on them:

| Placement | Where | Shows | Default places |
|---|---|---|---|
| Home carousel | top of the home page, rotating | a campaign | 4 (plus the site's own slide, always first) |
| Home deals row | first places in "Deals this week" | a product in a running campaign | 2 |
| Category banner | under the title of a category's pages, rotating | a campaign | 2 |
| Category first places | first places in a category's product lists | any listed product | 2 |

A spot is a placement (plus the category, for category placements), its **number of places in each city**,
its **day, week and month prices** (TJS, paid once per city booked) and an on/off. **Places are counted per
city** (owner's decision): the home carousel has 4 slides in Dushanbe and 4 more in Khujand, so suppliers in
one city never crowd out another city's buyers. There is one spot per category per category placement, so
Building materials can cost more than Paint. A category spot also shows on that category's groups' and
subgroups' pages.

"**Deals this week**" lists products of running campaigns that the buyer's city can buy: booked products in
the first places, then the rest, soonest-ending first (my call).

**Showing rules:**
- Always labelled ("Sponsored" / "Реклама"; the Tajik word to be chosen in review).
- Only to buyers in a city the booking covers and the supplier still serves (if a supplier drops a city
  later, the booking stops showing there — my call); only while the campaign runs and the product is listed.
  A booking that can't show stays booked (the place remains the supplier's) and is simply hidden.
- A pinned product appears only on pages where it would be listed anyway (that node, the buyer's filters and
  search), moved to the top and not repeated below.
- A banner is built from the campaign's title, rule and supplier name, and links to the campaign page.

### Booking (supplier-app › Promotion › Spots)

The flow shown in the mockup:
1. **Spot and cities:** each spot with its prices and how busy the next 30 days are; the supplier ticks the
   cities to show in, from the cities they serve (all of them ticked to start).
2. **What to show** (my calls on what qualifies):
   - home carousel: one of the supplier's campaigns whose dates cover the booking, of any kind,
     spend-and-save included;
   - category banner: such a campaign with at least one product in that category, so a plumbing campaign
     can't top Building materials (spend-and-save campaigns have no products, so they go in the carousel only);
   - home deals row: a product in such a campaign;
   - category first places: any listed product of theirs in that category.
3. **How long:** days, weeks (7 days) or months (30 days — my call) from a start date, on a calendar marking
   each day free, partly booked or full; with several cities ticked, a day shows its fullest city.
4. **Summary and Book:** the dates, the cities, and the price (unit price × count × cities) — with
   "Free during launch (regular price 220 TJS: 110 × 2 cities)". **Book** confirms the booking at once: there
   is no payment step.

**Rules:** start from tomorrow up to 3 months ahead; in every ticked city, every day in the range must have a
free place; a supplier holds at most one place of a spot per city on any day. Places are checked and taken
in one transaction, so two suppliers can't take the last place together. A booking records its **price** (what
it would cost: unit price × count × cities, at booking time); nothing is owed. A supplier can cancel a booking until it starts; the
admin can cancel any booking with a reason the supplier sees.

**My bookings** lists each booking with its status and **results**:
- **Views:** times buyers were shown it.
- **Clicks:** times buyers followed it.
- **Orders:** orders placed while it ran that include the promoted product or the campaign's products —
  labelled honestly as "orders of these products while the spot ran", not as orders caused by the spot.

Views and clicks are kept as daily counts per booking, not one row per view.

### Admin

- **Settings › Promotion:** the six switches with their supplier pickers, and the setting above.
- **Campaigns:** every campaign with filters (supplier, kind, status, dates). There is no approval queue.
- **Spots:** create and edit spots (placement, category, places, prices, on/off).
- **Timeline:** every spot by day for one city at a time (a city picker, Dushanbe first; default the next
  30 days, movable), each cell showing places taken of places, coloured free / partly booked / full; clicking a cell lists its bookings (supplier, what it shows,
  dates, price) with a cancel action.
- A supplier's admin page shows which capabilities they have.

### Rough data (exact schema left to the builder)

`FeatureFlag` (key, mode) and its chosen suppliers; `PromotionSettings`; `Campaign` and its products (with a
sale price, or N and M, per product where the kind needs it); `Spot`; `Booking` with the cities it covers
(places are taken per spot, city and day); daily booking counts;
new fields on `Order` and `OrderLine` for the regular price, campaign, free line and cart discount.

## Left to the builder

The exact schema, API routes and payloads; component structure; how views are counted and de-duplicated
(prefetches and bots inflate them — keep it simple and say so); carousel timing; the Russian and Tajik
wording (the owner reviews it); test layout.
