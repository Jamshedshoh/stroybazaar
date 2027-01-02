import type { StateStorage } from 'zustand/middleware';

/** What can't be read any more (a phone's key was replaced, say) counts as not there: otherwise the app would wait for it for ever. */
export const readable = (storage: StateStorage): StateStorage => ({
  getItem: async (name) => {
    try {
      return await storage.getItem(name);
    } catch {
      return null;
    }
  },
  setItem: (name, value) => storage.setItem(name, value),
  removeItem: (name) => storage.removeItem(name),
});
