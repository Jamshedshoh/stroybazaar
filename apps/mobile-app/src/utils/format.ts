import i18n from '@/i18n';
import { CITY_NAMES } from '@stroybazaar/shared';
import type { City, Language, LocalizedText, Product } from '@/types';

export function localize(value?: LocalizedText): string {
  if (!value) return '';
  const lang = (i18n.language?.split('-')[0] ?? 'en') as Language;
  return value[lang] || value.en || '';
}

/** A city's name in the app's language. */
export function cityLabel(city: City): string {
  return localize(CITY_NAMES[city]);
}

export function formatMoney(value: number): string {
  const formatted = new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 2,
  }).format(value);
  return `${formatted} TJS`;
}

/** A date and time, such as when a message was sent. */
export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(i18n.language === 'tj' ? 'en-GB' : i18n.language, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString(i18n.language === 'tj' ? 'en-GB' : i18n.language, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function getWholesaleTier(product: Product, quantity: number) {
  return [...product.wholesaleTiers]
    .sort((a, b) => b.minQty - a.minQty)
    .find((tier) => quantity >= tier.minQty);
}

export function getUnitPrice(product: Product, quantity: number): number {
  return getWholesaleTier(product, quantity)?.pricePerUnit ?? product.price;
}

/**
 * The unit price with the product's deal, as an estimate for display (the cart asks the server):
 * a percent comes off the retail or tier price; a sale price counts only where it is lower.
 */
export function getDealUnitPrice(product: Product, quantity: number): number {
  const base = getUnitPrice(product, quantity);
  const deal = product.deal;
  if (!deal) return base;
  if (deal.kind === 'percent' && deal.percent) return Math.round(base * (100 - deal.percent)) / 100;
  if (deal.kind === 'fixedPrice' && deal.salePrice !== null) return Math.min(base, deal.salePrice);
  return base;
}

/** The deal's percent off retail, for its badge (a sale price shows its own percent). */
export function dealPercent(product: Product): number | null {
  if (!product.deal || product.dealPrice === null) return null;
  if (product.deal.kind === 'percent' && product.deal.percent) return product.deal.percent;
  return Math.round((1 - product.dealPrice / product.price) * 100);
}

/** A calendar day (YYYY-MM-DD), shown as that day wherever the phone is. */
export function formatDay(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return day;
  return date.toLocaleDateString(i18n.language === 'tj' ? 'en-GB' : i18n.language, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}
