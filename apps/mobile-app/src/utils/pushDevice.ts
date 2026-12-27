import AsyncStorage from '@react-native-async-storage/async-storage';
import { onHost } from '@stroybazaar/shared';
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { devHost } from '@/api/host';

// The phone's push address, recorded with message-api (apps/message-api) after every sign-in so StroyBazaar can
// send pushes to it, and removed at sign-out. The same module is in apps/supplier-mobile (src/lib/pushDevice.ts),
// whose unit test covers both.

/** apps/message-api. On a phone (Expo Go), localhost becomes the computer the app was loaded from. */
export const MESSAGE_API_URL = onHost((process.env.EXPO_PUBLIC_MESSAGE_API_URL ?? 'http://localhost:4005/v1').replace(/\/$/, ''), devHost);

const DEVICE_ID_KEY = 'stroybazaar-device-id';

/** This phone's id for message-api: made once, kept until the app is removed. */
export async function getDeviceId(): Promise<string> {
  const saved = await AsyncStorage.getItem(DEVICE_ID_KEY);
  if (saved) return saved;
  const id = Crypto.randomUUID();
  await AsyncStorage.setItem(DEVICE_ID_KEY, id);
  return id;
}

const isPhone = () => Platform.OS === 'ios' || Platform.OS === 'android';

/** Once at startup: a push that comes while the app is open is shown too (silently, with no badge). */
export function showNotifications(): void {
  if (!isPhone()) return;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowAlert: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
}

/** Whether pushes may be shown: asks the first time only, never again after a no. */
async function allowed(): Promise<boolean> {
  const { status } = await Notifications.getPermissionsAsync();
  if (status === 'granted') return true;
  if (status !== 'undetermined') return false;
  return (await Notifications.requestPermissionsAsync()).status === 'granted';
}

/**
 * Records this phone for the signed-in account (`token`). Quietly does nothing off a real phone, without an EAS
 * project id (pushes need one), or when the user said no to notifications; a failure is only logged.
 */
export async function registerDevice(token: string, app: 'buyer' | 'supplier'): Promise<void> {
  try {
    const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
    if (!isPhone() || !Device.isDevice || !projectId) return;
    // Android 13+ asks for permission only once a channel exists.
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', { name: 'default', importance: Notifications.AndroidImportance.DEFAULT });
    }
    if (!(await allowed())) return;
    const { data: pushToken } = await Notifications.getExpoPushTokenAsync({ projectId });
    const response = await fetch(`${MESSAGE_API_URL}/devices`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ deviceId: await getDeviceId(), app, platform: Platform.OS, pushToken, appVersion: Constants.expoConfig?.version }),
    });
    if (!response.ok) console.warn(`[push] device not recorded: HTTP ${response.status}`);
  } catch (error) {
    console.warn('[push] device not recorded', error);
  }
}

/** Forgets this phone at sign-out, while `token` still works; a failure is ignored (the next sign-in moves it anyway). */
export async function unregisterDevice(token: string): Promise<void> {
  try {
    await fetch(`${MESSAGE_API_URL}/devices/${encodeURIComponent(await getDeviceId())}`, {
      method: 'DELETE',
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
    });
  } catch {
    // Offline: the phone stays recorded until someone signs in on it or the account's sessions end.
  }
}
