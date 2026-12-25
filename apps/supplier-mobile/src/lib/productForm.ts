import type { SupplierApi } from '@stroybazaar/api-client';
import { LOCALES, missingSpecs, specsFromFields, type LocalizedText, type TypeLabel } from '@stroybazaar/shared';
import { parseNumber } from './numbers';

export type TierDraft = { minQty: string; pricePerUnit: string };
/** A spec as the form holds it: a value key (or keys), a number as typed, yes / no, or text. */
export type SpecDraft = string | string[] | boolean;

/** The product form's state: text as typed, so half-typed numbers survive re-renders. */
export type ProductDraft = {
  /** What the product is; empty for a product filed before the catalog had types. */
  productTypeId: string;
  unitId: string;
  /** What the product is, for a category's catch-all ("Other …") type. */
  typeNote: string;
  specs: Record<string, SpecDraft>;
  /** A value typed for a label whose list has nothing that fits, by label. */
  suggestions: Record<string, string>;
  name: LocalizedText;
  attributes: LocalizedText;
  price: string;
  stock: string;
  /** A link to an image elsewhere; `mediaId` wins when both are set. */
  image: string;
  mediaId: string | null;
  tiers: TierDraft[];
  active: boolean;
};

export type ProductField = 'productTypeId' | 'unitId' | 'typeNote' | `spec.${string}` | 'name' | 'attributes' | 'price' | 'stock' | 'image' | 'tiers';
/** The message for a wrong field (a dictionary key). */
export type FieldError = 'form.required' | 'products.localizedHint' | 'form.positiveNumber' | 'form.wholeNumber' | 'form.link' | 'form.tiers' | 'specs.notNumber';

type ProductType = SupplierApi['SupplierProductType'];
type Product = SupplierApi['Product'];

const empty = (): LocalizedText => ({ en: '', ru: '', tj: '' });

export function draftFrom(product?: Product): ProductDraft {
  return {
    productTypeId: product?.productTypeId ?? '',
    unitId: product?.unitId ?? '',
    typeNote: product?.typeNote ?? '',
    specs: Object.fromEntries(Object.entries(product?.specs ?? {}).map(([key, value]) => [key, typeof value === 'number' ? String(value) : value])),
    suggestions: {},
    name: product ? { ...product.name } : empty(),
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

export const toTypeLabel = (label: SupplierApi['SupplierTypeLabel']): TypeLabel => ({ ...label, values: label.values.map((v) => v.key) });

/** The specs and suggestions as the API takes them, read with the same rules as the website's form. */
export function readSpecs(draft: ProductDraft, type: ProductType) {
  const fields: Record<string, string | string[]> = {};
  for (const [key, value] of Object.entries(draft.specs)) fields[`spec.${key}`] = typeof value === 'boolean' ? String(value) : value;
  for (const [key, text] of Object.entries(draft.suggestions)) fields[`suggest.${key}`] = text;
  return specsFromFields(fields, type.labels);
}

/** The required labels still empty (a suggested value fills its label). */
export const missingFor = (draft: ProductDraft, type: ProductType) => missingSpecs(type.labels.map(toTypeLabel), readSpecs(draft, type));

/** The catalog part, compared without empty values or key order. */
const catalogKey = (draft: ProductDraft) => {
  const filled = (record: Record<string, unknown>) =>
    Object.entries(record)
      .filter(([, v]) => !(v === '' || (Array.isArray(v) && v.length === 0) || (typeof v === 'string' && !v.trim())))
      .sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify([draft.productTypeId, draft.unitId, draft.typeNote.trim(), filled(draft.specs), filled(draft.suggestions)]);
};

type Result = { ok: true; body: SupplierApi['CreateProductRequest'] } | { ok: false; field: ProductField; error: FieldError };

/**
 * The form as an API request (same rules as the website's form), or the first wrong field.
 * `type` is the chosen product type with its labels; `original` the product being edited. Its
 * catalog fields are sent only when new or changed, so editing the price of an older product runs
 * no catalog checks. Switching a product on needs its required specs; a draft saves anyway.
 */
export function toProductRequest(draft: ProductDraft, type: ProductType | null, original?: Product): Result {
  const fail = (field: ProductField, error: FieldError): Result => ({ ok: false, field, error });
  const sendCatalog = !original || catalogKey(draft) !== catalogKey(draftFrom(original));
  let catalog: Partial<SupplierApi['CreateProductRequest']> = {};
  if (sendCatalog) {
    if (!draft.productTypeId || !type || type.id !== draft.productTypeId) return fail('productTypeId', 'form.required');
    if (!draft.unitId) return fail('unitId', 'form.required');
    const typeNote = draft.typeNote.trim();
    if (type.fallback && !typeNote) return fail('typeNote', 'form.required');
    const read = readSpecs(draft, type);
    const notNumber = type.labels.find((l) => l.fieldType === 'number' && typeof read.specs[l.key] === 'string');
    if (notNumber) return fail(`spec.${notNumber.key}`, 'specs.notNumber');
    catalog = { productTypeId: type.id, unitId: draft.unitId, specs: read.specs, suggestions: read.suggestions, typeNote: type.fallback ? typeNote : null };
  }

  const name = trimmed(draft.name);
  if (!name) return fail('name', 'products.localizedHint');
  const attributes = trimmed(draft.attributes);
  if (!attributes) return fail('attributes', 'products.localizedHint');
  const price = parseNumber(draft.price);
  if (!(price > 0)) return fail('price', 'form.positiveNumber');
  const stock = parseNumber(draft.stock);
  if (!Number.isInteger(stock) || stock < 0) return fail('stock', 'form.wholeNumber');
  const image = draft.image.trim();
  if (image && !isLink(image)) return fail('image', 'form.link');

  const wholesaleTiers: SupplierApi['WholesaleTier'][] = [];
  for (const tier of draft.tiers) {
    // Blank or zero rows are left out, as on the website.
    if (!tier.minQty.trim() && !tier.pricePerUnit.trim()) continue;
    const minQty = parseNumber(tier.minQty);
    const pricePerUnit = parseNumber(tier.pricePerUnit);
    if (minQty === 0 || pricePerUnit === 0) continue;
    if (!Number.isInteger(minQty) || minQty < 1 || !(pricePerUnit > 0)) return fail('tiers', 'form.tiers');
    wholesaleTiers.push({ minQty, pricePerUnit });
  }

  // Only switching on is checked, as the API does: a listed product stays listed while it is completed.
  if (draft.active && !original?.active && type && type.id === draft.productTypeId) {
    const missing = missingFor(draft, type);
    if (missing.length) return fail(`spec.${missing[0]}`, 'form.required');
  }

  return {
    ok: true,
    body: { name, attributes, price, stock, image: image || null, mediaId: draft.mediaId, wholesaleTiers, active: draft.active, ...catalog },
  };
}

/** The first wrong field and its message, or null when the form can be sent. */
export function validate(draft: ProductDraft, type: ProductType | null, original?: Product): { field: ProductField; error: FieldError } | null {
  const result = toProductRequest(draft, type, original);
  return result.ok ? null : { field: result.field, error: result.error };
}
