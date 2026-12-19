# Cities

## Why

StroyBazaar is a Khujand-only marketplace today. It is expanding to nine cities in Tajikistan: Dushanbe, Khujand, Kulob, Bokhtar, Khorog, Isfara, Istaravshan, Panjakent and Tursunzade. Suppliers deliver goods themselves, so a buyer should only see suppliers who actually serve the buyer's city.

Today the app has no concept of a city. "Khujand" exists only as text: the supplier's free-text `location`, free-text delivery addresses, and taglines.

## Decided with the user

- **The buyer picks a city** and searches within it. The picker sits in the navigation bar, next to the language switcher.
- **The supplier picks which cities its listings appear in.**
- **Approach:** cities are a fixed list in code (A below). The user left the "how" to us.
- **Default city is Dushanbe** for a buyer who hasn't picked one.
- **Branding says Tajikistan, not Khujand.**

## Goals

- The buyer website (`apps/app`) has a city picker in the header. The catalog, search, the home page product list and the supplier list show only suppliers serving the chosen city, and those suppliers' products.
- A supplier chooses its cities on a new **Settings** page in supplier-app. A supplier must have at least one city.
- Quote requests carry the buyer's city. Suppliers only see open quote requests from cities they serve.
- Orders carry the buyer's city. The API refuses an order from a supplier that doesn't serve that city.
- Moderators see each supplier's cities in the admin console and can edit them.
- Existing suppliers, quote requests and orders become Khujand, so nothing changes for current users.

## Non-goals

- The mobile app (`apps/mobile-app`). It runs on built-in demo data, not the API. It picks up cities when it is connected to the API, because the public API will already take `city`. (Our call; the user may override.)
- Cities set per product. Cities are per supplier. Per-product cities can be added later if suppliers ask.
- Delivery prices or delivery times that differ by city.
- Opening and closing cities from the admin console (approach B).
- Districts or neighbourhoods within a city.
- Detecting the buyer's city from location or IP.

## Anti-goals

- A buyer orders from a supplier who doesn't deliver to the buyer's city.
- A supplier loses access to a quote request it has already quoted on, because it later stopped serving that city.
- Existing links break, for example a shared product or supplier page.

## Approaches considered

- **A. Fixed city list in code (chosen).** The nine cities live in `packages/shared` with names in tj/ru/en, mirrored by a Postgres enum. This follows how languages already work (`LOCALES` plus the `Language` enum). It is small. Adding a tenth city takes a developer, a migration and a deploy.
- **B. Cities in a database table, managed in the admin console.** Moderators could add cities and open or close them without a deploy. It is about twice the work: an admin screen, routes and tests, and the apps would load the list from the server. Not needed for a list of nine cities that rarely changes.
- **C. Save the buyer's city on their account.** Rejected: most people browse before logging in.

## Design

### Data (`packages/db`)

- New enum `City { dushanbe khujand kulob bokhtar khorog isfara istaravshan panjakent tursunzade }`.
- `Supplier.cities City[]`, default `[khujand]`.
- `Rfq.city City` and `Order.city City`. The migration fills existing rows with `khujand`, then makes the columns required.
- The free-text fields stay as they are: `Supplier.location` (the address), `Rfq.deliveryLocation` and `Order.deliveryAddress`. The city is separate structured data next to them.
- Seed: spread the demo suppliers across cities so the feature is visible. For example: one in Khujand only, one in Khujand plus Istaravshan and Isfara, and one in Dushanbe plus Tursunzade. Their `location` text should match.

### Shared (`packages/shared`)

- `CITIES` (ordered as above, matching the enum), the `City` type, `DEFAULT_CITY = "dushanbe"`, and `CITY_NAMES: Record<City, LocalizedText>`.
- Names:
  - **en:** Dushanbe, Khujand, Kulob, Bokhtar, Khorog, Isfara, Istaravshan, Panjakent, Tursunzade
  - **ru:** Душанбе, Худжанд, Куляб, Бохтар, Хорог, Исфара, Истаравшан, Пенджикент, Турсунзаде
  - **tj:** Душанбе, Хуҷанд, Кӯлоб, Бохтар, Хоруғ, Исфара, Истаравшан, Панҷакент, Турсунзода

### Public API (`apps/api`)

