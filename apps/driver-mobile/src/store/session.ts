import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { queryClient } from '@/api/queryClient';
import { readable } from './readable';

interface Session {
  token: string | null;
  phone: string | null;
  signIn: (token: string, phone: string) => void;
  /** The same login with a new token (renewal, password change). */
  replaceToken: (token: string) => void;
  signOut: () => void;
}

/** Readable while the phone is locked: the position is sent then too. */
const options = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };

/** The login, in the phone's secure storage. Cached orders belong to one person, so signing in or out drops them. */
export const useSession = create<Session>()(
  persist(
    (set) => ({
      token: null,
      phone: null,
      signIn: (token, phone) => {
        queryClient.clear();
        set({ token, phone });
      },
      replaceToken: (token) => set({ token }),
      signOut: () => {
        queryClient.clear();
        set({ token: null, phone: null });
      },
    }),
    {
      name: 'stroybazaar-driver-session',
      storage: createJSONStorage(() => readable({
        getItem: (name) => SecureStore.getItemAsync(name, options),
        setItem: (name, value) => SecureStore.setItemAsync(name, value, options),
        removeItem: (name) => SecureStore.deleteItemAsync(name, options),
      })),
      partialize: ({ token, phone }) => ({ token, phone }),
    },
  ),
);

/** The saved login has been read: also when the phone starts the app in the background to send a position. */
export const sessionReady = () => (useSession.persist.hasHydrated() ? Promise.resolve() : new Promise<void>((done) => void useSession.persist.onFinishHydration(() => done())));
