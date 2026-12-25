# Empty catalog branches setting, and demo data across the catalog

A small change on top of the product catalog (`2026-12-24-product-catalog-design.md`).

## Why

With few suppliers, the rule "hide branches with nothing listed in the buyer's city" hides almost
the whole catalog: with the seed's five products a Dushanbe buyer sees one path (Floors › Tile).
The owner wants to decide this from admin-app, starting with everything shown, and wants local
demo data that fills the catalog so it can be tried out.

## Decided with the owner

- **An admin switch, "Show empty catalog branches"**, in admin-app. **On (the default):** buyers
  see every department, category, group and product type, empty ones with a count of 0. **Off:**
  branches with nothing listed in the buyer's city are hidden, as before. A binary switch, as the
  owner asked ("toggle", "show everything"); the middle option (always show the top two levels)
  was offered and not taken.
- **Demo data:** about 30 more demo products, in all 7 categories (the only ones the catalog has:
  batches 2–5 are not written), covering at least 10 groups, from new demo suppliers in both
  regions (Dushanbe and Khujand) so each city shows every category. Real product types, units
  and complete specs, so filters have values.

## Goals, non-goals, anti-goals

- Goal: the switch applies everywhere buyers browse: the website, the buyer app and the home
  screen, through the API.
- Goal: an empty level reads as empty, not as a failed search: "No offers in your city yet."
- Non-goal: per-city or per-level settings; writing new categories (batches 2–5).
- Anti-goal: an admin-hidden node (`hidden`) showing because the switch is on. The switch is about
  empty branches only.
- Anti-goal: demo data reaching production by a deploy or a re-run seed.

## Approaches considered

1. **Binary switch (taken).** Hide empty / show everything. What the owner asked for.
2. Three-way setting adding "always show departments and categories". Offered; the owner chose
   "show everything".
3. No setting, change the rule in code. Rejected: the owner wants to control it.

## Design (calls left to the builder are marked)

- A one-row settings table like `AuthSettings`: `CatalogSettings { id 1, showEmptyBranches
  Boolean @default(true), updatedAt, updatedById }`. A missing row means the default (on).
- `admin-api`: `GET /settings/catalog` and `PUT /settings/catalog { showEmptyBranches }`,
  admin only, like `/settings/auth`.
- The buyer filter lives in one place (`childrenOf` for buyers, and `/catalog/home`); both read
  the setting. Counts stay city-aware either way.
- admin-app: the switch sits on the existing Settings page, beside the sign-in switches
  (builder's call on the exact layout).
- Website and buyer app: an unfiltered level with no products says "No offers in your city yet."
  (en/ru/tj); node cards show their 0 count as that state rather than "0 results" (builder's call
  on wording within that meaning).
- Demo data lives in `packages/db` as an idempotent `addDemoData(prisma)` that adds each demo
  supplier with its products only when no supplier of that name exists. The seed calls it only in
  its "empty database" branch, so a re-run seed in production adds nothing; `pnpm db:demo` adds it
  to an existing database on purpose (used now for the owner's local database).

## Added during the build: the owner's category list (same day)

The owner pasted the source store's full department list with each category's subcategories (the
brief named categories only) and chose, when asked:

- **Write all 18 Home Improvement categories the catalog lacks**, as the batches the change log
  already planned: **batch 2** Bath, Kitchen, Doors & Windows, Hardware, Heating & Cooling,
  Lighting & Ceiling Fans; **batch 5** Appliances, Blinds & Window Coverings, Christmas, Cleaning,
  Décor & Furniture, Lawn & Garden, Outdoor Living & Patio, Outdoor Power Equipment, Sheds &
  Outdoor Structures, Storage & Organization, Smart Home, Snow & Ice Removal.
- **Add the subcategories the 7 live categories lack** (about 15: scaffolding, millwork,
  ventilation & ductwork, shims, pressure-treated lumber, stair parts, garage and hybrid flooring,
  solar power, fire safety, home security, wet/dry vacuums, work apparel & safety gear,
  irrigation, craft paint), added only: nothing live moves or is renamed. They ship with batch 2.
- As with batch 1, the owner reviews the generated `docs/catalog` pages and approves each batch in
  `manifest.yaml` before it is imported anywhere.

Calls left to the builder, made as follows:

- Store-navigation entries are not categories and are dropped: "Shop All", promotions and deals,
  gift cards, design services and estimators, FAQs, "Lighting by Room", "Bathroom Collection".
- A subcategory listed under several categories (Decking, Fencing & Gates, Ceiling Fans, Water
  Heaters, Generators…) lives in one place; the others get a shortcut, as in batch 1. A shortcut
  only points at the same or an earlier batch, so batch 5 needs batch 2 approved with or before it.
- Hardware (batch 2) owns the everyday fasteners (screws, nails, anchors, bolts, nuts, washers):
  builders buy them now, and batch 3's Fastening & Joining is not written. Batch 3 keeps the
  industrial-only fasteners and points at Hardware's. This changes the change log's plan, which
  is updated.
- An entry added to a live category carries its own `batch`, so a category file can grow in a
  later batch without the additions going live before approval.
- Demo data covers every category in both regions. Products whose type is not imported yet are
  skipped and added by a later `pnpm db:demo` once their batch is approved and imported.
