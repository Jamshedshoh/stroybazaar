import type { Locale } from "@stroybazaar/shared";

/** Short human-friendly order reference, e.g. "K3V9QA". */
export const shortId = (id: string) => id.slice(-6).toUpperCase();

const pluralRu = new Intl.PluralRules("ru");
const forms: Record<string, [string, string, string]> = {
  "мешок": ["мешок", "мешка", "мешков"],
  "тонна": ["тонна", "тонны", "тонн"],
};

// Supplier units can also be free-form abbreviations like m², which stay unchanged.
export function countUnit(unit: string, count: number, locale: Locale, afterFrom = false) {
  const lower = unit.toLowerCase();
  if (locale === "en" && ["bag", "ton", "piece"].includes(lower)) return lower + (count === 1 ? "" : "s");
  if (locale !== "ru" || !Object.hasOwn(forms, lower)) return unit;
  const plural = pluralRu.select(count);
  const [one, few, many] = forms[lower]!;
  if (afterFrom) return plural === "one" ? few : many;
  return plural === "one" ? one : plural === "many" ? many : few;
}
