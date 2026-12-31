# Letter search: design

Status: approved 2026-12-30, with the joined Tajik letters

## Intent

Buyers find products by their first letter, without typing. A row of letters sits under the search
box; tapping one lists the products whose name starts with it.

## Behaviour

- **Where:** the main catalog and every category page, on the buyer website (`apps/app`) and the
  mobile app (`apps/mobile-app`).
- **Labels follow the buyer's language**, in that alphabet's own order:
  - English: A to Z
  - Russian: А Б В Г Д Е Ё Ж З И Й К Л М Н О П Р С Т У Ф Х Ц Ч Ш Щ Э Ю Я
  - Tajik: А Б В **ГҒ** Д Е Ё Ж З **ИӢЙ** **КҚ** Л М Н О П Р С Т У Ӯ Ф **ХҲ** **ЧҶ** Ш Э Ю Я. The joined
    letters are one button that finds names starting with any of them.
  - Left out because words don't start with them: Ъ, Ы, Ь (Russian), Ъ (Tajik).
  - Every row ends with 0–9, for names starting with a digit.
- **Names in the other script are matched by transliteration.** There are no extra Latin letters in
  the Russian and Tajik rows: К finds "Кнауф" and "Knauf", Ш finds "Шпаклёвка" and "Sheetrock". In
  English, a name written only in Cyrillic goes under its transliteration: "Кабель" under K.
- **Tapping** a letter lists matches in alphabetical order of the name on screen. "All", or a second
  tap, clears it. A price sort chosen in the mobile app wins over alphabetical order.
- **Combines** with city, search text, filters and price range.
- **Empty letters** are greyed out and can't be tapped.
- **Small screens:** the row scrolls sideways.

## Transliteration

The longest match at the start of the name wins, so "Sh" is tried before "S".

| Latin start | Russian | Tajik |
|---|---|---|
| shch | Щ | Ш |
| sh, ch, zh, kh | Ш, Ч, Ж, Х | Ш, ЧҶ, Ж, ХҲ |
| ts | Ц | С |
| yo, yu, ya | Ё, Ю, Я | Ё, Ю, Я |
| gh | Г | ГҒ |
| ce, ci, cy | Ц | С |
| c (otherwise) | К | К |
| h | Х | ХҲ |
| j | Ж | ЧҶ |
| q | К | КҚ |
| w | В | В |
| x | К | К |
| other single letters | the usual equivalent (b Б, d Д, e Е, k К, y Й) | the same (i, y ИӢЙ; g ГҒ; k КҚ) |

Cyrillic letters missing from the Tajik row: Ц goes under С, Щ under Ш, Ы under ИӢЙ. Tajik letters in
the Russian row: Ғ under Г, Қ under К, Ҳ under Х, Ҷ under Ч, Ӯ under У, Ӣ under И.
Leading quotes, spaces and punctuation are skipped.

## Approaches

1. **One shared rule, applied by both apps to the product list (chosen).** Lives in
   `packages/shared`. No API or database change. The website's main catalog page loads the full
   product list to know which letters to grey out, as the mobile app already does.
2. **A letter filter in the API.** Better for a much larger catalog; more work now.
3. **Reusing the text search.** Rejected: it matches the middle of words.

## Builder's calls

- The website keeps the letter in the link (`?letter=`), so pages can be shared and Back works; an
  unknown letter is ignored.
- Sponsored products stay on top only when they match the letter.
- Unit tests cover the shared rule in all three languages.

## Not included

Letters in the supplier apps, the admin site, the supplier list or the quote request search.
