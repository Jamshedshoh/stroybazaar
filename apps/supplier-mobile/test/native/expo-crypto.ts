// expo-crypto for unit tests (Node has the same function on its global crypto).
export const randomUUID = (): string => globalThis.crypto.randomUUID();
