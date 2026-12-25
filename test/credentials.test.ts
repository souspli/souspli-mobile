import { describe, expect, it } from 'vitest'
import { Credentials, testRoots, type ProofVerdict } from '../src/worker/credentials.js'
import { credentialWords } from '../src/shared/credential-words.js'

// The service around the proof worker, with the worker played by a fake: what
// is remembered, what is asked again, and that nothing here can throw. The
// proofs themselves are checked by the shared verifier, which the desktop
// repository tests; on a phone that is run by hand (README, "Passport proofs").

const FACTS = { scope: 's', subscope: '', nullifier: '00', provedAt: 1_795_000_000, anchor: 'Canada' }
const HASH = 'ab'.repeat(32)
const LETTER = { type: 'passport-proof', args: {}, authorScheme: 'eth-eip191', authorKey: '11'.repeat(20) }

/** A worker that answers with `reply`, or never, or fails. */
function fake(reply: unknown | 'hang' | 'crash', seen: unknown[] = []) {
  let started = 0
  let ended = 0
  const start = (): Worker => {
    started++
    const listeners: Record<string, ((e: unknown) => void)[]> = {}
    return {
      addEventListener: (type: string, fn: (e: unknown) => void) => (listeners[type] ??= []).push(fn),
      postMessage: (m: unknown) => {
        seen.push(m)
        if (reply === 'hang') return
        queueMicrotask(() => (reply === 'crash' ? listeners.error?.forEach((fn) => fn({ message: 'out of memory' })) : listeners.message?.forEach((fn) => fn({ data: reply }))))
      },
      terminate: () => void ended++
    } as unknown as Worker
  }
  return { start, counts: () => ({ started, ended }) }
}

