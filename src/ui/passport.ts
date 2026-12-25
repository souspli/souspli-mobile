import { passport, yymmdd, type PassportReading, type ReadStep } from '../platform/passport.js'
import { button, el } from './dom.js'

const STEP_WORDS: Record<ReadStep, string> = {
  connecting: 'Found it. Keep it still…',
  unlocking: 'Unlocking the chip. Keep it still…',
  reading: 'Reading. Keep it still…',
  lost: 'It moved away. Hold it against the phone again.'
}

/**
 * Asks for the three things printed in a passport, then reads its chip. `done`
 * gets the reading; what was typed and what was read are held only until
 * then, and the fields are emptied.
 */
export function passportForm(done: (reading: PassportReading) => void): { root: HTMLElement; stop(): void } {
  const root = el('div', 'passport')
  root.dataset.testid = 'passport-form'
  const field = (label: string, input: HTMLInputElement, hint?: string): HTMLElement => {
    const l = el('label', 'passport-field')
    l.append(el('span', '', label), input, ...(hint ? [el('span', 'dim', hint)] : []))
    return l
  }
  const number = el('input', 'hn-input')
  number.autocapitalize = 'characters'
  number.autocomplete = 'off'
  number.spellcheck = false
  number.maxLength = 9
  number.dataset.testid = 'passport-number'
  const born = el('input', 'hn-input')
  born.type = 'date'
  born.dataset.testid = 'passport-born'
  const expires = el('input', 'hn-input')
  expires.type = 'date'
  expires.dataset.testid = 'passport-expires'
  const status = el('p', 'passport-status')
  status.dataset.testid = 'passport-status'
  status.setAttribute('role', 'status')
  let reading = false

  const say = (text: string, tone: 'plain' | 'bad' = 'plain'): void => {
    status.textContent = text
    status.dataset.tone = tone
  }
  const go = button('Read my passport', () => void start(), 'btn')
  go.dataset.testid = 'passport-read'
  const stop = button('Stop', () => passport.cancel(), 'btn')
  stop.hidden = true

  async function start(): Promise<void> {
    if (reading) return
    const key = { documentNumber: number.value.trim(), dateOfBirth: yymmdd(born.value) ?? '', dateOfExpiry: yymmdd(expires.value) ?? '' }
    if (!key.documentNumber || !key.dateOfBirth || !key.dateOfExpiry) return say('Fill in all three, as they are printed in the passport.', 'bad')
    const nfc = await passport.support()
    if (nfc === 'none') return say('This phone cannot read a passport: it has no NFC.', 'bad')
    if (nfc === 'off') return say("NFC is switched off. Turn it on in the phone's settings, then try again.", 'bad')
    reading = true
    go.hidden = true
    stop.hidden = false
    say('Hold the passport, open at its photo page or closed, flat against the back of the phone.')
    try {
      const got = await passport.read(key, (step) => say(STEP_WORDS[step]))
      number.value = born.value = expires.value = ''
      say('Read.')
      done(got)
    } catch (e) {
      // Stopping is the person's own doing, not something that went wrong.
      const why = (e as Error).message
      say(why, why === 'Stopped.' ? 'plain' : 'bad')
    } finally {
      reading = false
      go.hidden = false
      stop.hidden = true
    }
  }

  // TEST builds only: stands in for the chip, so a made-up passport (which has
  // none) can be taken through proving. Not in a release: the setting is fixed
  // at build time and release builds refuse it.
  if (import.meta.env.VITE_TEST_PASSPORT_ROOT) {
    const b = (s: string): Uint8Array => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
    ;(window as unknown as { souspliTestReading?: (dg1: string, sod: string) => void }).souspliTestReading = (dg1, sod) => done({ dg1: b(dg1), sod: b(sod) })
  }

  root.append(
    el('p', 'dim', 'The chip only answers to someone who can see the passport, so it asks for three things printed in it. They are used to unlock the chip and are not kept.'),
    field('Document number', number),
    field('Date of birth', born),
    field('Date of expiry', expires),
    go,
    stop,
    status
  )
  return {
    root,
    stop: () => {
      if (reading) passport.cancel()
      number.value = born.value = expires.value = ''
    }
  }
}
