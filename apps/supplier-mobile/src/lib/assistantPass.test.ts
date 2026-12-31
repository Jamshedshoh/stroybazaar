import { describe, expect, it } from 'vitest';
import { assistantHidden } from './assistantPass';

const premium = { state: 'pass' as const, hasPass: true, endsAt: null, price: 200, limitReached: false };

describe('assistantHidden', () => {
  it('is never hidden in an ordinary build', () => {
    expect(assistantHidden(undefined, undefined)).toBe(false);
    expect(assistantHidden(undefined, { available: true, reason: null, premium })).toBe(false);
  });

  it('is hidden for everyone while it is paid for, in a build that may not open what was bought elsewhere', () => {
    expect(assistantHidden('off', { available: true, reason: null, premium })).toBe(true);
    expect(assistantHidden('off', { available: true, reason: null })).toBe(false);
    expect(assistantHidden('off', undefined)).toBe(true); // not known yet
  });
});