- `City` schema (enum) in OpenAPI.
- `GET /products` and `GET /suppliers` take an optional `city` query. With it, they return only non-suspended suppliers whose `cities` contains it, and only their products. Without it, they behave as today (no filter), so existing clients keep working.
- `GET /products/{id}` and `GET /suppliers/{id}` are not filtered, so direct links keep working. `Supplier` in responses gains `cities: City[]`.
- `POST /rfqs` requires `city`. `RFQ` responses include `city`.
- `POST /orders` requires `city`. If the order's supplier doesn't serve that city, it refuses with 422 `SUPPLIER_NOT_IN_CITY`. One call already holds only one supplier, as the existing check at `orders.ts:101` enforces. `Order` responses include `city`.
- `POST /rfqs/{id}/award` refuses with 422 `SUPPLIER_NOT_IN_CITY` if the quote's supplier no longer serves the request's city. `Quote` responses gain `available: boolean`, so the buyer's request page can show such a quote as "No longer delivers to {city}" and hide its Award button. (Our call, following the anti-goal: awarding commits the buyer to that supplier.)
- The demo endpoint `/rfqs/{id}/quotes/simulate` only uses suppliers that serve the request's city.

### Supplier API (`apps/supplier-api`)

- `GET /me` includes the acting supplier's `cities`.
- New `PUT /me/cities` with body `{ cities: City[] }`. It needs at least one city, with no duplicates, and acts for the supplier in `X-Supplier-Id` like other routes.
- Quote request visibility (`visibleTo` / `filterFor` in `routes/rfqs.ts`): undecided requests are visible only when `rfq.city` is in the supplier's current cities. Requests the supplier has already quoted on stay visible whatever the city. The dashboard counts use the same rule.
- One rule covers the list, the detail page (`GET /rfqs/{id}`) and quoting, because `visibleTo` is shared. A supplier can't open or quote on an undecided request from a city it doesn't serve: the request is a 404, as for any request it can't see. A supplier that quoted and then dropped the city still sees the request and its own quote. It can't submit a new quote there. (Our call.)
- Order and RFQ responses include `city`.

### Admin API (`apps/admin-api`)

- Supplier list and detail responses include `cities`. Create and update accept `cities`, with at least one required.
- Order responses include `city`.

### Buyer website (`apps/app`)

- **Header:** a city `<select>` (nine options is too many for a button group like the language switcher), placed just before the language switcher, with localized names. Choosing a city sets a `city` cookie for a year through a server action, like `setLocale`, and refreshes the page.
- **No cookie:** the city is `dushanbe`. (Decided with the user.)
- `getCity()` helper next to `getI18n()`. Every catalog, search, home and supplier-list call passes `city`.
- **Supplier page and product page:** if the supplier doesn't serve the chosen city, show a notice ("Doesn't deliver to {city}") and disable add-to-cart and request-a-quote for it.
- **Cart and checkout:** send `city` with the order. If cart lines belong to suppliers who don't serve the current city (for example, the buyer changed city after adding them), show those groups as unavailable and block checkout for them.
- **New quote request:** uses the current city and shows it on the form ("Delivery in {city}").
- **Copy:** replace "Khujand" with "Tajikistan" throughout, in all three languages (decided with the user). The tagline becomes "Construction materials in Tajikistan". The home title becomes "Building materials from verified suppliers in Tajikistan" (ru: "Стройматериалы от проверенных поставщиков Таджикистана"; tj: "Масолеҳи сохтмонӣ аз таъминкунандагони санҷидашудаи Тоҷикистон"). The page `<title>` and metadata say Tajikistan too. Where the chosen city appears, use the name as a standalone label rather than inside a sentence, which avoids Russian and Tajik case endings.
- Show the city on the order and quote-request pages.

### Supplier app (`apps/supplier-app`)

- A new **Settings** item in the side nav, with a page that has nine city checkboxes and a Save button. It shows an error if none is ticked.
- Show the city on quote-request and order lists and detail pages.

### Admin console (`apps/admin-app`)

- The supplier form (`components/supplier-fields.tsx`) gets city checkboxes. The suppliers list gets a Cities column.
- Show the city on order pages.

### Other

- Regenerate `packages/api-client` (`pnpm api:types`).
- `apps/mobile-app/docs/openapi.yaml` is the mobile app's own contract. Leave it unless `validate:api` fails because of these changes.
- README and the API description: describe the nine cities instead of "Khujand".
- The mobile app gets the copy change only: "Khujand" becomes "Tajikistan" in `src/i18n/translations.ts` and on the Profile screen. It gets no city picker.

## Tests

Integration tests in each API's existing suite:

- `city` filter on `/products` and `/suppliers`, and the unfiltered behaviour without it.
- Order refused for a supplier outside the city.
- Award refused, and the quote marked `available: false`, after its supplier drops the request's city.
- A supplier gets 404 for the detail page of, and quoting on, an undecided request outside its cities.
- `PUT /me/cities`: valid update, rejection of an empty list, and acting only for the chosen supplier.
- Quote request visibility: a supplier sees only open requests in its cities, and still sees one it quoted on after dropping that city.
- Admin create and update of supplier cities.

## Left to the builder

- Exact component markup and styles (follow the existing `@stroybazaar/ui` components).
- Dictionary keys and the wording of new strings in tj, ru and en.
- Migration naming and how the backfill is written.
- Whether the city filter is a Prisma relation filter or a shared helper.
