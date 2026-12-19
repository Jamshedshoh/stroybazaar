import { cityName, type City, type Locale } from '@stroybazaar/shared';

/** Short order reference, as on the website: "K3V9QA". */
export const shortId = (id: string) => id.slice(-6).toUpperCase();

export const cityLabel = (city: string, locale: Locale) => cityName(city as City, locale) ?? city;
