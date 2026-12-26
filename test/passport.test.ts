import { describe, expect, it } from 'vitest'
import { yymmdd } from '../src/platform/passport.js'

describe('a date for a passport chip', () => {
  it('is the last two digits of the year, the month and the day', () => {
    expect(yymmdd('12', '08', '1974')).toBe('740812')
    expect(yymmdd('5', '1', '2031')).toBe('310105')
    expect(yymmdd('29', '2', '2000')).toBe('000229')
  })
  it('is nothing for a date that does not exist or is not all there', () => {
    expect(yymmdd('30', '2', '1980')).toBeNull()
    expect(yymmdd('29', '2', '1981')).toBeNull()
    expect(yymmdd('0', '5', '1980')).toBeNull()
    expect(yymmdd('12', '13', '1980')).toBeNull()
    expect(yymmdd('12', '08', '74')).toBeNull()
    expect(yymmdd('', '', '')).toBeNull()
    expect(yymmdd('1a', '08', '1974')).toBeNull()
  })
})
