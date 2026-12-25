import { describe, expect, it } from 'vitest'
import { yymmdd } from '../src/platform/passport.js'

describe('a date for a passport chip', () => {
  it('is the last two digits of the year, the month and the day', () => {
    expect(yymmdd('1974-08-12')).toBe('740812')
    expect(yymmdd('2031-01-05')).toBe('310105')
  })
  it('is nothing for anything else', () => {
    expect(yymmdd('')).toBeNull()
    expect(yymmdd('12/08/1974')).toBeNull()
  })
})
