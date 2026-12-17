// The half of admission that meets hostile bytes. This worker holds no keys and
// no library; it is given one bundle, answers once, and is thrown away.

import type { BundleLimits } from '@souspli/format/index.js'
import { decodeStructure } from '@souspli/shell/admission/decode.js'

self.addEventListener('message', (e: MessageEvent<{ raw: Uint8Array; limits: BundleLimits }>) => {
  try {
    self.postMessage({ ok: decodeStructure(e.data.raw, e.data.limits) })
  } catch (err) {
    self.postMessage({ reason: err instanceof Error ? err.message : String(err) })
  }
})
