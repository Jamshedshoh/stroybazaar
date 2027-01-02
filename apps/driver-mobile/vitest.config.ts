import path from 'node:path';
import { defineConfig } from 'vitest/config';

// Unit tests cover the app's plain modules; screens are checked on an Android emulator (README.md).
export default defineConfig({
  resolve: {
    alias: {
      // Need a phone; must come before '@'.
      '@/api/host': path.resolve(__dirname, 'test/host.ts'),
      '@react-native-async-storage/async-storage': path.resolve(__dirname, 'test/async-storage.ts'),
      'expo-secure-store': path.resolve(__dirname, 'test/secure-store.ts'),
      'react-native': path.resolve(__dirname, 'test/react-native.ts'),
      '@': path.resolve(__dirname, 'src'),
    },
  },
  test: { include: ['src/**/*.test.ts'] },
});
