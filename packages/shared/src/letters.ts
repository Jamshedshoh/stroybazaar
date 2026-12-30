import type { Locale } from "./locales";

/** One button of the letter row. `key` goes in links; `label` is what the buyer sees. */
export type Letter = { key: string; label: string };

const DIGITS: Letter = { key: "0", label: "0–9" };

// Each word is one button; a button with several letters finds names starting with any of them.
// Letters no word starts with (ъ, ь, Russian ы) have no button.
const ROWS: Record<Locale, string[]> = {
  en: "a b c d e f g h i j k l m n o p q r s t u v w x y z".split(" "),
  ru: "а б в г д е ё ж з и й к л м н о п р с т у ф х ц ч ш щ э ю я".split(" "),
  tj: "а б в гғ д е ё ж з иӣй к қ л м н о п р с т у ӯ ф хҳ чҷ ш э ю я".split(" "),
};

// Latin starts as Tajik or Russian letters, longest first. `ц`, `щ`, `ҳ`, `ҷ`, `қ` and `ғ` are then
// moved by FALLBACK in the language that doesn't have them.
const LATIN_STARTS: [string, string][] = [
  ["shch", "щ"],
  ["sh", "ш"], ["ch", "ч"], ["zh", "ж"], ["kh", "х"], ["ts", "ц"], ["gh", "ғ"],
  ["yo", "ё"], ["yu", "ю"], ["ya", "я"],
  ["ce", "ц"], ["ci", "ц"], ["cy", "ц"],
  ["a", "а"], ["b", "б"], ["c", "к"], ["d", "д"], ["e", "е"], ["f", "ф"], ["g", "г"], ["h", "ҳ"], ["i", "и"],
  ["j", "ҷ"], ["k", "к"], ["l", "л"], ["m", "м"], ["n", "н"], ["o", "о"], ["p", "п"], ["q", "қ"], ["r", "р"], ["s", "с"],
  ["t", "т"], ["u", "у"], ["v", "в"], ["w", "в"], ["x", "к"], ["y", "й"], ["z", "з"],
];

// Hermes, the mobile app's engine, may not support \p{…} in regular expressions, so letters are told by their case.
const isWordChar = (c: string) => c.toLowerCase() !== c.toUpperCase() || (c >= "0" && c <= "9");

/** A name from its first letter or digit on, in lower case, with й and ё as single characters. */
function wordStart(name: string): string {
  const chars = [...name.normalize("NFC").toLowerCase()];
  const start = chars.findIndex(isWordChar);
  return start < 0 ? "" : chars.slice(start).join("");
}

const FALLBACK: Record<"ru" | "tj", Record<string, string>> = {
  ru: { ғ: "г", қ: "к", ҳ: "х", ҷ: "ч", ӯ: "у", ӣ: "и", ы: "и" },
  tj: { ц: "с", щ: "ш", ы: "и" },
};

// The first letter of each Cyrillic letter's transliteration (ж = zh, х = kh, ц = ts, ю = yu…).
const TO_LATIN: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", ғ: "g", д: "d", е: "e", ё: "y", ж: "z", з: "z", и: "i", ӣ: "i", й: "y", к: "k", қ: "q",
  л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ӯ: "u", ф: "f", х: "k", ҳ: "h", ц: "t", ч: "c",
  ҷ: "j", ш: "s", щ: "s", ы: "y", э: "e", ю: "y", я: "y",
};

/** The letter buttons for a language, in its alphabet's order, then digits. */
export function letterRow(locale: Locale): Letter[] {
  return [...ROWS[locale].map((group) => ({ key: group[0]!, label: [...group.toUpperCase()].join(" ") })), DIGITS];
}

const keyOf = (letter: string, locale: Locale) => ROWS[locale].find((group) => group.includes(letter))?.[0] ?? null;

/**
 * The key of the button a name goes under, or null when it has none. Names in the other script go by
 * their transliteration: "Knauf" is under К in Russian, "Кабель" under K in English.
 */
export function letterOf(name: string, locale: Locale): string | null {
  const start = wordStart(name);
  if (!start) return null;
  if (/^[0-9]/.test(start)) return DIGITS.key;
  const first = start[0]!;
  if (locale === "en") return keyOf(TO_LATIN[first] ?? first.normalize("NFD")[0]!, locale);
  // Accents are dropped from Latin starts only: й and ё are letters of their own.
  const latin = start.slice(0, 4).normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  // J is Ҷ in Tajik but Ж in Russian, where Ҷ itself goes under Ч.
  if (locale === "ru" && latin[0] === "j") return "ж";
  const letter = LATIN_STARTS.find(([from]) => latin.startsWith(from))?.[1] ?? first;
  return keyOf(FALLBACK[locale][letter] ?? letter, locale);
}

/** A letter from a link as a key of this language's row; undefined when the row doesn't have it. */
export function readLetter(value: string | undefined, locale: Locale): string | undefined {
  const letter = value?.trim().normalize("NFC").toLowerCase();
  if (!letter || [...letter].length !== 1) return undefined;
  return letter === DIGITS.key ? letter : (keyOf(letter, locale) ?? undefined);
}

// Our own order, as phones' Intl support for Tajik varies.
const ORDER = new Map([..."0123456789abcdefghijklmnopqrstuvwxyzабвгғдеёжзиӣйкқлмнопрстуӯфхҳцчҷшщъыьэюя"].map((c, i) => [c, i]));
const rank = (c: string) => ORDER.get(c) ?? (isWordChar(c) ? 1000 + c.codePointAt(0)! : -1);

/** Alphabetical order for names in Latin, Russian or Tajik letters. */
export function compareNames(a: string, b: string): number {
  const [left, right] = [a, b].map((s) => [...wordStart(s)]) as [string[], string[]];
  for (let i = 0; i < Math.min(left.length, right.length); i++) {
    const order = rank(left[i]!) - rank(right[i]!);
    if (order) return order;
  }
  return left.length - right.length;
}

/** The items under a letter, by name; all of them, in the order given, without a letter. */
export function byLetter<T>(items: T[], nameOf: (item: T) => string, letter: string | undefined, locale: Locale): T[] {
  if (!letter) return items;
  return items.filter((item) => letterOf(nameOf(item), locale) === letter).sort((a, b) => compareNames(nameOf(a), nameOf(b)));
}
