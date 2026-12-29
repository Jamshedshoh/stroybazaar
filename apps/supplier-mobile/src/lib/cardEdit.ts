import type { AgentApi, SupplierApi } from '@stroybazaar/api-client';
import { productNeeds, specsForMove, specsFromFields, type Locale } from '@stroybazaar/shared';
import { parseNumber } from './numbers';
import { toSubgroupField, type SpecDraft } from './productForm';

type Product = AgentApi['ProductCard'];
type Subgroup = SupplierApi['SupplierSubgroup'];

/** The assistant's product as its card's form holds it: numbers as typed, the name in the app's language. */
export type CardFields = {
  name: string;
  subgroupId: string;
  unitId: string;
  classNote: string;
  specs: Record<string, SpecDraft>;
  price: string;
  stock: string;
  photoId: string | null;
};

const typed = (value: number | null, locale: Locale) => (value === null ? '' : locale === 'en' ? String(value) : String(value).replace('.', ','));

export const fieldsFrom = (draft: Product['draft'], locale: Locale): CardFields => ({
  name: draft.name[locale],
  subgroupId: draft.subgroupId ?? '',
  unitId: draft.unitId ?? '',
  classNote: draft.classNote ?? '',
  specs: Object.fromEntries(Object.entries(draft.specs).map(([key, value]) => [key, typeof value === 'number' ? typed(value, locale) : (value as SpecDraft)])),
  price: typed(draft.price, locale),
  stock: draft.stock === null ? '' : String(draft.stock),
  photoId: draft.photoId,
});

/** The specs that the chosen subgroup uses and offers, as on a move. */
export const specsOf = (fields: CardFields, subgroup: Subgroup) => specsForMove(fields.specs, subgroup.labels.map(toSubgroupField));

function readSpecs(fields: CardFields, subgroup: Subgroup) {
  const form = Object.entries(specsOf(fields, subgroup)).map(([key, value]) => [`spec.${key}`, typeof value === 'boolean' ? String(value) : value]);
  return specsFromFields(Object.fromEntries(form) as Record<string, string | string[]>, subgroup.labels).specs;
}

/**
 * The card with the supplier's changes and what it still lacks, by the website's rules; or the fields that can't be
 * read (`price`, `stock`, `spec:<label>`). An empty field is only missing.
 */
export function applyEdit(card: Product, fields: CardFields, subgroup: Subgroup | null, units: SupplierApi['SellUnit'][], locale: Locale): { ok: true; product: Product } | { ok: false; wrong: string[] } {
  const price = fields.price.trim() ? parseNumber(fields.price) : null;
  const stock = fields.stock.trim() ? parseNumber(fields.stock) : null;
  const specs = subgroup ? readSpecs(fields, subgroup) : {};
  const wrong = [
    ...(price !== null && !(price > 0) ? ['price'] : []),
    ...(stock !== null && !(Number.isInteger(stock) && stock >= 0) ? ['stock'] : []),
    ...(subgroup?.labels ?? []).filter((l) => l.fieldType === 'number' && typeof specs[l.key] === 'string').map((l) => `spec:${l.key}`),
  ];
  if (wrong.length) return { ok: false, wrong };

  const unit = units.find((u) => u.id === fields.unitId);
  const draft: Product['draft'] = {
    ...card.draft,
    name: { ...card.draft.name, [locale]: fields.name.trim() },
    subgroupId: subgroup?.id ?? null,
    unitId: unit?.id ?? null,
    specs,
    classNote: subgroup?.fallback ? fields.classNote.trim() || null : null,
    price,
    priceSource: price === card.draft.price ? card.draft.priceSource : 'typed',
    stock,
    photoId: fields.photoId,
  };
  return {
    ok: true,
    product: {
      ...card,
      draft,
      path: subgroup?.path.map((node) => node.name) ?? [],
      unit: unit?.name ?? null,
      needs: productNeeds(draft, subgroup?.labels.map(toSubgroupField) ?? [], subgroup?.fallback),
    },
  };
}
