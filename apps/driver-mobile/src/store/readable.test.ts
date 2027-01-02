import { expect, it } from 'vitest';
import { readable } from './readable';

it('takes what cannot be read for missing', async () => {
  const broken = { getItem: () => Promise.reject(new Error('DecryptException')), setItem: () => undefined, removeItem: () => undefined };
  expect(await readable(broken).getItem('x')).toBeNull();
});
