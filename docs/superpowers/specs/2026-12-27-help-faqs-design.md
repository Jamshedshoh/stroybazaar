# Help: FAQs and Telegram community links — design

Status: owner-approved direction (2026-12-27); this document awaits the owner's approval.

## Intent and why

Buyers and suppliers should be able to solve their own problems. The owner (2026-12-27):

- "start with FAQs first."
- "I want to have Telegram community group/channel to announce news and help community of suppliers and community
  of buyers to resolve their problem self-serve."

So the apps get a Help section with answers to common questions and links to the Telegram community. The owner runs
the Telegram side (a news channel, a buyers' group, a suppliers' group, a support account for private matters).
Questions that keep coming up in the groups become new FAQ entries, so admins must be able to edit the FAQs
themselves, without a developer or a new app release (the owner picked this, option 1 of 3).

Success: a buyer or supplier with a common question finds the answer in the app, or knows where to ask, without
contacting the team privately.

## Goals

1. **A Help page in four apps**, each showing its own audience's content:
   - buyer website (`apps/app`): `/help`, linked from the footer on every page and from the account page;
   - buyer mobile app (`apps/mobile-app`): a Help row on the Profile tab, opening a Help screen;
   - supplier website (`apps/supplier-app`): a Help item at the end of the sidebar, `/help`;
   - supplier mobile app (`apps/supplier-mobile`): a Help row on the Settings tab, opening a Help screen.
2. **FAQs for buyers and FAQs for suppliers**, two separate lists. Each list is made of sections (for example
   "Ordering and delivery"), each section of question-and-answer entries, all in Tajik, Russian and English.
   Entries open and close in place (an accordion).
3. **A community block** under the FAQs with up to three links, each shown only when an admin has set it:
   - the news channel (both audiences);
   - the audience's own group: the buyers' group in buyer apps, the suppliers' group in supplier apps;
   - the support account, for private matters such as an order number or a phone (both audiences).
   On mobile the links open Telegram (`Linking.openURL`); on the web, a new tab.
4. **A Help page on the admin site** (new menu item) with a Buyers / Suppliers switch:
   - add, edit, hide and delete sections and entries; move them up and down;
   - the four Telegram links (news, buyers' group, suppliers' group, support), each optional.
   Changes show in every app on its next load; the mobile apps fetch Help when the screen opens.
5. **A first draft of the FAQs**, written from how the platform works today, in all three languages, for the owner
   to correct on the admin site (topics below).

## Non-goals (for now)

- A contact form or support tickets answered on the admin site.
- A "Problem with this order" button on order pages.
- Search across the FAQs (the lists are short).
- Any Telegram API or bot integration: the apps only link to Telegram. Creating the channel, groups and support
  account is the owner's job.
