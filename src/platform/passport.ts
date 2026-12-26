import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'

/** Reads a passport's chip (PassportPlugin.kt). Android only so far. */
interface PassportPlugin {
  support(): Promise<{ nfc: 'ready' | 'off' | 'none' }>
  read(key: PassportKey): Promise<{ sod: string; dg1: string }>
  cancel(): Promise<void>
  addListener(event: 'step', fn: (e: { step: ReadStep }) => void): Promise<PluginListenerHandle>
}

/** What is printed on the passport and unlocks its chip. Dates are YYMMDD. */
export interface PassportKey {
  documentNumber: string
  dateOfBirth: string
  dateOfExpiry: string
}

/** `lost`: the passport moved away, and the phone is listening for it again. */
export type ReadStep = 'connecting' | 'unlocking' | 'reading' | 'lost'

/** The two files a proof is made from. Not to be stored: use it and let it go. */
export interface PassportReading {
  sod: Uint8Array
  dg1: Uint8Array
}

const plugin: PassportPlugin | null = Capacitor.getPlatform() === 'android' ? registerPlugin<PassportPlugin>('Passport') : null
const bytes = (b64: string): Uint8Array => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))

export const passport = {
  /** Whether this phone can read a passport now: 'none' where it never can. */
  async support(): Promise<'ready' | 'off' | 'none'> {
    return plugin ? (await plugin.support()).nfc : 'none'
  },

  /** Waits up to a minute for a passport and reads it. Rejects with a sentence
   *  for the person; `cancel` makes it reject too. */
  async read(key: PassportKey, onStep: (step: ReadStep) => void): Promise<PassportReading> {
    if (!plugin) throw new Error('This phone cannot read a passport.')
    const listening = await plugin.addListener('step', (e) => onStep(e.step))
    try {
      const r = await plugin.read(key)
      return { sod: bytes(r.sod), dg1: bytes(r.dg1) }
    } finally {
      void listening.remove()
    }
  },

  cancel(): void {
    void plugin?.cancel()
  }
}

/** A date as a passport's chip wants it (YYMMDD), from a day, a month and a
 *  four-digit year as typed. Null when they are not a date that exists. */
export function yymmdd(day: string, month: string, year: string): string | null {
  if (!/^\d{1,2}$/.test(day) || !/^\d{1,2}$/.test(month) || !/^\d{4}$/.test(year)) return null
  const [d, m, y] = [Number(day), Number(month), Number(year)]
  const made = new Date(Date.UTC(y, m - 1, d))
  if (made.getUTCFullYear() !== y || made.getUTCMonth() !== m - 1 || made.getUTCDate() !== d) return null
  return `${year.slice(2)}${String(m).padStart(2, '0')}${String(d).padStart(2, '0')}`
}
