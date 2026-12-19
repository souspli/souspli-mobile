import { describe, expect, it } from 'vitest'
import { REPORT_READERS } from '../src/shared/report-readers.js'

describe('who reads reports', () => {
  it('names each reader by an address and a key to seal to, and no reader twice', () => {
    expect(REPORT_READERS.length).toBeGreaterThan(0)
    for (const r of REPORT_READERS) {
      expect(r.scheme).toBe('eth-eip191')
      // As the library writes them: lower case, no 0x.
      expect(r.key).toMatch(/^[0-9a-f]{40}$/)
      expect(r.encKey).toMatch(/^[0-9a-f]{64}$/)
    }
    expect(new Set(REPORT_READERS.map((r) => r.key)).size).toBe(REPORT_READERS.length)
    expect(new Set(REPORT_READERS.map((r) => r.encKey)).size).toBe(REPORT_READERS.length)
  })
})
