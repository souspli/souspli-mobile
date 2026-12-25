import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// The desktop repository, pinned as a submodule and imported as source. Its
// bare imports (@noble/*, zod) resolve upward to THIS package's node_modules,
// which is why their versions must match (scripts/check-shared-deps.mjs).
const shared = fileURLToPath(new URL('./vendor/souspli/src', import.meta.url))

// A relay on this computer, for trying the app without posting to the real one:
// VITE_TEST_RELAY=ws://127.0.0.1:4202 pnpm sync (see scripts/test-relay.mjs).
const testRelay = process.env.VITE_TEST_RELAY
if (testRelay && !/^ws:\/\/127\.0\.0\.1:\d+$/.test(testRelay)) throw new Error('VITE_TEST_RELAY is for a relay on 127.0.0.1')
// Test builds only: passport proofs from made-up states (src/worker/credentials.ts).
const testRoot = process.env.VITE_TEST_PASSPORT_ROOT
if (testRoot && !/^0x[0-9a-f]{64}(,0x[0-9a-f]{64})*$/.test(testRoot)) throw new Error('VITE_TEST_PASSPORT_ROOT is registry roots: 0x and 64 hex, comma separated')

// Test builds only: a forum in place of the real one, so that one which admits
// by passport proof can be tried. Only with a test relay: it must not be
// possible to build an app that takes a made-up forum to the real relay.
const testForumFile = process.env.VITE_TEST_FORUM_FILE
if (testForumFile && !testRelay) throw new Error('VITE_TEST_FORUM_FILE needs VITE_TEST_RELAY')
if (testForumFile) process.env.VITE_TEST_FORUM = readFileSync(testForumFile).toString('base64')

export default defineConfig({
  plugins: [
    {
      name: 'test-relay',
      transformIndexHtml: (html: string) => (testRelay ? html.replace("connect-src 'self'", `connect-src 'self' ${testRelay}`) : html)
    }
  ],
  resolve: { alias: { '@souspli': shared } },
  worker: { format: 'es' },
  // sqlite-wasm finds its .wasm beside its own module; pre-bundling moves it.
  optimizeDeps: { exclude: ['@sqlite.org/sqlite-wasm'] },
  build: { outDir: 'dist', target: ['safari26', 'chrome140'], assetsInlineLimit: 0 },
  test: { include: ['test/**/*.test.ts'], environment: 'node' }
})
