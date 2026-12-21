import type { SupplierApi } from '@stroybazaar/api-client';
import { LOCALES, type LocalizedText } from '@stroybazaar/shared';
import { parseNumber } from './numbers';

export type TierDraft = { minQty: string; pricePerUnit: string };

/** The product form's state: text as typed, so half-typed numbers survive re-renders. */
export type ProductDraft = {
  categoryId: string;
  name: LocalizedText;
  unit: LocalizedText;
  attributes: LocalizedText;
  price: string;
  stock: string;
  /** A link to an image elsewhere; `mediaId` wins when both are set. */
  image: string;
  mediaId: string | null;
  tiers: TierDraft[];
  active: boolean;
};

export type ProductField = 'categoryId' | 'name' | 'unit' | 'attributes' | 'price' | 'stock' | 'image' | 'tiers';

const empty = (): LocalizedText => ({ en: '', ru: '', tj: '' });

export function draftFrom(product?: SupplierApi['Product']): ProductDraft {
  return {
    categoryId: product?.categoryId ?? '',
    name: product ? { ...product.name } : empty(),
    unit: product ? { ...product.unit } : empty(),
    attributes: product ? { ...product.attributes } : empty(),
    price: product ? String(product.price) : '',
    stock: product ? String(product.stock) : '0',
    image: product?.image ?? '',
    mediaId: product?.media?.id ?? null,
    tiers: (product?.wholesaleTiers ?? []).map((tier) => ({ minQty: String(tier.minQty), pricePerUnit: String(tier.pricePerUnit) })),
    active: product?.active ?? true,
  };
}

const trimmed = (text: LocalizedText): LocalizedText | null => {
  const out = { en: text.en.trim(), ru: text.ru.trim(), tj: text.tj.trim() };
  return LOCALES.every((locale) => out[locale]) ? out : null;
};

const isLink = (value: string) => /^https?:\/\/\S+$/i.test(value);

/** The form as an API request (same rules as the website's form), or the first wrong field. */
export function toProductRequest(
  draft: ProductDraft,
): { ok: true; body: SupplierApi['CreateProductRequest'] } | { ok: false; field: ProductField } {
  if (!draft.categoryId) return { ok: false, field: 'categoryId' };
  const name = trimmed(draft.name);
  if (!name) return { ok: false, field: 'name' };
  const unit = trimmed(draft.unit);
  if (!unit) return { ok: false, field: 'unit' };
  const attributes = trimmed(draft.attributes);
  if (!attributes) return { ok: false, field: 'attributes' };
  const price = parseNumber(draft.price);
  if (!(price > 0)) return { ok: false, field: 'price' };
  const stock = parseNumber(draft.stock);
  if (!Number.isInteger(stock) || stock < 0) return { ok: false, field: 'stock' };
  const image = draft.image.trim();
  if (image && !isLink(image)) return { ok: false, field: 'image' };

  const wholesaleTiers: SupplierApi['WholesaleTier'][] = [];
  for (const tier of draft.tiers) {
    // Blank or zero rows are left out, as on the website.
    if (!tier.minQty.trim() && !tier.pricePerUnit.trim()) continue;
    const minQty = parseNumber(tier.minQty);
    const pricePerUnit = parseNumber(tier.pricePerUnit);
    if (minQty === 0 || pricePerUnit === 0) continue;
    if (!Number.isInteger(minQty) || minQty < 1 || !(pricePerUnit > 0)) return { ok: false, field: 'tiers' };
    wholesaleTiers.push({ minQty, pricePerUnit });
  }

  return {
    ok: true,
    body: { categoryId: draft.categoryId, name, unit, attributes, price, stock, image: image || null, mediaId: draft.mediaId, wholesaleTiers, active: draft.active },
  };
}
