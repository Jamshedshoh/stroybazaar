import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Agreed } from '@/sharing/rules';
import { readable } from './readable';
import { useSession } from './session';

/** `denied`: the phone doesn't allow it. `vague`: it gives only an approximate place. `failed`: the phone's location is off, or it wouldn't start. */
export type SharingState = 'off' | 'on' | 'denied' | 'vague' | 'failed';

interface Sharing {
  /** What was answered, and by which number: someone else on the same phone is asked again. */
  answer: { phone: string; agreed: boolean } | null;
  /** A position may still be on the server although sharing was stopped. */
  left: boolean;
  state: SharingState;
}

/** What the driver decided about their position, kept on this phone, and whether it is being sent now. */
export const useSharing = create<Sharing>()(
  persist((): Sharing => ({ answer: null, left: false, state: 'off' }), {
    name: 'stroybazaar-driver-sharing',
    storage: createJSONStorage(() => readable(AsyncStorage)),
    partialize: ({ answer, left }) => ({ answer, left }) as Sharing,
  }),
);

const of = (answer: Sharing['answer'], phone: string | null): Agreed => (answer && answer.phone === phone ? answer.agreed : null);

/** The answer of whoever is signed in; null when they weren't asked yet. */
export const agreedNow = () => of(useSharing.getState().answer, useSession.getState().phone);
export function useAgreed(): Agreed {
  const phone = useSession((state) => state.phone);
  return useSharing((state) => of(state.answer, phone));
}
export function answerAs(agreed: boolean) {
  const { phone } = useSession.getState();
  if (phone) useSharing.setState({ answer: { phone, agreed } });
}

export const sharingReady = () => (useSharing.persist.hasHydrated() ? Promise.resolve() : new Promise<void>((done) => void useSharing.persist.onFinishHydration(() => done())));
