# Quote requests: product search, items not in the catalog, admin page

Approved 2026-12-29.

## Why

A buyer asking for quotes picks each product from one long list, and can't ask for anything that isn't
in the catalog. They should find a product by typing, and still be able to ask when nobody lists it.
Moderators should be able to watch the requests, and see what buyers want that no supplier lists.

## Goals

- **Search as you type** on the buyer website and the buyer mobile app. Any of the three languages, any
  word order, small typos forgiven, Tajik letters folded (ғ/г, ҳ/х, қ/к, ӯ/у, ӣ/и, ҷ/ч). Matches name,
  attributes, catalog path and spec values; name matches rank first. Only listed products from suppliers
  delivering to the buyer's city. Each result shows its supplier and unit.
- **Not in the catalog:** "Can't find it? Add «…»" is always the last option, with the typed text as the
  name. Name, quantity and unit are required; description is optional. A request may mix both item kinds.
- **Suppliers** (web and mobile) see such items marked "Not in catalog", with the description, and quote
  as usual.
- **Admin:** a "Quote requests" page lists every request, newest first: buyer, city, items, status, quotes.
  Filters: status, and "Not in catalog".

## Non-goals

- Moderators acting on requests (closing, replying). The page is view-only.
- AI matching. Turning a typed item into a catalog product.
- A new search for the catalog pages.

## Constraints

- Installed mobile apps read `productId`, `productName` and `unit` on every item. These stay present:
  for a typed item `productId` is an empty string, and name and unit hold the typed text in all three
  languages. New fields (`custom`, `description`) are additions. Old create requests stay valid.
- Every item has either a product or a typed name and unit, never both; the database enforces it.
- Typed text is shown as plain text and has length limits.

## Approaches

1. **Search on the server (picked).** One endpoint, same results in both apps, no full product download.
2. Search on the device: quicker per keystroke, but still downloads the list and needs the logic twice.
3. AI matching: handles vague wording; adds cost and delay. Could come later.

## Left to the builder

Ranking weights, debounce time, wording in the three languages, layout within the existing components.
