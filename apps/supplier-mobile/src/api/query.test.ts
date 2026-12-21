import { describe, expect, it } from 'vitest';
import { query } from './query';

describe('query', () => {
  it('is empty without values', () => {
    expect(query({})).toBe('');
    expect(query({ a: undefined, b: '' })).toBe('');
  });
  it('joins and encodes values', () => {
    expect(query({ status: 'placed', active: false, n: 2 })).toBe('?status=placed&active=false&n=2');
    expect(query({ q: 'a&b c', city: 'Хуҷанд' })).toBe('?q=a%26b%20c&city=%D0%A5%D1%83%D2%B7%D0%B0%D0%BD%D0%B4');
  });
});
