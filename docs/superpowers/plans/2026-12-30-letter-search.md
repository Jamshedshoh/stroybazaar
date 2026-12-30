# Letter Search Implementation Plan

**Goal:** A row of letters under the catalog search lists products by first letter.

**Architecture:** One pure module in `packages/shared` decides each name's letter; the website and the
mobile app apply it to the product list they already get from the API.

**Spec:** docs/superpowers/specs/2026-12-30-letter-search-design.md

## Review Focus

- Decomposed characters (и + breve) and leading quotes still find the right letter.
- A `?letter=` from another language, or nonsense, is ignored.
- Changing filters or searching keeps the letter; a letter left empty by that can still be cleared.
- A name in neither script stays under "All" only.

## Tasks

- [x] **1. Shared rule**, `packages/shared/src/letters.ts` + `letters.test.ts` (test first):
  `letterRow(locale): Letter[]`, `letterOf(name, locale): string | null`,
  `readLetter(value, locale): string | undefined`, `compareNames(a, b): number`,
  `byLetter(items, nameOf, letter, locale)`. `CatalogQuery` gains `letter`.
- [x] **2. Website:** `components/letter-row.tsx`, both catalog pages, `catalogHref`, the filters form.
- [x] **3. Mobile app:** `components/LetterRow.tsx`, `CatalogScreen`.
- [x] **4. Verify:** shared tests, typecheck, the pages in all three languages.
