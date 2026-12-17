import type { RelayStatus } from '@souspli/shell/nostr/index.js'
import type { Call, CoreApi, FromWorker, Method } from '../shared/api.js'

/** The core worker, as functions. */
export function startCore(on: { changed(): void; relays(r: RelayStatus[]): void; crashed(why: string): void }): CoreApi {
  const worker = new Worker(new URL('../worker/core.worker.ts', import.meta.url), { type: 'module' })
  const waiting = new Map<number, { resolve(v: unknown): void; reject(e: Error): void }>()
  let next = 1
  worker.addEventListener('message', (e: MessageEvent<FromWorker>) => {
    const m = e.data
    if ('event' in m) return m.event === 'changed' ? on.changed() : on.relays(m.relays)
    const w = waiting.get(m.id)
    waiting.delete(m.id)
    if ('error' in m) w?.reject(new Error(m.error))
    else w?.resolve(m.ok)
  })
  worker.addEventListener('error', (e) => {
    const why = e.message || 'it would not start'
    for (const w of waiting.values()) w.reject(new Error(why))
    waiting.clear()
    on.crashed(why)
  })
  const call = (method: Method, args: unknown[]): Promise<unknown> =>
    new Promise((resolve, reject) => {
      const id = next++
      waiting.set(id, { resolve, reject })
      worker.postMessage({ id, method, args } satisfies Call)
    })
  return new Proxy({} as CoreApi, {
    get: (_t, method) => (typeof method === 'string' && method !== 'then' ? (...args: unknown[]) => call(method as Method, args) : undefined)
  })
}
