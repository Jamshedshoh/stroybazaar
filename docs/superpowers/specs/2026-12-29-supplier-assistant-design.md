# Supplier assistant: add products and handle orders by chatting

Approved by the owner on 2026-12-29. Items marked *(my call)* were not discussed. Three details were corrected while
planning: the order card, buyers' details and when the reading test runs.

## Why

Adding products is tedious typing, and suppliers struggle with it: find the subgroup in a three-level catalog, pick a
unit, fill in the specs, write the name. The assistant takes what the supplier already has (a photo, a price list, a
short message), works out the rest and asks them only to approve.

## Goals

- **Add a product** from a photo, a short text, or both. The assistant prepares the name in three languages, the
  subgroup, unit and specs, and shows a card. It asks only for what it can't work out.
- **Add a whole price list** from an Excel or CSV file, a PDF, a photo of a paper list, or text pasted from a chat. One
  table, unclear rows first, approved together.
- **Orders:** answer questions ("what's new today?", "what does order … contain?") and prepare the move to the next
  status.
- One chat on the supplier website and in the supplier mobile app: a conversation started on one continues on the other.

## Not in this version

Voice. Buyers or admins using it. Telegram. Changing products already listed, quote requests, campaigns and spots
*(my call: the same cards can cover them later)*. The assistant starting a conversation by itself.

## Must never happen

- Something goes live, or a buyer sees an order move, without the supplier's tap.
- A guessed price. If no price was given or it can't be read, the assistant asks.
- One supplier seeing or changing another's data, whatever is typed in the chat or written in a photo or file.
- The assistant saying something was added when it wasn't. Success is shown only from supplier-api's answer.

## What the supplier sees

**Website:** an "Assistant" button on every page opens a panel on the right. The page stays usable beside it, and the
panel stays open while moving between pages. On a phone-sized window it covers the screen.

```
┌────────┬───────────────────────────┬──────────────────────────┐
│ Menu   │ Products                  │ Assistant         [+] [×]│
│        │                           │                          │
│ Orders │ Cement M500      78 TJS   │      [photo] 72, 200 bags│
│ Products                           │ ┌──────────────────────┐ │
│ Quotes │ Sand, washed    120 TJS   │ │ Cement M400, 50 kg   │ │
│        │                           │ │ Cement › Portland    │ │
│        │                           │ │ 72 TJS / bag · 200   │ │
│        │                           │ │ [Add it]   [Change]  │ │
│        │                           │ └──────────────────────┘ │
│        │                           │ [📎] Write a message… [➤]│
└────────┴───────────────────────────┴──────────────────────────┘
```

**Mobile app:** the same button opens a full screen that slides in from the right, with a back arrow, like the other
detail screens. The paperclip offers camera, gallery or file.

**It knows where you are.** The panel sends the page and the open product or order, so "move this to the next step" works
on an order's page. Before the first message it offers two or three buttons that fit the page: "Add a product" and "Send
a price list" on Products, "What's waiting?" on Orders.

**Cards**

- *Product:* **Add it** or **Change**, which edits the fields right on the card. A required spec that is missing is marked
  on the card and asked about, because without it buyers wouldn't see the product. If the supplier already lists the same
  product, the card says so. The photo becomes the product's picture unless the supplier removes it or it shows a list
  *(my call)*.
- *Price list:* a table with every row editable, rows with a question on top, and **Add 87 products**. Rows with an open
  question stay behind until answered. Each row reports whether it was added; one failing row doesn't stop the rest. Up to
  200 rows at a time *(my call)*.
- *Order:* number, items, total and address (supplier-api gives no buyer name or phone), and **Move to "Confirmed"** when a next step exists.
- After a tap the card shows the result and a link to the product or order, and can't be used twice. After an add, the page
  beside the panel shows the new product.

It answers in the language the supplier writes in; buttons and labels follow the app's language.

## How it works

```
supplier-app / supplier-mobile ──> agent-api ──> Claude
                                       │
                                       ├──> mcp-server ──> supplier-api   (look up, prepare)
                                       └──────────────────> supplier-api   (only after a tap)
```

- **agent-api** (new, like the other APIs): signs people in with the same token and supplier choice, keeps the
  conversations and cards, runs the exchange with Claude and enforces the limits.
- **mcp-server** (new, private, never on the internet): the tools the assistant can use. Reading: search subgroups, a
  subgroup's fields, units, the supplier's products and orders. Preparing: a product card, a price-list table, an order
  move. It has **no tool that saves anything**, so no wording in a chat, photo or file can make it do so. It calls
  supplier-api with the supplier's own token.
- **The tap** goes to agent-api, which sends the stored card to supplier-api as that supplier. All of supplier-api's
  existing rules apply. If the order or catalog changed meanwhile, the card says so.
- Text inside photos and files is treated as data, never as instructions.
- If Claude is slow, down or out of credit, the chat says so and links to the normal form. Nothing else on the site
  depends on it.

## Limits, cost and privacy

- **Model:** Claude Haiku 5.5, the cheapest (owner, 2026-12-29, after a trial on five stock photos: about $0.0014 a product
  against $0.025 for Sonnet 5.6 and $0.06 for Opus 5.6). Admins change it in the admin app's Settings. Reading prices, labels and
  handwriting from real photos is still to be tested before suppliers get it.
- **Cost:** a rough guess of $0.05–0.10 per product and $0.50 per 100-row list. Every exchange's real cost is recorded.
- **Limits** *(my call)*: a daily cost limit per supplier, starting at $1, and a monthly one for everyone, starting at $50.
  Admins see the use, choose the model, change the limits (one person also has daily tokens and is frozen until the next day) and can switch the assistant off, on the admin site's Settings.
- **Files:** up to 10 MB each and 5 per message *(my call)*.
- **Privacy:** messages, photos and order details the assistant looks up go to Anthropic, which keeps them for 30 days for
  this model. Buyers' names and phone numbers are never sent: supplier-api doesn't give them out, only the delivery address. A
  short notice shows on first use. We delete chats and their files after 90 days *(my call)*.

## Approaches considered

1. **Our agent-api runs the exchange, mcp-server is private (picked).** We control approvals, limits and history; more
   code.
2. Anthropic connects to our mcp-server. Less code, but the server must be public and suppliers' tokens pass through
   Anthropic; beta.
3. Anthropic hosts the agent. Least to run; beta, a running-time charge, and chat history is stored there.

## Order of work

0. **Reading test, before the chat screens** (it needs the tools and the exchange with Claude, so those come first): 10–20 real supplier photos and price lists, including handwritten and Tajik ones.
   Measures how often name, price, unit and subgroup come out right, and the cost per model. If Tajik or handwriting is
   poor, we decide what to do before going on.
1. **Part 1:** agent-api, mcp-server, the panel and the mobile screen, orders, and adding one product.
2. **Part 2:** price lists.

Each part gets its own plan and can go live by itself.

## Needed from the owner

- An Anthropic API account with credit; its key goes in `.env` and the server's `deploy/.env`, never in the chat.
- The photos and price lists for the test, with the suppliers' agreement.

## Left to the builder

Table layout, exact tool names, wording in the three languages, how replies stream on each platform, and the panel's
width and motion within the existing components.
