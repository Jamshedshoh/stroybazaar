import path from 'node:path';
import { defineConfig } from 'vitest/config';

// Unit tests cover the app's plain modules (API client, forms, translations); screens are
// checked by bundling and by screenshots of the web build.
export default defineConfig({
  resolve: {
    alias: {
      // Needs React Native; must come before '@'.
      '@/api/host': path.resolve(__dirname, 'test/host.ts'),
      '@': path.resolve(__dirname, 'src'),
      '@react-native-async-storage/async-storage': path.resolve(__dirname, 'test/async-storage.ts'),
      // Native modules lib/pushDevice.ts uses (the API client imports it); its own test mocks them.
      'react-native': path.resolve(__dirname, 'test/native/react-native.ts'),
      'expo-notifications': path.resolve(__dirname, 'test/native/expo-notifications.ts'),
      'expo-device': path.resolve(__dirname, 'test/native/expo-device.ts'),
      'expo-crypto': path.resolve(__dirname, 'test/native/expo-crypto.ts'),
      'expo-constants': path.resolve(__dirname, 'test/native/expo-constants.ts'),
    },
  },
  test: { include: ['src/**/*.test.ts'] },
});
