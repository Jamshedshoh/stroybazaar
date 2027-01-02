import { DEFAULT_LOCALE, LOCALES, type Locale } from "./locales";

export type LocalizedText = Record<Locale, string>;
export type Dictionary = Record<string, string>;

// BCP 47 tags for Intl. The API uses "tj" for Tajik; Intl knows it as "tg".
const INTL_TAGS: Record<Locale, string> = { tj: "tg-TJ", ru: "ru-RU", en: "en-US" };

export const isLocale = (value: unknown): value is Locale => LOCALES.includes(value as Locale);

/** The text in `locale`, falling back to Russian, then any non-empty value. */
export function pickText(text: LocalizedText | null | undefined, locale: Locale) {
  if (!text) return "";
  return text[locale] || text[DEFAULT_LOCALE] || Object.values(text).find(Boolean) || "";
}

export function createTranslator<D extends Dictionary>(dictionary: D, locale: Locale) {
  const tag = INTL_TAGS[locale];
  // Chrome has no Tajik formats and would write English ones over what the server wrote. Russian numbers look the same.
  const numberTag = locale === "tj" ? INTL_TAGS.ru : tag;
  const somoni = new Intl.NumberFormat(numberTag, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const money = locale === "tj" ? { format: (amount: number) => `${somoni.format(amount)}\u00a0сом.` } : new Intl.NumberFormat(tag, { style: "currency", currency: "TJS", maximumFractionDigits: 2 });
  const number = new Intl.NumberFormat(numberTag, { maximumFractionDigits: 3 });
  const date = new Intl.DateTimeFormat(tag, { dateStyle: "medium" });
  const dateTime = new Intl.DateTimeFormat(tag, { dateStyle: "medium", timeStyle: "short" });
  const time = new Intl.DateTimeFormat(tag, { timeStyle: "short" });
  const tajikTime = new Intl.DateTimeFormat(tag, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Dushanbe" });
  // A calendar day (YYYY-MM-DD) is the same day everywhere: format it in UTC, not the machine's zone.
  const day = new Intl.DateTimeFormat(tag, { dateStyle: "medium", timeZone: "UTC" });
  const month = new Intl.DateTimeFormat(tag, { month: "long", year: "numeric", timeZone: "UTC" });
  // 1 January 2024 was a Monday: the seven days from it name the weekdays in calendar order.
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    new Intl.DateTimeFormat(tag, { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, 1 + i))),
  );

  return {
    locale,
    /** `t("key", { name: "x" })` replaces `{name}` in the string. */
    t: (key: keyof D & string, vars?: Record<string, string | number>) => {
      const template = dictionary[key] ?? key;
      return vars ? template.replace(/\{(\w+)\}/g, (_, name) => String(vars[name] ?? `{${name}}`)) : template;
    },
    text: (value: LocalizedText | null | undefined) => pickText(value, locale),
    /** An amount in TJS, or in `currency` (ISO 4217), such as a USD SMS balance. */
    money: (amount: number, currency = "TJS") =>
      (currency === "TJS" ? money : new Intl.NumberFormat(tag, { style: "currency", currency, maximumFractionDigits: 2 })).format(amount),
    number: (value: number) => number.format(value),
    date: (value: string | Date) => date.format(new Date(value)),
    dateTime: (value: string | Date) => dateTime.format(new Date(value)),
    /** A day and time in Tajikistan, such as "Dec 31, 1:15 AM", wherever the page is made: for appointments. */
    tajikTime: (value: string | Date) => tajikTime.format(new Date(value)),
    /** The time of day alone, such as "14:33". */
    time: (value: string | Date) => time.format(new Date(value)),
    /** A YYYY-MM-DD day, such as a campaign's first or last day. */
    day: (value: string) => day.format(new Date(`${value}T00:00:00Z`)),
    /** A calendar's heading for a YYYY-MM month, such as "January 2027"; capitalised, as Russian writes it in lower case. */
    month: (value: string) => {
      const name = month.format(new Date(`${value}-01T00:00:00Z`));
      return name.charAt(0).toLocaleUpperCase(tag) + name.slice(1);
    },
    /** Short weekday names, Monday first. */
    weekdays: () => weekdays,
  };
}

export type Translator<D extends Dictionary> = ReturnType<typeof createTranslator<D>>;
