import { createTranslator, type Locale, type Translator } from '@stroybazaar/shared';
import { useMemo } from 'react';
import { useLocale } from '@/store/locale';
import { dictionaries, type DriverAppDictionary } from './dictionaries';

export type T = Translator<DriverAppDictionary>;
export type TextKey = keyof DriverAppDictionary & string;

export const translator = (locale: Locale): T => createTranslator(dictionaries[locale], locale);

/** Text, money and dates in the app's current language. */
export function useT(): T {
  const locale = useLocale((state) => state.locale);
  return useMemo(() => translator(locale), [locale]);
}
