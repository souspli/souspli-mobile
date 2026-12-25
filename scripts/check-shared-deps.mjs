// The shared code in vendor/souspli resolves its packages from OUR node_modules.
// Signing with a different @noble/curves than the desktop app was tested with
// is not a difference anyone would notice, so it is refused here instead.
import { readFileSync } from 'node:fs'

const root = new URL('..', import.meta.url)
const read = (p) => readFileSync(new URL(p, root), 'utf8')

/** name -> version, from the importers section of a pnpm v9 lockfile. */
function direct(lock) {
  const out = new Map()
  const importers = lock.split(/^packages:/m)[0]
  const re = /^ {6}'?([^\s':]+)'?:\n {8}specifier: .*\n {8}version: ([^\s(]+)/gm
  for (const m of importers.matchAll(re)) out.set(m[1], m[2])
  return out
}

const SHARED = ['@aztec-foundation/bb.js', '@noir-lang/noir_js', '@zkpassport/utils', '@noble/ciphers', '@noble/curves', '@noble/hashes', '@scure/bip32', '@scure/bip39', 'qr', 'zod']
const desktop = direct(read('vendor/souspli/pnpm-lock.yaml'))
const mobile = direct(read('pnpm-lock.yaml'))

let bad = 0
for (const name of SHARED) {
  const [d, m] = [desktop.get(name), mobile.get(name)]
  if (d && d === m) continue
  bad++
  console.error(`${name}: desktop has ${d ?? 'none'}, this app has ${m ?? 'none'}`)
}
if (bad) process.exit(1)
console.log(`${SHARED.length} shared packages match the desktop lockfile`)