describe('checking a proof on the phone', () => {
  it('covers letters that carry proofs, and not the documents themselves', () => {
    const c = new Credentials([])
    expect(['passport-proof', 'ballot-vote'].map((t) => c.covers(t))).toEqual([true, true])
    expect(['passport', 'driving-licence', 'memo'].map((t) => c.covers(t))).toEqual([false, false, false])
  })

  it('hands the worker the address the proofs must be bound to, and ends it afterwards', async () => {
    const seen: any[] = []
    const w = fake({ status: 'verified', facts: FACTS }, seen)
    const c = new Credentials([{ name: 'TEST', root: '0x' + '0'.repeat(64) }], w.start)
    const v = await c.check(HASH, LETTER)
    expect(v).toEqual({ kind: 'passport-proof', status: 'verified', proof: FACTS })
    expect(seen[0].address).toBe('0x' + '11'.repeat(20))
    expect(seen[0].extraRoots).toHaveLength(1)
    expect(w.counts()).toEqual({ started: 1, ended: 1 })
  })

  it('gives a key that has no address none, so its proof cannot bind', async () => {
    const seen: any[] = []
    const c = new Credentials([], fake({ status: 'invalid', reason: 'x' }, seen).start)
    await c.check(HASH, { ...LETTER, authorScheme: 'ed25519', authorKey: '22'.repeat(32) })
    expect(seen[0].address).toBeNull()
  })

  it('remembers a settled verdict, here and in the store, and does not check twice', async () => {
    const kept = new Map<string, string>()
    const w = fake({ status: 'invalid', reason: 'the bind proof does not verify' })
    const c = new Credentials([], w.start)
    c.store = { get: (h) => kept.get(h) ?? null, put: (h, v) => void kept.set(h, v) }
    expect(c.known(HASH)).toBeNull()
    await c.check(HASH, LETTER)
    await c.check(HASH, LETTER)
    expect(w.counts().started).toBe(1)
    expect(JSON.parse(kept.get(HASH)!).status).toBe('invalid')
    // Another launch: the store answers, and no worker is started.
    const again = fake('crash')
    const c2 = new Credentials([], again.start)
    c2.store = { get: (h) => kept.get(h) ?? null, put: () => undefined }
    expect(c2.known(HASH)?.status).toBe('invalid')
    expect((await c2.check(HASH, LETTER))?.status).toBe('invalid')
    expect(again.counts().started).toBe(0)
  })

  it('does not remember "cannot be checked", and asks again', async () => {
    const kept = new Map<string, string>()
    const w = fake({ status: 'unverifiable', reason: 'no verification key for circuit x' })
    const c = new Credentials([], w.start)
    c.store = { get: (h) => kept.get(h) ?? null, put: (h, v) => void kept.set(h, v) }
    expect((await c.check(HASH, LETTER))?.status).toBe('unverifiable')
    expect(c.known(HASH)).toBeNull()
    expect(kept.size).toBe(0)
    await c.check(HASH, LETTER)
    expect(w.counts().started).toBe(2)
  })

  it('answers "cannot be checked" when the worker dies, and still ends it', async () => {
    const w = fake('crash')
    const c = new Credentials([], w.start)
    const v = await c.check(HASH, LETTER)
    expect(v).toMatchObject({ status: 'unverifiable' })
    expect((v as { reason: string }).reason).toMatch(/out of memory/)
    expect(w.counts()).toEqual({ started: 1, ended: 1 })
  })

  it('runs one worker at a time, and one failure does not stop the next', async () => {
    let live = 0
    let most = 0
    let n = 0
    const start = (): Worker => {
      const mine = n++
      const listeners: Record<string, ((e: unknown) => void)[]> = {}
      return {
        addEventListener: (type: string, fn: (e: unknown) => void) => (listeners[type] ??= []).push(fn),
        postMessage: () => {
          most = Math.max(most, ++live)
          setTimeout(() => (mine === 0 ? listeners.error?.forEach((fn) => fn({ message: 'boom' })) : listeners.message?.forEach((fn) => fn({ data: { status: 'verified', facts: FACTS } }))), 5)
        },
        terminate: () => void live--
      } as unknown as Worker
    }
    const c = new Credentials([], start)
    const all = await Promise.all(['01', '02', '03'].map((b) => c.check(b.repeat(32), LETTER)))
    expect(all.map((v) => v?.status)).toEqual(['unverifiable', 'verified', 'verified'])
    expect(most).toBe(1)
  })

  it('ignores a stored verdict that is not JSON', () => {
    const c = new Credentials([])
    c.store = { get: () => '{nope', put: () => undefined }
    expect(c.known(HASH)).toBeNull()
  })
})

describe('test registry roots', () => {
  it('are taken only in the exact form, and named as not real', () => {
    const root = '0x' + 'a1'.repeat(32)
    expect(testRoots(undefined)).toEqual([])
    expect(testRoots('nonsense,0x12')).toEqual([])
    expect(testRoots(root)).toEqual([{ name: 'TEST REGISTRY (not real states)', root }])
  })
})

describe('a verdict in words', () => {
  const verified = (over: object): ProofVerdict => ({ kind: 'passport-proof', status: 'verified', proof: { ...FACTS, ...over } })
  it('says what was proved and under whose passports', () => {
    const w = credentialWords(verified({ minAge: 18, nationalityIn: ['CAN'] }) as never)
    expect(w).toMatch(/^✓ Passport proof, checked on this phone: the signer holds a valid passport and is aged 18 or over and a citizen of CAN, as of /)
    expect(w).toMatch(/Passports: Canada\.$/)
  })
  it('claims no age or nationality that was not proved', () => {
    const w = credentialWords(verified({}) as never)
    expect(w).not.toMatch(/aged|citizen/)
  })
  it('gives the reason when a proof fails or cannot be checked', () => {
    expect(credentialWords({ status: 'invalid', reason: 'the bind proof does not verify' })).toBe('✗ The proof it carries failed the check: the bind proof does not verify.')
    expect(credentialWords({ status: 'unverifiable', reason: 'it took too long' })).toMatch(/^The proof it carries cannot be checked here: it took too long\.$/)
  })
})
