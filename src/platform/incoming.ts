import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'

/** A file another app handed over with "Open with" or "Share" (IncomingPlugin.kt). */
interface IncomingPlugin {
  /** The file that is waiting, once; no data when nothing is. */
  take(): Promise<{ data?: string }>
  addListener(event: 'arrived', fn: () => void): Promise<PluginListenerHandle>
}

const plugin: IncomingPlugin | null = Capacitor.getPlatform() === 'android' ? registerPlugin<IncomingPlugin>('Incoming') : null

/** Calls `got` with each file handed over: one that started the app, and any after.
 *  `failed` hears why one could not be read. */
export function onIncoming(got: (raw: Uint8Array) => void, failed: (why: string) => void): void {
  if (!plugin) return
  const take = (): void =>
    void plugin.take().then(
      (r) => {
        if (r.data) got(Uint8Array.from(atob(r.data), (c) => c.charCodeAt(0)))
      },
      (e: Error) => failed(e.message)
    )
  void plugin.addListener('arrived', take)
  take()
}
