# A three-level catalog: categories, groups, subgroups

Replaces the five-level tree of `2026-12-24-product-catalog-design.md` (Department → Category →
Group → Subgroup → Product Type). Everything else that design built stays: P1–P6 labels and
values, selling units, filters, suggestions, the admin catalog pages, add-only imports, content
batches, and the switch for empty branches (`2026-12-25-catalog-empty-branches-and-demo-data-design.md`).

## Why

The owner wants classifying a product to be simple and the tree shallow. Five levels were too
many: one department held everything (Industrial was empty), and the product type made a supplier
pick a fourth, fine-grained level before listing. Suppliers already write each product's title and
description themselves; the catalog only has to say where the product goes and what to fill in.

## Decided with the owner

- **Three levels: Category → Group → Subgroup.** A product sits in a subgroup.
- **No departments.** Categories are the top of the tree; the two source lists (Home Improvement,
  Industrial & MRO) merge into one list of categories.
- **No product types.** The supplier picks a subgroup, writes the title and description (as now),
  and fills the subgroup's fields.
- **Spec fields and filters live on subgroups** (inherited from the group and category, as types
  inherited them). Where kinds within a subgroup matter to buyers, a choice field covers it
  (Cable type: VVG, NYM…), as batch 1 already does in places. No separate "kind" list.
- **Write every category now:** the 7 live ones rewritten to three levels with their ~15 missing
  subcategories, the 18 missing Home Improvement categories, and the Industrial list. The 5
  categories both lists share fold into one each (Hand Tools → Tools, Plumbing & Janitorial →
  Plumbing and Cleaning, Hardware, Heating & Cooling, Lighting → Lighting & Ceiling Fans); the
  other 22 industrial ones become categories. About 47 categories in all.
- The owner reviews the generated documents and approves content batches before they are imported.

## Goals, non-goals, anti-goals

- Goal: a supplier classifies a product in three picks or one search ("цемент" → Building
  Materials › Cement › Cements), then sees only that subgroup's fields.
- Goal: buyers browse three levels and filter by the subgroup's fields, city and price, as now.
- Non-goal: changing labels, values, units, suggestions, prices, RFQs or orders.
- Anti-goal: losing a product. Every product classified today keeps a place (its type's
  subgroup), its specs and its listing.
- Anti-goal: a migration that only works on an empty database. The branch is not deployed, but
  the local database holds the live batch-1 catalog and demo products; the change is a new
  migration on top, never a rewrite of applied ones or a reset.

## Approaches considered

1. **Fields on subgroups (taken).** Labels attach to category, group and subgroup; a subgroup's
   fields are the merge. Keeps the filtering system with one level less.
2. Subgroup fields plus an optional "kind" list made from today's types. Offered; not taken.
3. No structured fields (title, description, price only). Offered; not taken: it drops the filters.

## Design (calls left to the builder are marked)

**Data.** `CatalogNode.level` becomes `category | group | subgroup`; categories have no parent.
`ProductTypeLabel` becomes `SubgroupLabel` (same columns, keyed by subgroup). `Product.productTypeId`
becomes `Product.subgroupId`; `typeNote` (what the product is, when the supplier picks the
catch-all) becomes `classNote`. Shortcuts, pass-through levels, icons, `showOnHome`, `hidden` and
review flags stay. Each category keeps exactly one **catch-all subgroup** ("Other …", the old
fallback type's role), and a product placed there carries the supplier's note for the catalog team.

**Migration (one new migration).** Products move to their type's subgroup; each subgroup's fields
become the merge of its types' (a field required by every type stays required, otherwise it is
recommended, and a conditional one stays conditional only if every type had the same condition; allowed values are the union; filter and page flags are kept if any type had them);
type nodes and departments are deleted; categories become roots and every node's `ancestorIds`
drop the department. The builder's call: whether the merge happens in SQL or in a script run by
the migration's companion step, as long as `prisma migrate deploy` alone leaves a consistent database.

**Catalog files.** A category file loses `department` and its subgroups lose `types`; labels sit
on category, group and subgroup. `departments.yaml` goes. Batches, entry batches, shortcuts and
review flags work as now. The batch plan stays as the change log planned it: 2 (Bath, Kitchen,
Doors & Windows, Hardware, Heating & Cooling, Lighting, and the additions to the live 7),
3 (industrial core), 4 (industrial supplies), 5 (home and outdoor living). Batch 1 itself is
rewritten in place to three levels.

**Suppliers.** The type picker becomes a subgroup picker: search by name in any language and word
order (as type search does now), or browse category › group › subgroup. The product form then
shows the subgroup's fields. Changing a product's subgroup keeps the values the new subgroup also
uses (builder's call on any warning).

**Category order** (builder's call, admins can reorder): the building trade first (Building
Materials, Lumber & Composites, Tools, Plumbing, Electrical, Paint, Floors, Doors & Windows,
Hardware, Fastening & Joining, Heating & Cooling, Bath, Kitchen, Lighting), then the rest of the
home list, then the industrial ones, each list in its source order.

**Buyers.** Catalog pages, filters and product pages read the subgroup instead of the type; a
product's breadcrumb ends at its subgroup. The home screen's stand-in, when no node is marked for
it, is the categories (builder's call on how many show).

**Admins.** The tree editor offers three levels; fields are edited on any category, group or
subgroup and shown merged on the subgroup; suggestions and the incomplete-products queue are by
subgroup.

**APIs.** Every route and schema that names a product type names a subgroup instead
(`GET /catalog/types` → subgroup search; `productTypeId` → `subgroupId` in request and response
bodies). The branch is unreleased, so no compatibility aliases. Regenerate the API clients.

**Documents.** `pnpm catalog:docs` writes the tree, the fields per subgroup (instead of per type),
filters, the brief's supplier examples (classified into subgroups) and coverage.

**Demo data.** As planned in the empty-branches design: about 2 products per category, both
regions, skipped until their batch is approved, added by `pnpm db:demo`.
