// The files the phone needs to make a passport proof (about 46 MB: circuits,
// reference string, certificate registries) go into public/proving, from
// where the build puts them in the app. They are not in this repository. The
// desktop's script fetches whichever are missing and checks every one against
// the hashes in vendor/souspli/src/shell/credential/proving-assets.json, which
// the app checks again each time it reads one.
//
//   node scripts/proving-assets.mjs            fetch what is missing, verify everything
//   node scripts/proving-assets.mjs --check    verify only
//
// SOUSPLI_TEST_REGISTRY names a made-up state's registry (JSON) to put beside
// them, for a test build; without it any earlier copy is removed.
import { copyFileSync, mkdirSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const dir = fileURLToPath(new URL('../public/proving', import.meta.url))
mkdirSync(dir, { recursive: true })
const test = `${dir}/test-registry.json`
rmSync(test, { force: true })
if (process.env.SOUSPLI_TEST_REGISTRY) copyFileSync(process.env.SOUSPLI_TEST_REGISTRY, test)
process.env.SOUSPLI_PROVING_ASSETS = dir
await import('../vendor/souspli/scripts/proving-assets.mjs')
