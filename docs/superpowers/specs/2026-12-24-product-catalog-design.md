# Product catalog and filters: design

Status: draft for review, 2026-12-24.
Source: `docs/product_categorization_and_classification.md` (the owner's categorization brief; renamed from `product_taxonomy_p1_p6_claude_prompt.md`).

## Intent

StroyBazaar's catalog today is 9 flat categories, and each product carries a single line of free text ("60 × 60 cm, matte"). Buyers can filter only by category, city and text search. Suppliers pick a category from a dropdown and describe everything else in that one line.

The owner wants three things:
- **A real classification:** a deep, consistent tree of product types.
- **Structured facts per product type,** so buyers can filter by what matters for that kind of product: size and slip rating for tiles, diameter and grade for bolts.
- **An admin site that can run it:** admins edit the text in all 3 languages, change icons and maintain the structure.

Success means three things:
- A supplier can classify a new product in a minute.
- A buyer browsing tiles sees tile filters and nothing irrelevant.
- An admin can fix a bad Tajik translation or swap an icon without a developer.

## Decisions the owner made

1. **The whole catalog up front.** It is generated from the brief's full source list (2 departments, about 52 categories) down to product types, with P1–P6 labels per product type. It is not a starter set.
2. **Admins manage the text and the icons.** Every name and value is editable in en, ru and tj. An icon is either picked from a built-in set or uploaded as an image from the media library; both are allowed.
3. **Certificates later.** The brief's "Verified Required" evidence (a document upload plus an admin check) is out of scope. Standards are entered as plain values, and nothing is shown as "verified".
4. **Storage.** The tree, the labels and the allowed values are database tables. Each product's values are one JSON field on the product (approach 2 below).
5. **Selling units come from a list.** Suppliers pick the unit (bag, t, m², m³, piece, roll…) from a list the admins edit, instead of typing it in 3 languages. The price filter appears only when the products in view share one unit.
6. **Buyers don't see empty branches.** A level shows in buyer navigation, on the home page and in the filters' counts only if it holds listed products available in the buyer's city. Suppliers and admins always see the whole tree.
7. **The owner reviews before go-live, in batches.** The code ships with the branches for the 9 categories sold today. The owner reviews the generated tree and change log for each later batch of categories, and a batch goes into production only once approved.

## Approaches considered

1. **Everything as tables.** A product-value table, one row per label. The database enforces that values exist, and filter counts are plain SQL. The cost is the most tables and joins.
2. **Tables for the catalog, JSON for each product's values (chosen).** Fewer tables and a simpler save. The cost is that the database cannot check a product's values against the catalog, and ranges and counts are harder queries. This design pays that cost back with API validation on every write, by retiring values instead of deleting them, and by counting in the application (see Filters).
3. **Approach 1 plus a search engine (for example Meilisearch).** Instant facets and typo-tolerant search. The cost is another service on the VPS to keep in sync, which is overkill at today's size. It can be added later on top of either approach.

Ruled out:
- **Files in the repo as the live catalog:** admins couldn't edit them.
- **MongoDB for the catalog:** product data would be split across 2 databases.

## Goals

- **The 5-level tree,** as the brief requires: Department → Category → Group → Subgroup → Product Type. Each product belongs to exactly 1 product type.
- **The label library (P1–P6).** Each label has:
  - a name in 3 languages;
  - a family (P1–P6);
  - a field type: single choice, multiple choice, number with unit, yes/no, or short text;
  - a unit, for numbers;
  - allowed values, for choices.
  Each product type lists the labels it uses. Each listed label has a requirement, whether it shows on the product page, and whether it is a buyer filter.
- **Supplier website and supplier mobile app:**
  - Find a product type by searching in any language, or by browsing.
  - Fill in only that type's labels.
  - Suggest a missing value.
- **Buyer website and buyer mobile app:**
  - Browse the levels.
  - Filter by the labels that matter where the buyer is.
  - Every filtered state lives in the URL (website).
- **Admin site:**
  - Edit the tree, the labels and the values: text in 3 languages, icons, order, hiding, moving and adding.
  - Edit which labels each product type uses.
  - Work through a "needs review" queue for translations.
  - Work through a queue of supplier-suggested values: approve, merge or reject.
- **The brief's written deliverables,** generated from the catalog data, so they never drift from what the site serves: the category tree, the change log, the label catalog, the per-type specifications, the filter mapping, the supplier examples and the coverage report.
- **Existing products, links, RFQs and orders keep working.**

## Non-goals

- Certificate upload or verification (decision 3).
- A search engine service (approach 3).
- Imperial units. The site is metric; values from the brief's examples are converted.
- A product comparison page.
- Variants (one product with several sizes). A product stays one sellable item.
- Automatic classification of supplier products beyond the 5 seeded demo products.
- The brief's "manufacturer-tested vs supplier estimate" marking on numbers (a P4 rule). Like certificates, it can come later; a number is stored bare. *(My call.)*

## Anti-goals: failure even if it works

- **A supplier form nobody finishes.** Only the chosen type's labels appear, required first, and optional ones folded away.
- **Dead-end filters.** Never offer a filter option that matches 0 products in the current view.
- **Buyers seeing unapproved values as filter options.**
- **A re-import that overwrites what admins edited.**
- **Broken old pages.** An old product page, an RFQ or an order that stops rendering because its category was replaced.
- **Invented facts.** Never invent standards, ratings or certifications in the generated content. The brief forbids it.

## The catalog content

I generate it from the brief, following its rules (Parts 1–9). On top of those rules:

- **Languages:** every name and value is written in en, ru and tj. Tajik technical terms are the weakest, so the generated content marks those entries as needing review in Tajik. Russian is marked too wherever I'm unsure.
- **Units and standards:**
  - **Metric only:** mm, m, m², m³, kg, t, L, V, A, W, °C, bar, MPa.
  - **Standards are real ones only.** GOST applies in Tajikistan, alongside ISO, EN and IEC. ASTM, ANSI and UL appear only where they genuinely apply to a product sold here.
- **Levels that add nothing.** The brief says never to skip a level. Where a level adds nothing, the data repeats the parent's name, and the node is marked *pass-through*. Navigation and breadcrumbs skip a pass-through node, so buyers never click the same name twice.
- **"Other / Not listed".** Every category has exactly one controlled fallback product type, marked as a fallback. A supplier who picks it must say in a few words what the product is. That note goes to the admin site's Suggestions queue, where an admin can add the missing product type and move the product into it. *(My call: one fallback per category keeps suppliers from ever being stuck, without an "Other" in every subgroup.)*
- **Categories in both departments** (Hardware, Heating & Cooling, Lighting, Plumbing, Electrical, Tools). Each product type exists exactly once, so the same bolt is never classified two ways. The department where it fits less gets a *shortcut* node pointing at the real branch, so buyers browsing either side reach it. The change log records each merge. *(My call.)*
- **Shared labels.** A label such as Material or Color is defined once and reused by every product type that needs it, so filters merge across types at higher levels (one Material filter on Fastening & Joining, not five). Each product type lists which of the label's values it offers, so a tile supplier never sees Steel or Copper. *(My call.)*
- **Format and size:**
  - **Source:** the content lives as data files in the repository (`packages/db/catalog/`, one file per category plus a shared label library), each entry with a stable key.
  - **Size:** a few thousand product types and labels, written in batches, category by category.
  - **Order:** the categories StroyBazaar sells today (cement, rebar, bricks, tiles, paint, plumbing, electrical, timber, tools) come first.
- **Import:** a command (`pnpm db:catalog`) that also runs on deploy, after migrations.
  - **Batches (decision 7):** a manifest in `packages/db/catalog/` lists the batches approved for production. The import loads only those, so a batch can be written and reviewed without going live. Locally and in tests, every batch loads.
  - **It only adds:** it inserts entries whose key isn't in the database yet, and never changes an existing entry. After the first import, admins own the content.
  - **Removals:** imported entries can be hidden or retired, not deleted, so a later import never brings them back.
- **Generated documents** (`pnpm catalog:docs` → `docs/catalog/`) cover the brief's deliverables 1–8, rendered from the data files: the tree, the change log, the label catalog, the per-type specifications, the filter mapping, the 20 supplier examples the brief lists, and the coverage report.
  - **The change log** is written by hand alongside the data. It traces every original source name to where it went, with a reason.

## Data model

New tables (Prisma, Postgres):

- **CatalogNode:** one table for all 5 levels, plus shortcuts.
  - **Identity:** a stable `key`, `level` (department, category, group, subgroup or productType) and `parentId`. A product type's parent is a subgroup, and so on up; a department has no parent.
  - **Text and icon:** `name` (LocalizedText), and `icon` (a built-in icon name or a media id, nullable).
  - **Placement:** `sortOrder`, `hidden`, `passThrough`, `showOnHome`, and `fallback` (product types only).
  - **Shortcut:** `linkToId`, set on a node that only points at a branch elsewhere in the tree. It has no children and no products of its own.
  - **Review:** `needsReview` (the languages whose text needs review).
- **Label:** `key`, `name`, `family` (P1–P6), `fieldType`, `unit` (numbers), `allowSuggestions`, `needsReview` and `description`.
- **LabelValue:** for choice labels.
  - **Basics:** `key`, `labelId`, `name`, `sortOrder` and `needsReview`.
  - **Status:** approved, pending or retired.
  - **Suggestions:** `suggestedBySupplierId` (pending ones), and `mergedIntoId` (for a merge).
- **ProductTypeLabel:** which labels a product type uses.
  - **Requirement:** required, conditional, recommended or optional. A conditional label has a condition: another label of the same type has a given value ("Slip resistance is required when Application includes Floor").
  - **Values offered:** `values`, the list of the label's value keys this type offers. Empty means all of them.
  - **Display:** `shownOnPage`, `filter` and `sortOrder`.
  - **Internal labels:** a label that is neither shown on the page nor a filter is internal only.

Changes to existing tables:

- **Product:**
  - **`productTypeId`** replaces `categoryId`.
  - **`specs` (Json)** holds the product's values, keyed by label key:
    - single choice: a value key;
    - multiple choice: a list of value keys;
    - number: a number in the label's unit;
    - yes/no: a boolean;
    - text: a string.
    The field gets a GIN index.
  - **`incomplete` (Boolean)** is stored and recomputed whenever the product, its type's labels or one of its values changes.
  - **`typeNote` (String, nullable)** holds what the supplier wrote when choosing a fallback type.
  - **`attributes`** (the free-text line) stays and is shown as "Description".
  - **`unitId`** points at a **SellUnit** (decision 5), which has a `key`, a `name` in 3 languages, `sortOrder`, `hidden` and `needsReview`. It replaces the free-text `unit`. Responses still carry the unit's name in the buyer's language, so carts, RFQs and orders render as before. Order lines don't store the unit today, and nothing in this design changes that.
  - **The migration** maps the 5 seeded products' units (bag, t, piece, m²…) to SellUnits. Any unit text it can't match becomes a new SellUnit marked for review.
- **Category:** the table goes away.
  - **Migration:** the 9 rows map to nodes. Each existing product maps to a product type through a fixed table (for example `cement` products → *Portland Cement*).
  - **Old links:** `/catalog?category=cement` redirects to the matching node.
  - **Media:** library images' suggested `categoryId` becomes a node id, at any level.

**Data integrity without foreign keys inside `specs`:**
- Every write through the supplier API is validated against the product type's labels: the field type, the unit, and that each value exists and is approved, or is the supplier's own pending suggestion.
- **Values are never deleted while products use them.** Retiring a value hides it from new choices and from filter options; products that have it still show it.
- **Merging a value into another** rewrites the affected products' `specs` in the same transaction.
- **Changing a product's type** drops the values for labels the new type doesn't use. The supplier is warned before saving.

## Publishing rules

*(My call; the reviewer found the first version ambiguous.)*

- **Incomplete:** a product is incomplete while any required label is empty, including a conditional label whose condition holds.
- **Switching on:** an incomplete product can't be switched on (listed). A new incomplete product saves switched off, as a draft.
- **Never switched off automatically:** a listed product is never unlisted by the system. This covers products from before this change, an admin raising a label to required, and a rejected suggestion. Such a product stays listed and is marked incomplete. Its supplier sees "complete the details", and admins see it in the incomplete-products list.
- **Warnings:** an admin making a label required on a type is told how many listed products that marks incomplete.
- **Never blocked:** edits to price, stock or images alone, and saves of an already listed product.

## Supplier experience (website and mobile)

- **One search box:** "What are you selling?" It matches product type names in all 3 languages and shows the full path, for example *Building Materials › Cement & Concrete › Cement › Portland Cement*. Pass-through levels are left out of the path. Browsing level by level is the alternative.
- **The form:** it shows the chosen type's labels.
  - **Order:** required first, then recommended; optional labels sit in a folded section.
  - **Inputs:** a list or chips for single choice, checkboxes or chips for multiple choice, and a number field with the unit shown.
- **Suggesting a value:** if a choice label allows suggestions, "Not on the list? Suggest a value" takes one text in the supplier's language.
  - **On the supplier's product:** it is stored as a pending value and saved straight away. It counts as filled, and it shows on the product page as entered.
  - **Elsewhere:** it is not offered to other suppliers and not shown as a buyer filter option until approved.
- **Pending values:** the supplier sees their pending suggestions marked as such.

## Buyer experience (website and mobile)

- **Home page:** shows the nodes marked "show on home", in sort order, with their icons. Admins choose which, from any level.
- **Catalog:**
  - **Empty branches (decision 6):** hidden from buyers, as are home nodes with nothing in them. Each child shown carries its count of listed products for the buyer's city.
  - **Navigation:** buyers step down from department to product type. A breadcrumb leaves out pass-through levels, and children appear as icon cards.
  - **Products:** the list shows every listed product under the current node.
- **Filters.** The relevant ones are computed from the products currently matched:
  - A label is offered if it is a buyer filter on at least one matched product's type and at least one matched product has a value for it.
  - Labels are ranked by how many matched products have a value, then by family (P1 first). The top 8 show, with "More filters" for the rest.
  - Choice labels show approved values with match counts, and never 0-count options. Number labels show a from–to range with the label's unit.
  - City and text search stay. The price range appears only when every matched product is sold in the same unit (decision 5).
- **Counting** happens in the API over the matched set. That is fine at today's size, and it is the point where a search engine would slot in later.
- **The URL** carries the node and the filters, so filtered pages can be shared and bookmarked. The exact query format is left to the builder.
- **Product page:** shows the labels marked `shownOnPage`, grouped by family, in the buyer's language, with numbers formatted with their unit.
- **Text search** also matches product type names and approved value names.

## Admin site

A new **Catalog** section replaces today's Categories page.

- **Tree:**
  - **Navigating:** browse the levels with expand and collapse, or search by name in any language.
  - **Counts:** each node shows its child count and its number of listed products.
- **Node editor:**
  - **Text and icon:** the name in en, ru and tj, and the icon.
  - **Flags and order:** sort order, show on home, hidden, pass-through and fallback.
  - **Structure:** move under another parent of the right level, add a child, and delete. Delete is only for admin-made nodes with no children and no products; everything else is hidden instead.
- **Icon picker:**
  - **Built-in grid:** about 100 construction-related icons. Each built-in name is drawn by a web icon (lucide) and a mobile icon (Ionicons) from one shared list, so every app shows the same name the same way.
  - **Upload:** choose or upload an image through the existing media library (PNG, JPEG or WebP).
  - **Fallback:** a node without an icon uses its nearest ancestor's.
- **Selling units:** a list to add, rename in 3 languages, reorder and hide units. A unit in use can't be deleted.
- **Labels:**
  - **Label library:** edit the name, family, field type (only while no product uses the label), unit and whether suggestions are allowed.
  - **Values:** edit names in 3 languages, reorder, retire, and merge one into another. Each value shows how many products use it.
- **Product type labels:** add or remove labels on a product type, and set the requirement, the condition, shown-on-page and filter.
  - **Removing a label** with values on products asks for confirmation and leaves those values unused (not shown).
- **Needs review:** a queue of every node, label and value with a language flagged for review, filterable by language. Saving the text clears the flag for that language.
- **Suggestions:** the pending values, with the supplier, the product and the label. For each one:
  - **Approve:** optionally edit the names in 3 languages first.
  - **Merge:** into an existing value. The products are rewritten.
  - **Reject:** the value is removed from the products. Those products are marked incomplete if the label was required, and the supplier is told why.
  - **Fallback notes:** products placed in a category's fallback type, with the supplier's note. The admin can add the missing product type and move the product into it.
- **Old products:** a filter for products still missing required labels, with their suppliers.

## APIs (shape, not final routes)

- **Public api:**
  - **Nodes:** get one node with its path and children; the home nodes.
  - **Search:** product types by name (for the supplier picker; also usable by buyers).
  - **Products and filters:** products under a node with filters; the filter set with counts for a node and its current filters.
  - **Payload size:** the full tree is never sent in one response, because mobile clients can't afford it. Children are fetched per level.
- **supplier-api:**
  - **Products:** create and update with `productTypeId` and `specs`, validated as above.
  - **Labels and suggestions:** a product type's labels and their approved values, plus the supplier's own pending values. Suggesting a value is part of the product save.
- **admin-api:** CRUD for nodes, labels, values and product-type labels; the review and suggestion queues; the incomplete-products list.
- **media-api:** nothing new. Icons use the existing library upload.

All new text uses the existing LocalizedText `{ en, ru, tj }`, and every response follows the `Accept-Language` conventions already in use.

## Constraints

- **The existing stack:** Prisma migrations run by the `migrate` service on deploy (the catalog import runs after them), zod-openapi routes with the generated client (`pnpm api:types`), vitest tests against the real local database, Next.js server actions, Expo apps.
- **Five clients change:** the buyer website, the buyer mobile app, the supplier website, the supplier mobile app and the admin site.
- **Production has live data:** 5 seeded products, 2 users, RFQs and orders reference products. The migration must keep all of it intact.

## Left to the builder

- Exact route paths, the filter query format, the GIN index details and JSON query technique.
- The visual layout of the tree editor, the filters panel and the supplier type picker, within the existing UI kit.
- How the built-in icon list is chosen, as long as it covers the departments and categories sensibly.
- How the catalog data files are split and named, and the batch order after the 9 current categories.
- How "needs review" is stored, as long as it is per language.
