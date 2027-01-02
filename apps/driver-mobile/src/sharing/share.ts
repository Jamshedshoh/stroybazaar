// Starting and stopping the phone's location service. The driver starts it from the app and a notification shows it all the
// time, so "while using the app" is enough: the app never asks for "always".
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { PermissionsAndroid, Platform } from 'react-native';
import { auth, tracker } from '@/api/client';
import { translator } from '@/i18n';
import { useLocale } from '@/store/locale';
import { sessionReady, useSession } from '@/store/session';
import { sharingReady, useSharing } from '@/store/sharing';
import type { Agreed } from './rules';
import { sendFixes, sendSoon } from './sender';

const TASK = 'stroybazaar-position';

// Runs also when the phone has restarted the app without its screens.
TaskManager.defineTask<{ locations?: Location.LocationObject[] }>(TASK, async ({ data, error }) => {
  if (error || !data?.locations) return;
  await Promise.all([sessionReady(), sharingReady()]);
  const fixes = data.locations.map(({ coords, timestamp }) => ({ lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy ?? Infinity, time: timestamp }));
  const wanted = useSession.getState().token !== null && useSharing.getState().agreed === true;
  if (!wanted || !(await sendFixes(fixes.filter((fix) => Number.isFinite(fix.accuracy))))) await stopService();
});

const running = () => Location.hasStartedLocationUpdatesAsync(TASK).catch(() => false);

async function stopService() {
  if (await running()) await Location.stopLocationUpdatesAsync(TASK).catch(() => undefined);
  useSharing.setState(({ state }) => ({ state: state === 'on' ? 'off' : state }));
}

async function startService() {
  const { granted } = await Location.getForegroundPermissionsAsync();
  if (!granted) return useSharing.setState({ state: 'denied' });
  if (!(await running())) {
    const { t } = translator(useLocale.getState().locale);
    sendSoon();
    try {
      await Location.startLocationUpdatesAsync(TASK, {
        accuracy: Location.Accuracy.High,
        timeInterval: 15_000,
        distanceInterval: 0,
        activityType: Location.ActivityType.AutomotiveNavigation,
        pausesUpdatesAutomatically: false,
        showsBackgroundLocationIndicator: true,
        foregroundService: { notificationTitle: t('app.title'), notificationBody: t('share.notification'), notificationColor: '#F59E0B', killServiceOnDestroy: false },
      });
    } catch {
      return useSharing.setState({ state: 'failed' });
    }
  }
  useSharing.setState({ state: 'on' });
}

// One at a time: a start and a stop must not overtake each other.
let queue: Promise<unknown> = Promise.resolve();
const inTurn = <T>(work: () => Promise<T>) => {
  const result = queue.then(work);
  queue = result.catch(() => undefined);
  return result;
};

/** Makes the phone share, or not. Starting works only while the app is in front. */
export const keepSharing = (share: boolean) => inTurn(share ? startService : stopService);

/** The driver's answer. Yes asks the phone for its permission; no also deletes the position on the server. */
export async function decide(agreed: Exclude<Agreed, null>) {
  if (!agreed) {
    useSharing.setState({ agreed: false, state: 'off' });
    await inTurn(stopService);
    // The server drops it by itself a while later if this can't reach it.
    await tracker.stopSharing().catch(() => undefined);
    return;
  }
  const { granted } = await Location.requestForegroundPermissionsAsync();
  // Only to show the notification; sharing works without it, and Android still lists the app as running.
  if (granted && Platform.OS === 'android' && Number(Platform.Version) >= 33) await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS').catch(() => undefined);
  useSharing.setState({ agreed: true, state: granted ? 'off' : 'denied' });
}

/** Where the phone is now, for a suggested time; null without permission (it isn't asked for here). */
export async function whereNow() {
  const { granted } = await Location.getForegroundPermissionsAsync();
  if (!granted) return null;
  const fix = (await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000 })) ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
  return { lat: fix.coords.latitude, lng: fix.coords.longitude };
}

/** Logs out everywhere on auth-api, then forgets the login here, even when offline. */
export async function logOut() {
  await inTurn(stopService);
  await tracker.stopSharing().catch(() => undefined);
  await auth.logout().catch(() => undefined);
  useSession.getState().signOut();
}
