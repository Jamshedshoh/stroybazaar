import { expect, it } from 'vitest';
import { nextClock } from './clock';

// 14:57 in Tajikistan.
const now = new Date('2027-01-05T09:57:00Z');

it('reads a clock time as the next one in Tajikistan', () => {
  for (const text of ['15:30', '15.30', ' 1530 ', '15 30']) expect(nextClock(text, now)).toBe('2027-01-05T10:30:00.000Z');
  expect(nextClock('14:57', now)).toBe('2027-01-05T09:57:00.000Z');
  expect(nextClock('9:05', now)).toBe('2027-01-06T04:05:00.000Z');
  // After midnight there, still the day before in London.
  expect(nextClock('01:00', new Date('2027-01-05T19:30:00Z'))).toBe('2027-01-05T20:00:00.000Z');
});

it('refuses what is not a time', () => {
  for (const text of ['', '25:00', '12:60', 'soon', '1', '123456']) expect(nextClock(text, now)).toBeNull();
});
