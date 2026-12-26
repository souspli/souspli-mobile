import { passport, yymmdd, type PassportReading, type ReadStep } from '../platform/passport.js'
import { button, el } from './dom.js'

const STEP_WORDS: Record<ReadStep, string> = {
  connecting: 'Found it. Keep it still…',
  unlocking: 'Unlocking the chip. Keep it still…',
  reading: 'Reading. Keep it still…',
  lost: 'It moved away. Hold it against the phone again.'
}

/**
 * A date as three typed numbers. Not the system's date picker: that opens on
 * today and has to be walked back month by month to a year of birth.
 */
function dateFields(testid: string): { root: HTMLElement; value(): string | null; clear(): void } {
  const root = el('div', 'passport-date')
  const box = (name: string, placeholder: string, digits: number): HTMLInputElement => {
    const i = el('input', 'hn-input')
    i.inputMode = 'numeric'
    i.autocomplete = 'off'
    i.maxLength = digits
    i.placeholder = placeholder
    i.setAttribute('aria-label', name)
    i.dataset.testid = `${testid}-${name.toLowerCase()}`
    return i
  }
  const [day, month, year] = [box('Day', 'DD', 2), box('Month', 'MM', 2), box('Year', 'YYYY', 4)]
  // On to the next box once one is full, so the three type as one number.
  const boxes = [day, month, year]
  boxes.forEach((b, n) =>
    b.addEventListener('input', () => {
      b.value = b.value.replace(/\D/g, '')
      if (b.value.length === b.maxLength) boxes[n + 1]?.focus()
    })
  )
  root.append(day, month, year)
  return {
    root,
    value: () => yymmdd(day.value, month.value, year.value),
    clear: () => boxes.forEach((b) => (b.value = ''))
  }
}

/**
 * Asks for the three things printed in a passport, then reads its chip. `done`
 * gets the reading; what was typed and what was read are held only until
 * then, and the fields are emptied.
 */
export function passportForm(done: (reading: PassportReading) => void): { root: HTMLElement; stop(): void } {
  const root = el('div', 'passport')
  root.dataset.testid = 'passport-form'
  const field = (label: string, input: HTMLElement, hint?: string): HTMLElement => {
    // Not a <label>: a date is three boxes, and a label would send every tap to the first.
    const l = el('div', 'passport-field')
    l.append(el('span', '', label), input, ...(hint ? [el('span', 'dim', hint)] : []))
    return l
  }
  const number = el('input', 'hn-input')
  number.autocapitalize = 'characters'
  number.autocomplete = 'off'
  number.spellcheck = false
  number.maxLength = 9
  number.setAttribute('aria-label', 'Document number')
  number.dataset.testid = 'passport-number'
  const born = dateFields('passport-born')
  const expires = dateFields('passport-expires')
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
    if (!number.value.trim()) return say('Type the document number, as it is printed in the passport.', 'bad')
    const [dateOfBirth, dateOfExpiry] = [born.value(), expires.value()]
    if (!dateOfBirth) return say('The date of birth is not a date. Type the day, the month as a number, and all four digits of the year.', 'bad')
    if (!dateOfExpiry) return say('The date of expiry is not a date. Type the day, the month as a number, and all four digits of the year.', 'bad')
    const key = { documentNumber: number.value.trim(), dateOfBirth, dateOfExpiry }
    const nfc = await passport.support()
    if (nfc === 'none') return say('This phone cannot read a passport: it has no NFC.', 'bad')
    if (nfc === 'off') return say("NFC is switched off. Turn it on in the phone's settings, then try again.", 'bad')
    reading = true
    go.hidden = true
    stop.hidden = false
    say('Hold the passport, open at its photo page or closed, flat against the back of the phone.')
    try {
      const got = await passport.read(key, (step) => say(STEP_WORDS[step]))
      number.value = ''
      born.clear()
      expires.clear()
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
    field('Date of birth', born.root),
    field('Date of expiry', expires.root),
    go,
    stop,
    status
  )
  return {
    root,
    stop: () => {
      if (reading) passport.cancel()
      number.value = ''
      born.clear()
      expires.clear()
    }
  }
}
