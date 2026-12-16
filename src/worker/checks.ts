// What a phone's engine must get right before anything is built on it. Phase 0
// of the plan; the forum replaces this screen.

import { formatTarget, loadVectors, runAll } from '@souspli/conformance/index.js'

export interface Check {
  name: string
  ok: boolean
  detail: string
}

/** The shared format code, against its own published vectors. */
export function checkFormat(): Check {
  const results = runAll(formatTarget, loadVectors())
  const failed = results.filter((r) => !r.ok)
  return {
    name: 'Letter format',
    ok: results.length > 0 && failed.length === 0,
    detail: failed.length
      ? `${failed.length} of ${results.length} vectors failed: ${failed.map((r) => `${r.category}/${r.name}`).join(', ')}`
      : `${results.length} conformance vectors agree`
  }
}
