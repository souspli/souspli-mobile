import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import type { ArgsJson } from '../shared/args-json.js'

/** Where on the page the letter goes, in the page's own units. */
export interface Place {
  x: number
  y: number
  width: number
  height: number
  pageWidth: number
}

/** The letter container (LetterViewPlugin.kt): a web view of its own, with no
 *  network, drawn over a part of the screen this page leaves for it. */
interface LetterViewPlugin {
  support(): Promise<{ ok: boolean; webView: number; needs: number; missing: string[] }>
  /** Nothing this app's web views ask for goes anywhere but these hosts. */
  guard(o: { except: string[] }): Promise<void>
  open(o: Place & { html: string; args: ArgsJson; attachments: { name: string; mime: string; data: string }[] }): Promise<void>
  place(o: Place): Promise<void>
  close(): Promise<void>
  addListener(event: 'loaded' | 'gone', fn: () => void): Promise<PluginListenerHandle>
}

/** Null where there is no container yet: an iPhone, or a browser. */
export const letterView: LetterViewPlugin | null =
  Capacitor.getPlatform() === 'android' ? registerPlugin<LetterViewPlugin>('LetterView') : null
