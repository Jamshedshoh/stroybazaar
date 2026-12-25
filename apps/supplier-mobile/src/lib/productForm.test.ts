import type { SupplierApi } from '@stroybazaar/api-client';
import { describe, expect, it } from 'vitest';
import { draftFrom, missingFor, toProductRequest, validate, type ProductDraft } from './productForm';

const t = (en: string) => ({ en, ru: `${en} ru`, tj: `${en} tj` });
type Label = SupplierApi['SupplierSubgroupField'];

const label = (key: string, fieldType: Label['fieldType'], extra: Partial<Label> = {}): Label => ({
  key,
  name: t(key),
  description: null,
  family: 'P2',
  fieldType,
  unit: fieldType === 'number' ? 'mm' : null,
  requirement: 'optional',
  condition: null,
  values: ['steel', 'matte', 'polished'].map((v) => ({ key: v, name: t(v), status: 'approved' as const })),
  allowSuggestions: false,
  filter: false,
  shownOnPage: true,
  sortOrder: 0,
  ...extra,
});

const tiles: SupplierApi['SupplierSubgroup'] = {
  id: 'ceramic-porcelain',
  name: t('Ceramic & porcelain tile'),
  path: [],
  fallback: false,
  labels: [
    label('finish', 'single', { requirement: 'required' }),
    label('thickness', 'number'),
    label('colour', 'text'),
    label('material', 'single', { allowSuggestions: true }),
  ],
};

const draft = (patch: Partial<ProductDraft> = {}): ProductDraft => ({
  ...draftFrom(),
  subgroupId: 'ceramic-porcelain',
  unitId: 'm2',
  specs: { finish: 'matte' },
  name: t('Tile'),
  attributes: t('60×60'),
  price: '78',
  stock: '2400',
  ...patch,
});

const product = (patch: Partial<SupplierApi['Product']> = {}) =>
  ({
    id: 'p1',
    subgroupId: 'ceramic-porcelain',
    unitId: 'm2',
    specs: { finish: 'matte', thickness: 8.5 },
    incomplete: false,
    classNote: null,
    catalogNotice: null,
    name: t('Tile'),
    unit: t('m²'),
    attributes: t('60×60'),
    price: 78.5,
    stock: 10,
    image: null,
    media: { id: 'm1', kind: 'library', url: 'http://x/m1', caption: null, textStatus: 'approved' },
    wholesaleTiers: [{ minQty: 100, pricePerUnit: 70 }],
    active: true,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...patch,
  }) as SupplierApi['Product'];

