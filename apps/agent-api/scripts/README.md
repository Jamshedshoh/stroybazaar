# Reading test

Measures how well Claude turns suppliers' photos into product cards, per model: names, prices, units, subgroups, cost and
time, with Tajik and handwritten samples counted separately. It never saves a product and removes its chats afterwards.

**It spends real money** (at most `--max-usd`, $5 by default) and sends the photos to Anthropic, so ask the suppliers first.

1. Put the photos in a folder **outside the repository**, with an `expected.csv` (Excel's "CSV UTF-8" is fine):

   | file | note | name | price | unit | subgroup | language | handwritten |
   | --- | --- | --- | --- | --- | --- | --- | --- |
   | IMG_1.jpg | 72, 200 мешков | Цемент М400 | 72 | мешок | Цементы | ru | no |
   | IMG_2.jpg | | Регчаки | | | | tj | yes |

   `note` is what the supplier would type with the photo. Leave `price` empty when neither the photo nor the note gives
   one: a card with a price then counts as wrong. `unit` and `subgroup` may be a name or an id, or empty when they don't
   matter. JPEG, PNG or WebP; not HEIC.
2. Set `ANTHROPIC_API_KEY` in `.env`, and start supplier-api: `pnpm --filter @stroybazaar/supplier-api dev`.
3. Run `pnpm --filter @stroybazaar/agent-api reading-test <folder>`, with `--models a,b` or `--max-usd 2` to change them.

The table counts prices that are **wrong** apart from ones left **blank**: a blank one is asked for, a wrong one could go
live. Every answer is written to `results.csv` in the same folder.
