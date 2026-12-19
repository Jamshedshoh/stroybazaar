import path from 'node:path';
import { defineConfig } from 'vitest/config';

// Unit tests cover the app's plain modules (API client, forms, translations); screens are
// checked by bundling and by screenshots of the web build.
export default defineConfig({
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  test: { include: ['src/**/*.test.ts'] },
});
