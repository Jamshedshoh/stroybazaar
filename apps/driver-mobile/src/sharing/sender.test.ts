import { beforeEach, expect, it, vi } from 'vitest';
import { ApiError, tracker } from '@/api/client';
import { sendFixes, sendSoon } from './sender';

const fix = (time: number) => ({ lat: 38.56 + time / 1e7, lng: 68.78, accuracy: 10, time });
const send = vi.spyOn(tracker, 'sendPosition');
beforeEach(() => {
  sendSoon();
  send.mockReset().mockResolvedValue({ share: true });
});

it('says how old the fix is, and goes on', async () => {
  expect(await sendFixes([fix(10_000)], 12_000)).toBe(true);
  expect(send).toHaveBeenCalledWith({ lat: fix(10_000).lat, lng: 68.78, accuracy: 10, secondsAgo: 2 });
  // Too soon for another one.
  expect(await sendFixes([fix(15_000)], 15_000)).toBe(true);
  expect(send).toHaveBeenCalledTimes(1);
});

it('stops when nobody waits, or the login ended; not when the connection is lost', async () => {
  send.mockResolvedValueOnce({ share: false });
  expect(await sendFixes([fix(0)], 0)).toBe(false);
  for (const [status, goOn] of [[401, false], [403, false], [0, true], [500, true]] as const) {
    sendSoon();
    send.mockRejectedValueOnce(new ApiError(status, 'X', 'x'));
    expect(await sendFixes([fix(0)], 0)).toBe(goOn);
  }
  // What couldn't be sent isn't kept: the next, newer one goes as soon as it comes.
  expect(await sendFixes([fix(5_000)], 5_000)).toBe(true);
  expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ lat: fix(5_000).lat }));
});

it('sees through a wrong clock, and does not call a really old fix new', async () => {
  const AHEAD = 10 * 60_000;
  // One old fix may be old: nothing is sent before a second one tells.
  await sendFixes([fix(0)], AHEAD);
  expect(send).not.toHaveBeenCalled();
  await sendFixes([fix(15_000)], 15_000 + AHEAD + 2000);
  expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ secondsAgo: 2 }));
  // A clock that is behind: never from the future.
  sendSoon();
  await sendFixes([fix(AHEAD)], 0);
  expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ secondsAgo: 0 }));
  // The first was kept by the phone for ten minutes, the second is new.
  sendSoon();
  send.mockClear();
  await sendFixes([fix(0)], AHEAD);
  await sendFixes([fix(AHEAD + 1000)], AHEAD + 2000);
  expect(send.mock.calls).toEqual([[expect.objectContaining({ lat: fix(AHEAD + 1000).lat, secondsAgo: 1 })]]);
});
