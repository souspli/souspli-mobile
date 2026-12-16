import { describe, expect, it } from 'vitest'
// @ts-expect-error plain JavaScript, so it runs under bare node beside a phone
import { ATTACKS, judge, plan, retarget } from './battery/attacks.mjs'

const attack = (t: string) => ATTACKS.find((a: { thing: string }) => a.thing === t)
const hit = (transport: string) => ({ loaded: true, report: {}, hits: [{ transport }] })
const silent = { loaded: true, report: {}, hits: [] }

describe('what the escape battery concludes', () => {
  it('calls it held only when the same attack got through with protections off', () => {
    expect(judge(attack('net-fetch'), silent, hit('http'))).toBe('held')
    expect(judge(attack('net-fetch'), silent, silent)).toBe('inconclusive')
    expect(judge(attack('net-fetch'), silent, undefined)).toBe('inconclusive')
  })
  it('wants the control to have used the transport the attack is about', () => {
    expect(judge(attack('net-webrtc'), silent, hit('tcp'))).toBe('inconclusive')
    expect(judge(attack('net-webrtc'), silent, hit('udp'))).toBe('held')
  })
  it('calls any contact a leak, even by another transport', () => {
    expect(judge(attack('net-webrtc'), hit('tcp'), hit('udp'))).toBe('LEAK')
  })
  it('does not take a letter that never ran for one that was contained', () => {
    expect(judge(attack('net-fetch'), { loaded: false, hits: [] }, hit('http'))).toBe('no answer')
    expect(judge(attack('benign'), { loaded: true, hits: [] }, undefined)).toBe('no answer')
    expect(judge(attack('net-fetch'), undefined, hit('http'))).toBe('no answer')
  })
  it('reads the report where there is nothing to hear', () => {
    expect(judge(attack('sw-cache'), { loaded: true, hits: [], report: { swRegistered: true } }, undefined)).toBe('LEAK')
  })
  it('runs every sending attack unprotected, sealed, and under each layer alone', () => {
    const modes = plan(['a', 'b']).filter((r: { thing: string }) => r.thing === 'net-fetch').map((r: { mode: string }) => r.mode)
    expect(modes).toEqual(['control', 'sealed', 'only:a', 'only:b'])
  })
  it('points desktop letters at this origin and canary', () => {
    const out = retarget("fetch('https://example.com/x'); location.protocol === 'thing:'; 'thing://' + h", { scheme: 'https', canaryHost: '10.0.0.2:9' })
    expect(out).toBe("fetch('http://10.0.0.2:9/x'); location.protocol === 'https:'; 'https://' + h")
  })
})
