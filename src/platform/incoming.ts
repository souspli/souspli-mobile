import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'

/** A file another app handed over with "Open with" or "Share" (Android), or a
 *  link the app was opened with (both): IncomingPlugin.kt, IncomingPlugin.swift. */
interface IncomingPlugin {
  /** What is waiting, once: a file's bytes or a link; neither when nothing is. */
  take(): Promise<{ data?: string; link?: string }>
  addListener(event: 'arrived', fn: () => void): Promise<PluginListenerHandle>
}

const plugin: IncomingPlugin | null = Capacitor.isNativePlatform() ? registerPlugin<IncomingPlugin>('Incoming') : null

/** Calls `got` with each file handed over, and `link` with each link the app
 *  was opened with: one that started the app, and any after. `failed` hears
 *  why a file could not be read. */
export function onIncoming(got: (raw: Uint8Array) => void, failed: (why: string) => void, link: (url: string) => void): void {
  if (!plugin) return
  const take = (): void =>
    void plugin.take().then(
      (r) => {
        if (r.link) link(r.link)
        // One at a time: whatever else is waiting comes next.
        if (r.link || r.data) setTimeout(take, 0)
        if (r.data) got(Uint8Array.from(atob(r.data), (c) => c.charCodeAt(0)))
      },
      (e: Error) => failed(e.message)
    )
  void plugin.addListener('arrived', take)
  take()
}
