import './buffer-shim.js'
import { provePackage, ProveError, type ProofPackage, type ProveRequest, type Registry } from '@souspli/shell/credential/prove.js'

// ── Makes one passport proof, then is thrown away ───────────────────────────
//
// This worker is handed a passport reading. It holds no keys and no library,
// reaches nothing but the proving files shipped inside the app, and the page
// ends it as soon as it has answered, which is when the reading is gone. The
// counterpart of vendor/souspli/src/shell/credential/prove-worker.ts.

export type ProveMessage = { step: { done: number; total: number; name: string } } | { package: ProofPackage } | { error: string }

/** A shipped file. provePackage checks its hash, so this only has to fetch it. */
async function readAsset(name: string): Promise<Uint8Array> {
  const res = await fetch(new URL(`../proving/${name}`, self.location.href))
  if (!res.ok) throw new Error('missing')
  return new Uint8Array(await res.arrayBuffer())
}

/** TEST builds only: a made-up state's certificates, so a made-up passport can be proved. */
async function testRegistries(): Promise<Registry[]> {
  if (!import.meta.env.VITE_TEST_PASSPORT_ROOT) return []
  try {
    return [JSON.parse(new TextDecoder().decode(await readAsset('test-registry.json'))) as Registry]
  } catch {
    return []
  }
}

self.addEventListener('message', (e: MessageEvent<ProveRequest>) => {
  const say = (m: ProveMessage): void => self.postMessage(m)
  testRegistries()
    .then((extraRegistries) => provePackage(e.data, { readAsset, threads: 1, extraRegistries, onStep: (done, total, name) => say({ step: { done, total, name } }) }))
    .then(
      (pkg) => say({ package: pkg }),
      // Only a ProveError's words are meant for a person. Anything else could
      // quote the data it choked on, so it is replaced.
      (err) => say({ error: err instanceof ProveError ? err.message : 'the proof could not be made' })
    )
})
