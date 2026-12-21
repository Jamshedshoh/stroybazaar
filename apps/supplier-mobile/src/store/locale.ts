import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_LOCALE, type Locale } from '@stroybazaar/shared';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** The language the app is shown in; also sent to the APIs as Accept-Language. */
export const useLocale = create<{ locale: Locale; setLocale: (locale: Locale) => void }>()(
  persist((set) => ({ locale: DEFAULT_LOCALE, setLocale: (locale) => set({ locale }) }), {
    name: 'stroybazaar-supplier-locale',
    storage: createJSONStorage(() => AsyncStorage),
  }),
);
