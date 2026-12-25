import type { ProofFacts } from '@souspli/shell/credential/facts.js'
import type { ProofResult } from '@souspli/shell/credential/proof.js'
import type { CheckRequest } from './credential.worker.js'

/** What this phone concluded about the proof a letter carries. */
export type ProofVerdict = { kind: 'passport-proof'; status: 'verified'; proof: ProofFacts } | { kind: 'passport-proof'; status: 'invalid' | 'unverifiable'; reason: string }

/** Letter types whose credential this phone can check: the ones that carry
 *  proofs. A passport or licence letter carries the document itself, and
 *  checking that is not here yet. */
const PROOF_TYPES: ReadonlySet<string> = new Set(['passport-proof', 'ballot-vote'])

const TIMEOUT_MS = 60_000

export interface VerdictStore {
  get(envelopeHash: string): string | null
  put(envelopeHash: string, verdict: string): void
}

/** TEST builds only: registry roots of made-up states, named so that nothing
 *  can pass one off as real. `raw` is 0x and 64 hex, comma separated. */
export function testRoots(raw: string | undefined): { name: string; root: string }[] {
  return (raw ?? '')
    .split(',')
    .filter((r) => /^0x[0-9a-f]{64}$/.test(r))
    .map((root) => ({ name: 'TEST REGISTRY (not real states)', root }))
}

/** The phone's credential checks: one throwaway worker per letter, one at a
 *  time, and settled verdicts remembered. The counterpart of the desktop's
 *  CredentialService (vendor/souspli/src/shell/credential/index.ts). */
export class Credentials {
  private readonly cache = new Map<string, ProofVerdict>()
  private readonly running = new Map<string, Promise<ProofVerdict>>()
  private queue: Promise<unknown> = Promise.resolve()
  /** Set once the library is open. */
  store: VerdictStore | null = null

  constructor(
    private readonly extraRoots: { name: string; root: string }[],
    private readonly start: () => Worker = () => new Worker(new URL('./credential.worker.ts', import.meta.url), { type: 'module' })
  ) {}

  covers(type: string): boolean {
    return PROOF_TYPES.has(type)
  }

  known(envelopeHash: string): ProofVerdict | null {
    const cached = this.cache.get(envelopeHash)
    if (cached) return cached
    const stored = this.store?.get(envelopeHash)
    if (!stored) return null
    try {
      const verdict = JSON.parse(stored) as ProofVerdict
      this.cache.set(envelopeHash, verdict)
      return verdict
    } catch {
      return null
    }
  }

  /** Never throws: a worker that dies or hangs yields "cannot be checked". */
  async check(envelopeHash: string, request: { type: string; args: unknown; authorScheme: string; authorKey: string }): Promise<ProofVerdict | null> {
    if (!this.covers(request.type)) return null
    const known = this.known(envelopeHash)
    if (known) return known
    const pending = this.running.get(envelopeHash)
    if (pending) return pending
    const address = request.authorScheme === 'eth-eip191' && /^[0-9a-f]{40}$/.test(request.authorKey) ? `0x${request.authorKey}` : null
    // One at a time: each is a worker with a proof system in it, and a forum's
    // worth of unchecked proofs must not start them all at once.
    const turn = this.queue.catch(() => undefined).then(() => this.run({ args: request.args, address, nowMs: Date.now(), extraRoots: this.extraRoots }))
    this.queue = turn
    const run = turn
      .then((result): ProofVerdict => {
        const verdict: ProofVerdict = result.status === 'verified' ? { kind: 'passport-proof', status: 'verified', proof: result.facts } : { kind: 'passport-proof', status: result.status, reason: result.reason }
        // "Cannot be checked" is asked again next time; the rest never changes.
        if (verdict.status !== 'unverifiable') {
          this.cache.set(envelopeHash, verdict)
          this.store?.put(envelopeHash, JSON.stringify(verdict))
        }
        return verdict
      })
      .catch((e: Error): ProofVerdict => ({ kind: 'passport-proof', status: 'unverifiable', reason: `the check did not complete: ${e.message}` }))
      .finally(() => this.running.delete(envelopeHash))
    this.running.set(envelopeHash, run)
    return run
  }

  private run(request: CheckRequest): Promise<ProofResult> {
    const worker = this.start()
    return new Promise<ProofResult>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('it took too long')), TIMEOUT_MS)
      worker.addEventListener('message', (e: MessageEvent<ProofResult>) => {
        clearTimeout(timer)
        resolve(e.data)
      })
      worker.addEventListener('error', (e) => {
        clearTimeout(timer)
        reject(new Error(e.message || 'the worker failed'))
      })
      worker.postMessage(request)
    }).finally(() => worker.terminate())
  }
}
