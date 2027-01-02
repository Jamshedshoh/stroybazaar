import AsyncStorage from '@react-native-async-storage/async-storage';
import { NavigationContainer } from '@react-navigation/native';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { renewLogin } from '@/api/client';
import { KEPT_MS, queryClient } from '@/api/queryClient';
import RootNavigator from '@/navigation';
import { keepSharing } from '@/sharing/share';
import { sessionReady, useSession } from '@/store/session';
import { sharingReady } from '@/store/sharing';

/** Orders last seen stay on the phone for a day, for places without a connection. Signing out clears them. */
const persister = createAsyncStoragePersister({ storage: AsyncStorage, key: 'stroybazaar-driver-orders' });
const KEPT = new Set(['me', 'orders', 'order']);

export default function App() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    void Promise.all([sessionReady(), sharingReady()]).then(() => setReady(true));
    const renew = () => void renewLogin();
    void sessionReady().then(renew);
    const front = AppState.addEventListener('change', (state) => state === 'active' && renew());
    // Signed out, here or by the server: nothing is shared any more.
    const ended = useSession.subscribe(({ token }, before) => void (!token && before.token && keepSharing(false)));
    return () => {
      front.remove();
      ended();
    };
  }, []);
  if (!ready) return null;
  return (
    <SafeAreaProvider>
      <PersistQueryClientProvider
        client={queryClient}
        persistOptions={{ persister, maxAge: KEPT_MS, dehydrateOptions: { shouldDehydrateQuery: ({ queryKey, state }) => state.data !== undefined && KEPT.has(String(queryKey[0])) } }}
      >
        <NavigationContainer>
          <StatusBar style="dark" />
          <RootNavigator />
        </NavigationContainer>
      </PersistQueryClientProvider>
    </SafeAreaProvider>
  );
}