- Help on the sign-in screens of the supplier apps (a supplier who can't sign in can use the public buyer
  website's Help page and its support link).
- Formatting in answers beyond paragraphs: no Markdown, no images.

## Anti-goals (a failure even if it works)

- **The suppliers' group link reaching buyers or the public.** It appears only in supplier-api's Help response,
  which needs a signed-in user with access to a supplier, and never in the buyer API's public one.
- **A hidden entry or section showing anywhere** outside the admin site.
- **An answer that tells people something untrue about the platform** (payments, returns, fees). The drafts stick
  to what the code and `docs/business-model.md` say; nothing about subscription prices or terms that aren't decided.
- **Russian or Tajik readers getting English**: every question, answer and section title has all three languages
  before it can be saved.

## Constraints

- Three languages everywhere, stored as the existing `LocalizedText` JSON (`{ en, ru, tj }`, as category names
  are). The admin forms ask for all three (as the catalog forms do); the apps show the reader's language with
  `pickText`.
- Links must be `https://t.me/…` addresses (Telegram's own link format); anything else is refused on save.
- Follow the existing patterns: `api.route({...})` with zod schemas and OpenAPI, regenerated clients
  (`pnpm api:types`), the singleton settings row (`AuthSettings`, `MessageSettings`: `id Int @id @default(1)` with
  `updatedAt` / `updatedById`), the admin site's server actions with `mutate(paths, ...)`, the dictionaries
  (en/ru/tj) of each app, `migrate deploy` (never `migrate dev`).
- Text the team writes, never code: answers are plain text; blank lines separate paragraphs; the apps render them
  as paragraphs (no HTML from the database).

## Approaches considered

1. **Admins edit the FAQs on the admin site; the apps load them from the server.** Changes show at once, also in
   the mobile apps without a release; fits growing the FAQs from Telegram questions. Biggest build. **Picked.**
2. **FAQs written into the code.** Fastest, but every change needs a developer and a deploy, and new app builds
   with store review for the mobile apps.
3. **FAQs written into the code, served from the server.** No store wait, still a developer for each change, and
   barely smaller than option 1.

## The how, as decided

- **Data** (packages/db):
  - `FaqSection { id, audience (buyer | supplier), title Json, position Int, visible Boolean @default(true),
    updatedAt, updatedById }`;
  - `FaqEntry { id, sectionId → FaqSection (delete cascades), question Json, answer Json, position Int,
    visible Boolean @default(true), updatedAt, updatedById }`;
  - `HelpSettings { id Int @id @default(1), newsUrl, buyerGroupUrl, supplierGroupUrl, supportUrl (all String?),
    updatedAt, updatedById }`.
- **Buyer API** (`apps/api`): `GET /help`, public: the buyer sections that are visible, in order, each with its
  visible entries in order; sections with no visible entries left out; plus `links { news, group, support }`
  (`group` = the buyers' group), each null when not set.
- **Supplier API** (`apps/supplier-api`): `GET /help` for signed-in supplier staff, the same shape for the
  supplier audience (`group` = the suppliers' group).
- **Admin API** (`apps/admin-api`, admins only): list both audiences with hidden items included; create, update,
  delete and move sections and entries; read and save the links. Exact routes are the builder's.
- **Drafts:** inserted by the migration that creates the tables, so production gets them once with its next
  deploy; the owner then edits them on the admin site. They are visible from the start (my call): the owner reads
  them in the pull request before it is merged, and that review is the gate.

### Draft topics

Buyers:
- Account: signing up with a phone number; signing in; changing the language and the city.
- Ordering: placing an order; one supplier per order; retail prices, wholesale tiers and deals.
- Bulk quotes: asking several suppliers for prices (RFQ), comparing and accepting a quote.
- Paying: cash on delivery or bank transfer, paid to the supplier; StroyBazaar takes no payment.
- Delivery: the supplier delivers, by its own trucks or a courier; to the cities it serves.
- After delivery: confirming receipt in the app, and reviews.
- Problems: an order that doesn't arrive or isn't right; returns follow the supplier's own policy; calling the
  supplier; the support account for anything private. The answers point to the support account but promise no
  mediation or outcome (my call: how disputes are handled isn't decided).
- Selling on StroyBazaar (my call, for suppliers who aren't on the platform yet, since the supplier FAQs reach only
  supplier staff): admins add and verify suppliers; write to the support account to join.

Suppliers:
- Joining: how a supplier is added and verified; adding staff.
- Products: adding products, prices and wholesale tiers, stock, photos and their captions (approved by admins).
- Orders: accepting, the statuses, delivering; the buyer confirms receipt.
- Quotes: answering buyers' requests for quotes.
- Promotion: campaigns (discounts) and sponsored spots.
- Fees: StroyBazaar takes no commission on sales.
- Getting help: the suppliers' group and the support account.

Nothing in the drafts about subscriptions, verification criteria, bank details or cancelling an order (my call):
none of these is decided, and buyers can't cancel in the app today.

## Left to the builder

- Exact admin-api routes and payloads, and how moving works (up/down buttons are enough).
- Page and screen layout within each app's existing style; icons.
- How many entries each draft section has (about 15–20 per audience in total) and their wording, within the topics
  and the anti-goals above.
- Tests: at least that hidden items never leave the admin API, that the suppliers' group link never appears in the
  buyer API, that only admins can edit, that non-`t.me` links are refused, and that a section with no visible
  entries is left out.
