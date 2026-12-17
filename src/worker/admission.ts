import { DEFAULT_BUNDLE_LIMITS, type AdmissionResult, type Unsealer } from '@souspli/format/index.js'
import { verifyDecoded, type Decoded } from '@souspli/shell/admission/decode.js'

const TIMEOUT_MS = 15_000
/** Joining a forum brings its whole history at once. This many are decoded at a
 *  time, and the rest wait, rather than starting hundreds of workers. */
const AT_ONCE = 3

type Answer = { ok: Decoded } | { reason: string }

const start = (): Worker => new Worker(new URL('./admission.worker.ts', import.meta.url), { type: 'module' })

/** The phone's admission: a fresh worker per bundle, gone afterwards, and the
 *  signature checked here on what it let through. The counterpart of
 *  vendor/souspli/src/shell/admission/index.ts. */
export class Admission {
  private running = 0
  private readonly waiting: (() => void)[] = []
  /** Started ahead, so that opening one letter does not wait for a worker. */
  private spare: Worker | null = null

  async admit(raw: Uint8Array, unsealer?: Unsealer): Promise<AdmissionResult> {
    if (raw.length > DEFAULT_BUNDLE_LIMITS.maxBundleBytes) return { status: 'invalid', reason: 'too large' }
    if (this.running >= AT_ONCE) await new Promise<void>((go) => this.waiting.push(go))
    else this.running++
    let answer: Answer
    try {
      answer = await this.decode(raw)
    } catch (e) {
      answer = { reason: `structural decode failed in isolation: ${(e as Error).message}` }
    } finally {
      // Hand this place straight to whoever is next.
      const next = this.waiting.shift()
      if (next) next()
      else this.running--
    }
    if ('reason' in answer) return { status: 'invalid', reason: answer.reason }
    return verifyDecoded(answer.ok, DEFAULT_BUNDLE_LIMITS, unsealer)
  }

  private decode(raw: Uint8Array): Promise<Answer> {
    const worker = this.spare ?? start()
    this.spare = start()
    return new Promise<Answer>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timed out')), TIMEOUT_MS)
      const settle = (fn: () => void) => () => {
        clearTimeout(timer)
        fn()
      }
      worker.addEventListener('message', (e: MessageEvent<Answer>) => settle(() => resolve(e.data))())
      worker.addEventListener('error', (e) => settle(() => reject(new Error(e.message || 'the worker failed')))())
      worker.postMessage({ raw, limits: DEFAULT_BUNDLE_LIMITS })
    }).finally(() => worker.terminate())
  }
}
