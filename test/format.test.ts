import { describe, expect, it } from 'vitest'
import { formatTarget, loadVectors, runAll } from '@souspli/conformance/index.js'

describe('the shared format code, from the submodule', () => {
  it('agrees with every conformance vector', () => {
    const results = runAll(formatTarget, loadVectors())
    expect(results.length).toBeGreaterThan(0)
    expect(results.filter((r) => !r.ok)).toEqual([])
  })
})
