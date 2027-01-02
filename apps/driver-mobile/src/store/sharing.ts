import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Agreed } from '@/sharing/rules';

/** `denied`: the phone doesn't allow it. `failed`: the phone's location is off, or it wouldn't start. */
export type SharingState = 'off' | 'on' | 'denied' | 'failed';

/** What the driver decided about their position, kept on this phone, and whether it is being sent now. */
export const useSharing = create<{ agreed: Agreed; state: SharingState }>()(
  persist((): { agreed: Agreed; state: SharingState } => ({ agreed: null, state: 'off' }), {
    name: 'stroybazaar-driver-sharing',
    storage: createJSONStorage(() => AsyncStorage),
    partialize: ({ agreed }) => ({ agreed }) as { agreed: Agreed; state: SharingState },
  }),
);

export const sharingReady = () => (useSharing.persist.hasHydrated() ? Promise.resolve() : new Promise<void>((done) => void useSharing.persist.onFinishHydration(() => done())));
