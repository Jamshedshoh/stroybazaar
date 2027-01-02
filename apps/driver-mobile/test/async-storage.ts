// In-memory AsyncStorage for unit tests (the real one needs a phone).
const data = new Map<string, string>();
export default {
  getItem: async (key: string) => data.get(key) ?? null,
  setItem: async (key: string, value: string) => void data.set(key, value),
  removeItem: async (key: string) => void data.delete(key),
};
