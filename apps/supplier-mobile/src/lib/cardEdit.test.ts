import type { AgentApi, SupplierApi } from '@stroybazaar/api-client';
import { describe, expect, it } from 'vitest';
import { applyEdit, fieldsFrom } from './cardEdit';

const t = (s: string) => ({ en: s, ru: s, tj: s });
type Product = AgentApi['ProductCard'];

const grade: SupplierApi['SupplierSubgroupField'] = {
  key: 'grade', name: t('Grade'), description: null, family: 'P1', fieldType: 'single', unit: null, requirement: 'required', condition: null,
  values: [{ key: 'm400', name: t('M400'), status: 'approved' }], allowSuggestions: true, filter: true, shownOnPage: true, sortOrder: 0,
};
const weight = { ...grade, key: 'weight', name: t('Weight'), fieldType: 'number' as const, requirement: 'optional' as const, values: [] };
const cements = { id: 'cements', name: t('Cement'), fallback: false, path: [{ id: 'a', name: t('Materials') }, { id: 'cements', name: t('Cement') }], labels: [grade, weight] } as unknown as SupplierApi['SupplierSubgroup'];
const units = [{ id: 'bag', name: t('Bag') }] as unknown as SupplierApi['SellUnit'][];

const card: Product = {
  kind: 'product', path: [t('Materials'), t('Cement')], unit: t('Bag'), needs: ['price'], similar: [],
  draft: { name: { en: 'Cement', ru: 'Цемент', tj: 'Семент' }, attributes: t(''), subgroupId: 'cements', unitId: 'bag', specs: { grade: 'm400', weight: 50 }, classNote: null, price: 72.5, priceSource: 'photo', stock: 200, photoId: 'f1' },
};
const edit = (changes: Partial<ReturnType<typeof fieldsFrom>> = {}) => applyEdit(card, { ...fieldsFrom(card.draft, 'ru'), ...changes }, cements, units, 'ru');

describe("changing a product's card", () => {
  it('unchanged fields give the same draft', () => {
    expect(fieldsFrom(card.draft, 'ru')).toMatchObject({ name: 'Цемент', price: '72,5', stock: '200' });
    expect(fieldsFrom(card.draft, 'en').price).toBe('72.5');
    expect(edit()).toEqual({ ok: true, product: { ...card, needs: [] } });
  });

  it("a name changes in the app's language only", () => {
    expect(edit({ name: ' Цемент М400 ' })).toMatchObject({ ok: true, product: { draft: { name: { en: 'Cement', ru: 'Цемент М400', tj: 'Семент' } } } });
  });

  it('a new price is the supplier’s own, no longer read from the photo', () => {
    expect(edit({ price: '1 500' })).toMatchObject({ ok: true, product: { draft: { price: 1500, priceSource: 'typed' } } });
  });

  it('empty fields are still missing, not wrong', () => {
    expect(edit({ price: '', stock: '', unitId: '' })).toMatchObject({ ok: true, product: { needs: ['unit', 'price', 'stock'], unit: null, draft: { price: null, stock: null } } });
  });

  it('names what cannot be read', () => {
    expect(edit({ price: '1,234.5', stock: '1,5' })).toEqual({ ok: false, wrong: ['price', 'stock'] });
    expect(edit({ specs: { grade: 'm400', weight: '50 kg' } })).toEqual({ ok: false, wrong: ['spec:weight'] });
  });

  it('without a section, nothing of its fields is left', () => {
    expect(applyEdit(card, fieldsFrom(card.draft, 'ru'), null, units, 'ru')).toMatchObject({ ok: true, product: { path: [], needs: ['subgroup'], draft: { subgroupId: null, specs: {} } } });
  });

  it('the photo can be left out', () => {
    expect(edit({ photoId: null })).toMatchObject({ ok: true, product: { draft: { photoId: null } } });
  });
});
