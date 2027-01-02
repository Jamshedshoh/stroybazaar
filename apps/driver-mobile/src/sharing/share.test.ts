import { beforeEach, expect, it, vi } from 'vitest';
import { ApiError, auth, tracker } from '@/api/client';
import { useSession } from '@/store/session';
import { agreedNow, useSharing } from '@/store/sharing';

const phone = vi.hoisted(() => ({ on: false, services: true, granted: true, accuracy: 'fine', task: null as null | ((event: object) => Promise<void>) }));
vi.mock('expo-task-manager', () => ({ defineTask: (_: string, task: (event: object) => Promise<void>) => void (phone.task = task) }));
vi.mock('expo-location', () => {
  const permission = async () => ({ granted: phone.granted, android: { accuracy: phone.accuracy } });
  return {
    Accuracy: {},
    ActivityType: {},
    getForegroundPermissionsAsync: permission,
    requestForegroundPermissionsAsync: permission,
    hasServicesEnabledAsync: async () => phone.services,
    hasStartedLocationUpdatesAsync: async () => phone.on,
    startLocationUpdatesAsync: async () => void (phone.on = true),
    stopLocationUpdatesAsync: async () => void (phone.on = false),
  };
});
const { decide, forget, keepSharing, logOut } = await import('./share');
const { sendSoon } = await import('./sender');

const events: string[] = [];
const send = vi.spyOn(tracker, 'sendPosition');
const stop = vi.spyOn(tracker, 'stopSharing');
vi.spyOn(auth, 'logout').mockResolvedValue(undefined);
const fix = () => phone.task!({ data: { locations: [{ coords: { latitude: 38.5, longitude: 68.7, accuracy: 5 }, timestamp: Date.now() }] } });
const state = () => useSharing.getState().state;

beforeEach(() => {
  Object.assign(phone, { on: false, services: true, granted: true, accuracy: 'fine' });
  events.length = 0;
  sendSoon();
  send.mockReset().mockImplementation(async () => (events.push('sent'), { share: true }));
  stop.mockReset().mockImplementation(async () => void events.push('deleted'));
  useSession.setState({ token: 't', phone: '+1' });
  useSharing.setState({ answer: null, left: false, state: 'off' });
});

it('asks each driver on a phone, and remembers the answer of the same one', async () => {
  await decide(true);
  await keepSharing(true);
  await logOut();
  expect([phone.on, agreedNow()]).toEqual([false, null]);
  useSession.getState().signIn('t2', '+2');
  expect(agreedNow()).toBeNull();
  useSession.getState().signIn('t3', '+1');
  expect(agreedNow()).toBe(true);
});

it('sends nothing for someone who was not asked, and stops', async () => {
  phone.on = true;
  await fix();
  expect([events, phone.on]).toEqual([[], false]);
});

it('says so when location is off, and starts once it is on', async () => {
  await decide(true);
  await keepSharing(true);
  expect([phone.on, state()]).toEqual([true, 'on']);
  phone.services = false;
  await keepSharing(true);
  expect([phone.on, state()]).toEqual([false, 'failed']);
  phone.services = true;
  await keepSharing(true);
  expect([phone.on, state()]).toEqual([true, 'on']);
});

it('does not pretend with an approximate place, or without permission', async () => {
  phone.accuracy = 'coarse';
  await decide(true);
  expect(state()).toBe('vague');
  await keepSharing(true);
  expect([phone.on, state()]).toEqual([false, 'vague']);
  Object.assign(phone, { accuracy: 'none', granted: false });
  await keepSharing(true);
  expect([phone.on, state()]).toEqual([false, 'denied']);
});

it('deletes only after a position on its way has arrived', async () => {
  await decide(true);
  let arrive = () => {};
  send.mockImplementation(() => new Promise((done) => (arrive = () => (events.push('sent'), done({ share: true })))));
  const sending = fix();
  await vi.waitFor(() => expect(send).toHaveBeenCalled());
  const stopping = decide(false);
  await new Promise((done) => setTimeout(done, 30));
  arrive();
  await Promise.all([sending, stopping]);
  expect(events).toEqual(['sent', 'deleted']);
});

it('remembers what could not be deleted', async () => {
  await decide(true);
  stop.mockRejectedValueOnce(new ApiError(0, 'NETWORK', 'x'));
  await decide(false);
  expect(useSharing.getState().left).toBe(true);
  await forget();
  expect(useSharing.getState().left).toBe(false);
});
