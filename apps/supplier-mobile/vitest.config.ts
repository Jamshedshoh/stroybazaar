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
    },
  },
  test: { include: ['src/**/*.test.ts'] },
});
