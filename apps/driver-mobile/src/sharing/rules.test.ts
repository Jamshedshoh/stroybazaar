import { expect, it } from 'vitest';
import { metres, nextToSend, shouldShare, type Fix } from './rules';

it('shares only when the driver agreed and the next order is followed', () => {
  const next = { on: true, isNext: true };
  expect(shouldShare(true, [{ on: true, isNext: false }, next])).toBe(true);
  for (const agreed of [null, false]) expect(shouldShare(agreed, [next])).toBe(false);
  // Followed but not next, or next but not followed: nobody waits to see the truck.
  expect(shouldShare(true, [{ on: true, isNext: false }, { on: false, isNext: true }])).toBe(false);
  expect(shouldShare(true, [])).toBe(false);
});

const at = (time: number, lat = 38.56): Fix => ({ lat, lng: 68.78, accuracy: 10, time });
const FAR = 38.561;

it('sends every 15 seconds while moving and every minute while standing', () => {
  expect(metres(at(0), at(0, FAR))).toBeCloseTo(111, 0);
  expect(nextToSend([at(0)], null, 0)).toEqual(at(0));
  const sent = { fix: at(0), at: 0 };
  expect(nextToSend([at(10_000, FAR)], sent, 10_000)).toBeNull();
  expect(nextToSend([at(15_000, FAR)], sent, 15_000)).toEqual(at(15_000, FAR));
  expect(nextToSend([at(15_000)], sent, 15_000)).toBeNull();
  expect(nextToSend([at(60_000)], sent, 60_000)).toEqual(at(60_000));
});

it('sends the newest of several, and nothing without one', () => {
  expect(nextToSend([at(1), at(3), at(2)], null, 3)).toEqual(at(3));
  expect(nextToSend([], null, 0)).toBeNull();
});
