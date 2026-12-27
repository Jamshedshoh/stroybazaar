import * as Notifications from 'expo-notifications';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerDevice, showNotifications, unregisterDevice } from './pushDevice';

// The phone's side, as the Expo modules would answer on it.
const phone = vi.hoisted(() => ({
  permission: 'undetermined' as 'undetermined' | 'granted' | 'denied',
  answer: 'granted' as 'granted' | 'denied',
  isDevice: true,
  projectId: 'proj-1' as string | undefined,
  uuids: 0,
  tokenError: null as Error | null,
}));

vi.mock('expo-notifications', () => ({
  AndroidImportance: { DEFAULT: 3 },
  getPermissionsAsync: vi.fn(async () => ({ status: phone.permission })),
  requestPermissionsAsync: vi.fn(async () => {
    phone.permission = phone.answer;
    return { status: phone.permission };
  }),
  getExpoPushTokenAsync: vi.fn(async () => {
    if (phone.tokenError) throw phone.tokenError;
    return { data: 'ExponentPushToken[x]', type: 'expo' };
  }),
  setNotificationChannelAsync: vi.fn(async () => null),
  setNotificationHandler: vi.fn(),
}));
vi.mock('expo-device', () => ({
  get isDevice() {
    return phone.isDevice;
  },
}));
vi.mock('expo-crypto', () => ({ randomUUID: () => `uuid-${++phone.uuids}` }));
vi.mock('expo-constants', () => ({
  default: {
    get expoConfig() {
      return { version: '0.1.0', extra: { eas: { projectId: phone.projectId } } };
    },
  },
}));
vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));

type Call = { url: string; method: string; body: string; headers: Record<string, string> };
let fetchCalls: Call[] = [];

const answer = (status: number) =>
  vi.fn(async (url: string, init: RequestInit) => {
    fetchCalls.push({ url, method: init.method ?? 'GET', body: String(init.body), headers: init.headers as Record<string, string> });
    return new Response(status === 204 ? null : JSON.stringify({ deviceId: 'uuid-1' }), { status });
  });

describe('push device', () => {
  beforeEach(() => {
    fetchCalls = [];
    vi.clearAllMocks();
    vi.stubGlobal('fetch', answer(200));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('asks once, then records the device with its push address', async () => {
    await registerDevice('tok', 'supplier');
    expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledWith('default', expect.objectContaining({ name: 'default' }));
    expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(Notifications.getExpoPushTokenAsync).toHaveBeenCalledWith({ projectId: 'proj-1' });
    expect(fetchCalls[0]).toMatchObject({ url: 'http://localhost:4005/v1/devices', method: 'POST' });
    expect(fetchCalls[0]!.headers).toMatchObject({ Authorization: 'Bearer tok', 'Content-Type': 'application/json' });
    expect(JSON.parse(fetchCalls[0]!.body)).toEqual({
      deviceId: 'uuid-1',
      app: 'supplier',
      platform: 'android',
      pushToken: 'ExponentPushToken[x]',
      appVersion: '0.1.0',
    });

    await registerDevice('tok', 'supplier');
    expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchCalls[1]!.body).deviceId).toBe('uuid-1');
  });

  it('does nothing when permission is denied, it is not a real device, or the app has no project id', async () => {
    phone.permission = 'denied';
    await registerDevice('tok', 'supplier');
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(fetchCalls).toEqual([]);

    phone.permission = 'granted';
    phone.isDevice = false;
    await registerDevice('tok', 'supplier');
    expect(fetchCalls).toEqual([]);

    phone.isDevice = true;
    phone.projectId = undefined;
    await registerDevice('tok', 'supplier');
    expect(fetchCalls).toEqual([]);
    phone.projectId = 'proj-1';
  });

  it('never throws: a failure is only logged', async () => {
    phone.tokenError = new Error('no network');
    await expect(registerDevice('tok', 'supplier')).resolves.toBeUndefined();
    phone.tokenError = null;

    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ code: 'UNAUTHORIZED' }), { status: 401 })));
    await expect(registerDevice('tok', 'supplier')).resolves.toBeUndefined();
    expect(console.warn).toHaveBeenCalled();
  });

  it('removes the device on sign-out and ignores failures', async () => {
    vi.stubGlobal('fetch', answer(204));
    await unregisterDevice('tok');
    expect(fetchCalls[0]).toMatchObject({ url: 'http://localhost:4005/v1/devices/uuid-1', method: 'DELETE' });
    expect(fetchCalls[0]!.headers).toMatchObject({ Authorization: 'Bearer tok' });

    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Network request failed'))));
    await expect(unregisterDevice('tok')).resolves.toBeUndefined();
  });

  it('shows pushes while the app is open, without sound or badge', async () => {
    showNotifications();
    const handler = vi.mocked(Notifications.setNotificationHandler).mock.calls[0]![0]!;
    await expect(handler.handleNotification({} as never)).resolves.toEqual({ shouldShowAlert: true, shouldPlaySound: false, shouldSetBadge: false });
  });
});
