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
