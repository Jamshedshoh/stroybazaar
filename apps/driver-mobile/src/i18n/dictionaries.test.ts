import { expect, it } from 'vitest';
import { dictionaries } from './dictionaries';

const holes = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();

it('says everything in every language, with the same blanks to fill', () => {
  const { en, ru, tj } = dictionaries;
  for (const other of [ru, tj]) {
    expect(Object.keys(other).sort()).toEqual(Object.keys(en).sort());
    for (const [key, text] of Object.entries(en)) expect([key, holes(other[key as keyof typeof en])]).toEqual([key, holes(text)]);
    for (const text of Object.values(other)) expect(text.trim()).not.toBe('');
  }
});