describe('toProductRequest', () => {
  it('builds the request with numbers, trimmed text and the catalog fields', () => {
    const result = toProductRequest(draft({ name: { en: ' Tile ', ru: 'Плитка', tj: 'Сафол' }, mediaId: 'm1' }), tiles);
    expect(result).toEqual({
      ok: true,
      body: {
        name: { en: 'Tile', ru: 'Плитка', tj: 'Сафол' },
        attributes: t('60×60'),
        price: 78,
        stock: 2400,
        image: null,
        mediaId: 'm1',
        wholesaleTiers: [],
        active: true,
        subgroupId: 'ceramic-porcelain',
        unitId: 'm2',
        specs: { finish: 'matte' },
        suggestions: [],
        classNote: null,
      },
    });
  });

  it('toProductRequest converts "12,5" to 12.5 and skips empty specs', () => {
    const result = toProductRequest(draft({ specs: { finish: 'matte', thickness: ' 12,5 ', colour: ' ', material: '' } }), tiles);
    expect(result).toMatchObject({ ok: true, body: { specs: { finish: 'matte', thickness: 12.5 } } });
    expect(toProductRequest(draft({ specs: { finish: 'matte', thickness: '12 mm' } }), tiles)).toEqual({ ok: false, field: 'spec.thickness', error: 'specs.notNumber' });
  });

  it('toProductRequest sends suggestions for suggested labels', () => {
    const result = toProductRequest(draft({ specs: { finish: 'matte', material: 'steel' }, suggestions: { material: ' Titanium ', colour: 'Sand' } }), tiles);
    // The suggestion replaces the single choice; a label that takes none ignores it.
    expect(result).toMatchObject({ ok: true, body: { specs: { finish: 'matte' }, suggestions: [{ label: 'material', text: 'Titanium' }] } });
  });

  it('comma decimal price', () => {
    expect(toProductRequest(draft({ price: '78,5' }), tiles)).toMatchObject({ ok: true, body: { price: 78.5 } });
  });

  it('drops blank or zero tiers, as the website does, and reads the rest', () => {
    const tiers = [
      { minQty: '100', pricePerUnit: '72,5' },
      { minQty: '', pricePerUnit: '' },
      { minQty: '0', pricePerUnit: '70' },
    ];
    expect(toProductRequest(draft({ tiers }), tiles)).toMatchObject({ ok: true, body: { wholesaleTiers: [{ minQty: 100, pricePerUnit: 72.5 }] } });
  });

  it('points at the first wrong field', () => {
    const wrong = (patch: Partial<ProductDraft>, subgroup: SupplierApi['SupplierSubgroup'] | null = tiles) => {
      const result = toProductRequest(draft(patch), subgroup);
      return result.ok ? null : result.field;
    };
    expect(wrong({ subgroupId: '' }, null)).toBe('subgroupId');
    expect(wrong({ unitId: '' })).toBe('unitId');
    // The catch-all subgroup needs to be told what the product is.
    expect(wrong({}, { ...tiles, fallback: true })).toBe('classNote');
    expect(wrong({ classNote: '   ' }, { ...tiles, fallback: true })).toBe('classNote');
    expect(wrong({ name: { en: 'x', ru: ' ', tj: 'x' } })).toBe('name');
    expect(wrong({ attributes: { en: 'x', ru: 'x', tj: '' } })).toBe('attributes');
    expect(wrong({ price: '0' })).toBe('price');
    expect(wrong({ stock: '1.5' })).toBe('stock');
    expect(wrong({ stock: '-1' })).toBe('stock');
    expect(wrong({ image: 'not a link' })).toBe('image');
    expect(wrong({ tiers: [{ minQty: '2.5', pricePerUnit: '70' }] })).toBe('tiers');
    expect(wrong({ tiers: [{ minQty: '10', pricePerUnit: 'abc' }] })).toBe('tiers');
  });

  it('keeps a link to an image elsewhere, and the note of a catch-all subgroup', () => {
    expect(toProductRequest(draft({ image: ' https://example.com/a.jpg ' }), tiles)).toMatchObject({ ok: true, body: { image: 'https://example.com/a.jpg' } });
    expect(toProductRequest(draft({ classNote: ' Cork rolls ' }), { ...tiles, fallback: true })).toMatchObject({ ok: true, body: { classNote: 'Cork rolls' } });
    // Outside a catch-all the note is not sent.
    expect(toProductRequest(draft({ classNote: 'Cork rolls' }), tiles)).toMatchObject({ ok: true, body: { classNote: null } });
  });

  it('round-trips an existing product without resending its catalog fields', () => {
    const existing = product();
    expect(toProductRequest(draftFrom(existing), tiles, existing)).toEqual({
      ok: true,
      body: { name: t('Tile'), attributes: t('60×60'), price: 78.5, stock: 10, image: null, mediaId: 'm1', wholesaleTiers: [{ minQty: 100, pricePerUnit: 70 }], active: true },
    });
    // A changed spec sends them all.
    const changed = { ...draftFrom(existing), specs: { ...draftFrom(existing).specs, thickness: '9' } };
    expect(toProductRequest(changed, tiles, existing)).toMatchObject({ ok: true, body: { subgroupId: 'ceramic-porcelain', specs: { finish: 'matte', thickness: 9 } } });
  });

  it('carries into another subgroup only the values it also offers, as the API does on a move', () => {
    const mosaic: SupplierApi['SupplierSubgroup'] = {
      ...tiles,
      id: 'mosaic',
      labels: [label('finish', 'single', { requirement: 'required', values: [{ key: 'matte', name: t('matte'), status: 'approved' }] }), label('thickness', 'number')],
    };
    const existing = product({ specs: { finish: 'polished', thickness: 8.5 } });
    const moved = { ...draftFrom(existing), subgroupId: 'mosaic' };
    const result = toProductRequest(moved, mosaic, existing);
    expect(result.ok && result.body.specs).toEqual({ thickness: 8.5 });
    expect(missingFor(moved, mosaic, existing)).toEqual(['finish']);
    // A new product (saved as a draft, so its missing finish is allowed): what was set in the subgroup chosen first.
    const fresh = toProductRequest(draft({ subgroupId: 'mosaic', specs: { finish: 'polished', thickness: '9' }, active: false }), mosaic);
    expect(fresh.ok && fresh.body.specs).toEqual({ thickness: 9 });
  });

  it("edits an older product's price without catalog fields (it has no subgroup yet)", () => {
    const older = product({ subgroupId: null, unitId: null, specs: {} });
    const result = toProductRequest({ ...draftFrom(older), price: '80' }, null, older);
    expect(result).toEqual({ ok: true, body: expect.not.objectContaining({ subgroupId: expect.anything() }) });
    expect(result).toMatchObject({ ok: true, body: { price: 80 } });
  });
});

describe('validate', () => {
  it('validate reports missing required specs only when switching on', () => {
    const missingFinish = { specs: {}, active: true };
    // A new product being listed needs its required specs.
    expect(validate(draft(missingFinish), tiles)).toEqual({ field: 'spec.finish', error: 'form.required' });
    // A draft saves anyway.
    expect(validate(draft({ ...missingFinish, active: false }), tiles)).toBeNull();
    // A product already listed stays listed while it is completed.
    expect(validate(draft(missingFinish), tiles, product({ active: true, incomplete: true }))).toBeNull();
    // Switching on a hidden one is checked again.
    expect(validate(draft(missingFinish), tiles, product({ active: false, incomplete: true }))).toEqual({ field: 'spec.finish', error: 'form.required' });
    // A suggested value fills its label.
    const suggested = { ...tiles, labels: [label('material', 'single', { requirement: 'required', allowSuggestions: true })] };
    expect(validate(draft({ specs: {}, suggestions: { material: 'Titanium' } }), suggested)).toBeNull();
  });
});
