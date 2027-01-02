# StroyBazaar

Construction materials marketplace for Tajikistan: Dushanbe, Khujand, Kulob, Bokhtar, Khorog, Isfara,
Istaravshan, Panjakent and Tursunzade. Buyers choose their city in the header and see the suppliers who
deliver there; suppliers choose their cities in supplier-app Settings.

- [Local development](docs/development.md): setup, running, database, testing, troubleshooting
- [API integration](docs/api-integration.md): connecting the mobile app
- [Business model](docs/business-model.md)

## Structure

| Path | What | Port |
|---|---|---|
| `apps/api` | Public API for the mobile app and buyer website; every app's `/me` | 4000 |
| `apps/admin-api` | Platform management API (moderators only) | 4001 |
| `apps/supplier-api` | Supplier API: own products, quote requests, orders and dashboard numbers (supplier staff only) | 4002 |
| `apps/auth-api` | Sign-in for every app: by phone only: phone + password (no SMS) and buyer sign-up; issues the token the other APIs accept | 4004 |
| `apps/media-api` | Media API: product image library kept by moderators, supplier uploads, caption moderation; serves the image files | 4003 |
| `apps/help-api` | Help requests: the Telegram bot, the websites' and apps' "Write to us", the admin site's Requests page; replies go back the way each request came | 4006 |
| `apps/agent-api` | The suppliers' assistant: a chat with Claude that prepares products and order steps as cards; the supplier's tap saves them | 4007 |
| `apps/mcp-server` | The assistant's tools over MCP: reads through supplier-api as the signed-in supplier, prepares cards, saves nothing. Private, for agent-api only | 4008 |
| `apps/delivery-api` | How orders reach buyers: who pays for delivery, the delivery price and the buyer's answer, pickup addresses, suppliers' own drivers and what they bring, usual prices | 4009 |
| `apps/payment-api` | Payments through Alif: suppliers pay for ads and for the assistant; refunds, passes and their settings for admins | 4010 |
| `apps/tracker-api` | Following a delivery: what buyers may follow, about when it arrives, the driver's next order, and where the truck is | 4011 |
| `apps/app` | Next.js buyer website: catalog, cart and checkout, quote requests, orders and reviews, Help (FAQs, Telegram links, write to us) | 3000 |
| `apps/admin-app` | Next.js console for StroyBazaar moderators: supplier verification and details, users with their roles and login history, staff logins, categories, orders, quote requests (to watch), the Help pages' FAQs and Telegram links, help requests | 3001 |
| `apps/supplier-app` | Next.js app for supplier staff: dashboard, product listings, quote requests, orders, Help | 3002 |
| `apps/delivery-app` | Next.js website for suppliers' drivers: the orders their suppliers gave them | 3003 |
| `apps/mobile-app` | Expo / React Native app (Expo Go, Android, iOS, web) | 8081 (Metro) |
| `apps/supplier-mobile` | Expo app for suppliers: the supplier website's features on a phone | 8082 (Metro) |
| `apps/driver-mobile` | StroyBazaar Driver, the Expo app for suppliers' drivers: their orders, and where they are while a buyer follows the delivery | 8083 (Metro) |
| `packages/db` | Prisma schema, migrations, seed (PostgreSQL) | |
| `packages/server` | Shared Express pieces: auth, errors, OpenAPI route helper | |
| `packages/shared` | Locales, i18n helpers, price estimates | |
| `packages/ui` | Shared React UI components and Tailwind theme | |
| `packages/api-client` | Typed API clients generated from the OpenAPI documents (`pnpm api:types`) | |
| `packages/tsconfig` | Shared TypeScript configs | |

## API docs

Every API generates its OpenAPI document from its route definitions:

- api: http://localhost:4000/docs (Swagger UI), http://localhost:4000/openapi.json
- admin-api: http://localhost:4001/docs, http://localhost:4001/openapi.json
- supplier-api: http://localhost:4002/docs, http://localhost:4002/openapi.json
- media-api: http://localhost:4003/docs, http://localhost:4003/openapi.json
- auth-api: http://localhost:4004/docs, http://localhost:4004/openapi.json
- help-api: http://localhost:4006/docs, http://localhost:4006/openapi.json
- agent-api: http://localhost:4007/docs, http://localhost:4007/openapi.json
- delivery-api: http://localhost:4009/docs, http://localhost:4009/openapi.json
- payment-api: http://localhost:4010/docs, http://localhost:4010/openapi.json
- tracker-api: http://localhost:4011/docs, http://localhost:4011/openapi.json

Routes are declared with `api.route({ ... })` from `@stroybazaar/server`, which validates requests
and responses with the same Zod schemas it documents.

## Getting started

```sh
pnpm install
cp .env.example .env
podman compose up -d        # local Postgres on port 5433 and MongoDB on 27018
pnpm db:migrate             # apply migrations
pnpm db:seed                # categories, demo suppliers (Khujand and Dushanbe) and products, admin and supplier users
pnpm dev                    # run all apps
```

Run one app: `pnpm dev --filter=@stroybazaar/api`.

## Tests

```sh
pnpm test                   # api, admin-api and supplier-api integration tests
```

`pnpm dev`, `pnpm build` and `pnpm typecheck` are Turbo tasks and include every app,
including the Expo mobile app. Use `pnpm dev --filter=@stroybazaar/mobile-app` to run
Metro on its own.

Tests use a separate `test` schema in the same database (override with `TEST_DATABASE_URL`).
