// In-memory secure storage for unit tests (the real one needs a phone).
const data = new Map<string, string>();
export const AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY = 0;
export const getItemAsync = async (key: string) => data.get(key) ?? null;
export const setItemAsync = async (key: string, value: string) => void data.set(key, value);
export const deleteItemAsync = async (key: string) => void data.delete(key);
