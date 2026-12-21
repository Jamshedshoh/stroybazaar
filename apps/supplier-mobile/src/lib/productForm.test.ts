import type { SupplierApi } from '@stroybazaar/api-client';
import { describe, expect, it } from 'vitest';
import { draftFrom, toProductRequest, type ProductDraft } from './productForm';

const t = (en: string) => ({ en, ru: `${en} ru`, tj: `${en} tj` });

const draft = (patch: Partial<ProductDraft> = {}): ProductDraft => ({
  ...draftFrom(),
  categoryId: 'cement',
  name: t('Cement M400'),
  unit: t('bag'),
  attributes: t('50 kg'),
  price: '78',
  stock: '2400',
  ...patch,
});

describe('toProductRequest', () => {
  it('builds the request with numbers and trimmed text', () => {
    const result = toProductRequest(draft({ name: { en: ' Cement ', ru: 'Цемент', tj: 'Семент' }, mediaId: 'm1' }));
    expect(result).toEqual({
      ok: true,
      body: {
        categoryId: 'cement',
        name: { en: 'Cement', ru: 'Цемент', tj: 'Семент' },
        unit: t('bag'),
        attributes: t('50 kg'),
        price: 78,
        stock: 2400,
        image: null,
        mediaId: 'm1',
        wholesaleTiers: [],
        active: true,
      },
    });
  });

  it('comma decimal', () => {
    expect(toProductRequest(draft({ price: '78,5' }))).toMatchObject({ ok: true, body: { price: 78.5 } });
  });

  it('drops blank or zero tiers, as the website does, and reads the rest', () => {
    const tiers = [
      { minQty: '100', pricePerUnit: '72,5' },
      { minQty: '', pricePerUnit: '' },
      { minQty: '0', pricePerUnit: '70' },
    ];
    expect(toProductRequest(draft({ tiers }))).toMatchObject({ ok: true, body: { wholesaleTiers: [{ minQty: 100, pricePerUnit: 72.5 }] } });
  });

  it('points at the first wrong field', () => {
    expect(toProductRequest(draft({ categoryId: '' }))).toEqual({ ok: false, field: 'categoryId' });
    expect(toProductRequest(draft({ name: { en: 'x', ru: ' ', tj: 'x' } }))).toEqual({ ok: false, field: 'name' });
    expect(toProductRequest(draft({ unit: { en: '', ru: 'x', tj: 'x' } }))).toEqual({ ok: false, field: 'unit' });
    expect(toProductRequest(draft({ attributes: { en: 'x', ru: 'x', tj: '' } }))).toEqual({ ok: false, field: 'attributes' });
    expect(toProductRequest(draft({ price: '0' }))).toEqual({ ok: false, field: 'price' });
    expect(toProductRequest(draft({ stock: '1.5' }))).toEqual({ ok: false, field: 'stock' });
    expect(toProductRequest(draft({ stock: '-1' }))).toEqual({ ok: false, field: 'stock' });
    expect(toProductRequest(draft({ image: 'not a link' }))).toEqual({ ok: false, field: 'image' });
    expect(toProductRequest(draft({ tiers: [{ minQty: '2.5', pricePerUnit: '70' }] }))).toEqual({ ok: false, field: 'tiers' });
    expect(toProductRequest(draft({ tiers: [{ minQty: '10', pricePerUnit: 'abc' }] }))).toEqual({ ok: false, field: 'tiers' });
  });

  it('keeps a link to an image elsewhere', () => {
    expect(toProductRequest(draft({ image: ' https://example.com/a.jpg ' }))).toMatchObject({ ok: true, body: { image: 'https://example.com/a.jpg' } });
  });

  it('round-trips an existing product', () => {
    const product = {
      id: 'p1',
      categoryId: 'cement',
      name: t('Cement'),
      unit: t('bag'),
      attributes: t('50 kg'),
      price: 78.5,
      stock: 10,
      image: null,
      media: { id: 'm1', kind: 'library', url: 'http://x/m1', caption: null, textStatus: 'approved' },
      wholesaleTiers: [{ minQty: 100, pricePerUnit: 70 }],
      active: false,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    } as SupplierApi['Product'];
    expect(toProductRequest(draftFrom(product))).toEqual({
      ok: true,
      body: {
        categoryId: 'cement',
        name: t('Cement'),
        unit: t('bag'),
        attributes: t('50 kg'),
        price: 78.5,
        stock: 10,
        image: null,
        mediaId: 'm1',
        wholesaleTiers: [{ minQty: 100, pricePerUnit: 70 }],
        active: false,
      },
    });
  });
});
