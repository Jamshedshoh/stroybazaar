import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { queryClient } from '@/api/queryClient';

interface Session {
  token: string | null;
  phone: string | null;
  /** The supplier this phone works as; sent as X-Supplier-Id. */
  supplierId: string | null;
  signIn: (token: string, phone: string) => void;
  /** The same login with a new token (renewal, password change): cached data stays. */
  replaceToken: (token: string) => void;
  chooseSupplier: (supplierId: string | null) => void;
  signOut: () => void;
}

/** The login. Cached data belongs to one person and one supplier, so changing either drops it. */
export const useSession = create<Session>()(
  persist(
    (set) => ({
      token: null,
      phone: null,
      supplierId: null,
      signIn: (token, phone) => {
        queryClient.clear();
        set({ token, phone, supplierId: null });
      },
      replaceToken: (token) => set({ token }),
      chooseSupplier: (supplierId) => {
        queryClient.clear();
        set({ supplierId });
      },
      signOut: () => {
        queryClient.clear();
        set({ token: null, phone: null, supplierId: null });
      },
    }),
    {
      name: 'stroybazaar-supplier-session',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: ({ token, phone, supplierId }) => ({ token, phone, supplierId }),
    },
  ),
);
