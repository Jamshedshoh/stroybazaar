import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { DEFAULT_CITY } from '@stroybazaar/shared';
import type { CartItem, City, Language } from '@/types';

interface Session {
  token: string;
  phone: string;
}

interface AppState {
  language: Language;
  /** The city the buyer shops in: the catalog shows suppliers that deliver there. */
  city: City;
  /** The signed-in buyer, from the API's phone OTP login. */
  session: Session | null;
  items: CartItem[];
  setLanguage: (language: Language) => void;
  setCity: (city: City) => void;
  setSession: (session: Session | null) => void;
  addItem: (productId: string, quantity?: number) => void;
  removeItem: (productId: string) => void;
  setQuantity: (productId: string, quantity: number) => void;
  clearCart: () => void;
}

export const useStore = create<AppState>()(
  persist(
    (set) => ({
      language: 'en',
      city: DEFAULT_CITY,
      session: null,
      items: [],
      setLanguage: (language) => set({ language }),
      setCity: (city) => set({ city }),
      setSession: (session) => set({ session }),
      addItem: (productId, quantity = 1) =>
        set((state) => {
          const existing = state.items.find((item) => item.productId === productId);
          if (existing) {
            return {
              items: state.items.map((item) =>
                item.productId === productId
                  ? { ...item, quantity: item.quantity + quantity }
                  : item,
              ),
            };
          }
          return { items: [...state.items, { productId, quantity }] };
        }),
      removeItem: (productId) =>
        set((state) => ({ items: state.items.filter((item) => item.productId !== productId) })),
      setQuantity: (productId, quantity) =>
        set((state) => ({
          items:
            quantity <= 0
              ? state.items.filter((item) => item.productId !== productId)
              : state.items.map((item) =>
                  item.productId === productId ? { ...item, quantity } : item,
                ),
        })),
      clearCart: () => set({ items: [] }),
    }),
    {
      name: 'stroybazaar-store',
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);

export const selectCartCount = (state: AppState) =>
  state.items.reduce((sum, item) => sum + item.quantity, 0);
