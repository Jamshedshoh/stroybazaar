"use client";

import { createTranslator, type Locale } from "@stroybazaar/shared";
import { createContext, useContext, useMemo } from "react";
import type { WebDictionary } from "@/lib/dictionaries";

const I18nContext = createContext<{ locale: Locale; dictionary: WebDictionary } | null>(null);

export function I18nProvider({
  locale,
  dictionary,
  children,
}: {
  locale: Locale;
  dictionary: WebDictionary;
  children: React.ReactNode;
}) {
  const value = useMemo(() => ({ locale, dictionary }), [locale, dictionary]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const context = useContext(I18nContext);
  if (!context) throw new Error("useI18n must be used inside <I18nProvider>");
  return useMemo(() => {
    const translator = createTranslator(context.dictionary, context.locale);
    // Some Chromium builds omit Tajik ICU data and default to the browser language.
    // Keep the same grouping, decimal separator and somoni suffix as server rendering.
    if (context.locale !== "tj" || Intl.NumberFormat.supportedLocalesOf("tg-TJ").length) return translator;
    const amount = new Intl.NumberFormat("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const count = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 3 });
    return { ...translator, money: (n: number) => amount.format(n) + "\u00a0сом.", number: count.format };
  }, [context]);
}
