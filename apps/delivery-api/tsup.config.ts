import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  target: "node22",
  platform: "node",
  clean: true,
  // Bundle workspace packages (they ship TypeScript source), but not the generated database client: it loads its
  // engine from its own folder.
  noExternal: [/^@stroybazaar\/(?!delivery-db\/client)/],
  // Bundled CommonJS deps (e.g. multer, via @stroybazaar/server) call require(); ESM has none.
  banner: { js: "import { createRequire } from \"node:module\"; const require = createRequire(import.meta.url);" },
});
