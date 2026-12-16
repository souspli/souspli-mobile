import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// The desktop repository, pinned as a submodule and imported as source. Its
// bare imports (@noble/*, zod) resolve upward to THIS package's node_modules,
// which is why their versions must match (scripts/check-shared-deps.mjs).
const shared = fileURLToPath(new URL('./vendor/souspli/src', import.meta.url))

export default defineConfig({
  resolve: { alias: { '@souspli': shared } },
  worker: { format: 'es' },
  // sqlite-wasm finds its .wasm beside its own module; pre-bundling moves it.
  optimizeDeps: { exclude: ['@sqlite.org/sqlite-wasm'] },
  build: { outDir: 'dist', target: ['safari26', 'chrome140'], assetsInlineLimit: 0 },
  test: { include: ['test/**/*.test.ts'], environment: 'node' }
})
