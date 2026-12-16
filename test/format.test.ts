import { describe, expect, it } from 'vitest'
import { checkFormat } from '../src/worker/checks.js'

describe('the shared format code, from the submodule', () => {
  it('agrees with every conformance vector', () => {
    const c = checkFormat()
    expect(c.ok, c.detail).toBe(true)
  })
})
