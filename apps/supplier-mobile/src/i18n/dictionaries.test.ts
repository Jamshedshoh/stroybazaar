import { describe, expect, it } from 'vitest';
// The supplier website's wording, which the app keeps (read only by this test).
import { dictionaries as website } from '../../../supplier-app/src/lib/dictionaries';
import { dictionaries } from './dictionaries';

const { en, ru, tj } = dictionaries;

describe('dictionaries', () => {
  it('has the same keys in en, ru and tj', () => {
    const keys = Object.keys(en).sort();
    expect(Object.keys(ru).sort()).toEqual(keys);
    expect(Object.keys(tj).sort()).toEqual(keys);
  });

  it('keeps every website key with the website text, in every language', () => {
    for (const locale of ['en', 'ru', 'tj'] as const) {
      for (const [key, text] of Object.entries(website[locale])) {
        expect([locale, key, dictionaries[locale][key as keyof typeof en]]).toEqual([locale, key, text]);
      }
    }
  });

  it('has no empty strings', () => {
    for (const dictionary of [en, ru, tj]) {
      for (const [key, text] of Object.entries(dictionary)) expect([key, text.trim().length > 0]).toEqual([key, true]);
    }
  });
});
