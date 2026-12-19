import { describe, expect, it } from 'vitest';
import { catalogEstimate, parseNumber, toQuoteRequest } from './quoteForm';

const tiers = { price: 80, wholesaleTiers: [{ minQty: 100, pricePerUnit: 70 }] };

describe('toQuoteRequest', () => {
  it('builds the request, with the note in every language as the website does', () => {
    expect(toQuoteRequest({ total: '34000', deliveryDays: '2', note: ' ok ' })).toEqual({
      ok: true,
      body: { total: 34000, deliveryDays: 2, note: { en: 'ok', ru: 'ok', tj: 'ok' } },
    });
  });
  it('comma decimal', () => {
    expect(toQuoteRequest({ total: '34 000,50', deliveryDays: '2', note: '' })).toMatchObject({ ok: true, body: { total: 34000.5 } });
  });
  it('rejects a zero, negative or unreadable total', () => {
    expect(toQuoteRequest({ total: '0', deliveryDays: '2', note: '' })).toEqual({ ok: false, field: 'total' });
    expect(toQuoteRequest({ total: 'abc', deliveryDays: '2', note: '' })).toEqual({ ok: false, field: 'total' });
    expect(toQuoteRequest({ total: '', deliveryDays: '2', note: '' })).toEqual({ ok: false, field: 'total' });
  });
  it('rejects negative or fractional delivery days', () => {
    expect(toQuoteRequest({ total: '10', deliveryDays: '-1', note: '' })).toEqual({ ok: false, field: 'deliveryDays' });
    expect(toQuoteRequest({ total: '10', deliveryDays: '1.5', note: '' })).toEqual({ ok: false, field: 'deliveryDays' });
    expect(toQuoteRequest({ total: '10', deliveryDays: '0', note: '' })).toMatchObject({ ok: true, body: { deliveryDays: 0 } });
  });
});

describe('parseNumber', () => {
  it('reads spaces, non-breaking spaces and commas', () => {
    expect(parseNumber('1 234,5')).toBe(1234.5);
    expect(parseNumber('1 234')).toBe(1234);
    expect(parseNumber('78.5')).toBe(78.5);
    expect(parseNumber('1,234.5')).toBeNaN();
    expect(parseNumber('')).toBeNaN();
  });
});

describe('catalogEstimate', () => {
  it('prices the items you list at your catalog and tier prices, skipping the rest', () => {
    const items = [
      { productId: 'a', quantity: 10 },
      { productId: 'b', quantity: 100 },
      { productId: 'x', quantity: 5 },
    ];
    const products = [
      { id: 'a', ...tiers },
      { id: 'b', ...tiers },
    ];
    expect(catalogEstimate(items, products)).toBe(10 * 80 + 100 * 70);
  });
});
