import type { ProofPackage, ProveRequest } from '@souspli/shell/credential/prove.js'
import type { ProveMessage } from '../worker/prove.worker.js'

/** Longer than any phone that can do it at all should need. */
const TIMEOUT_MS = 10 * 60_000

/**
 * Makes a passport proof in a worker of its own and ends the worker, however
 * it went. Rejects with a sentence for the person. `onStep` hears which proof
 * is being made, of how many.
 */
export function prove(request: ProveRequest, onStep: (done: number, total: number) => void): { result: Promise<ProofPackage>; stop(): void } {
  const worker = new Worker(new URL('../worker/prove.worker.ts', import.meta.url), { type: 'module' })
  let stop = (): void => undefined
  const result = new Promise<ProofPackage>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Making the proof took too long on this phone.')), TIMEOUT_MS)
    stop = () => {
      clearTimeout(timer)
      reject(new Error('Stopped.'))
    }
    worker.addEventListener('message', (e: MessageEvent<ProveMessage>) => {
      const m = e.data
      if ('step' in m) return onStep(m.step.done, m.step.total)
      clearTimeout(timer)
      if ('package' in m) resolve(m.package)
      else reject(new Error(m.error.charAt(0).toUpperCase() + m.error.slice(1) + '.'))
    })
    worker.addEventListener('error', () => {
      clearTimeout(timer)
      // Most likely the phone ran out of memory: proving takes most of a gigabyte.
      reject(new Error('The proof could not be made on this phone. Closing other apps may help.'))
    })
    worker.postMessage(request)
  }).finally(() => worker.terminate())
  return { result, stop: () => stop() }
}
