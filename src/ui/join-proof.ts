import type { CoreApi, ForumAdmission } from '../shared/api.js'
import type { PassportReading } from '../platform/passport.js'
import { button, el } from './dom.js'
import { passportForm } from './passport.js'
import { prove } from './prove.js'

/**
 * Joining a forum that admits by passport proof: read the passport, make the
 * proof on this phone, publish the proof and the name. Resolves with what the
 * forum page expects of a join: the new state, or an error in words.
 *
 * The reading exists from the chip's answer until the proof is made, in this
 * page and in the worker that proves, and is stored nowhere.
 */
export function joinWithPassport(core: CoreApi, name: string, admission: ForumAdmission, invited?: string): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    const d = el('dialog', 'sheet join-proof')
    d.dataset.testid = 'join-proof'
    const body = el('div')
    const status = el('p', 'join-proof-status')
    status.dataset.testid = 'join-proof-status'
    status.setAttribute('role', 'status')
    let stopProving: (() => void) | null = null
    let settled = false
    const finish = (r: Record<string, unknown>): void => {
      if (settled) return
      settled = true
      form.stop()
      stopProving?.()
      d.close()
      d.remove()
      resolve(r)
    }
    const cancel = button('Cancel', () => finish({ error: 'Not joined.' }))

    /** Publish a proof already made. If that fails the proof is kept, so
     *  trying again does not mean a second minute of proving. */
    async function join(pkg: unknown): Promise<void> {
      // From here it is published: there is no taking it back, so no Cancel.
      cancel.hidden = true
      retry.hidden = true
      status.dataset.tone = 'plain'
      status.textContent = 'Checking the proof and joining…'
      const r = await core.forumJoinWithProof(name, pkg, invited).catch((e: Error) => ({ error: e.message }) as Record<string, unknown>)
      if (typeof r.error !== 'string') return finish(r)
      if (settled) return
      cancel.hidden = false
      retry.hidden = false
      retry.onclick = () => void join(pkg)
      status.textContent = r.error.charAt(0).toUpperCase() + r.error.slice(1) + '.'
      status.dataset.tone = 'bad'
    }

    async function proveAndJoin(reading: PassportReading): Promise<void> {
      body.hidden = true
      status.textContent = 'Making the proof on this phone. This takes about a minute; keep Souspli open.'
      const proving = prove(
        { dg1: reading.dg1, sod: reading.sod, address: admission.address, scope: admission.scope, ...(admission.minAge !== undefined ? { minAge: admission.minAge } : {}), ...(admission.nationalityIn ? { nationalityIn: admission.nationalityIn } : {}) },
        (done, total) => {
          status.textContent = done < total ? `Making the proof on this phone: part ${done + 1} of ${total}. Keep Souspli open.` : 'Checking the proof…'
        }
      )
      stopProving = proving.stop
      let pkg: unknown
      try {
        pkg = await proving.result
      } catch (e) {
        stopProving = null
        if (settled) return
        body.hidden = false
        status.textContent = (e as Error).message
        status.dataset.tone = 'bad'
        return
      }
      stopProving = null
      await join(pkg)
    }

    const retry = button('Try again', () => undefined, 'btn')
    retry.dataset.testid = 'join-proof-retry'
    retry.hidden = true

    const form = passportForm((reading) => {
      status.dataset.tone = 'plain'
      void proveAndJoin(reading)
    })
    body.append(
      el('p', '', `This forum admits by ${admission.requires}.`),
      el(
        'p',
        'dim',
        'Souspli reads your passport’s chip and makes a proof of just that, here on this phone. The proof is published under your name in the forum; it carries no name, number, photo or date of birth. One passport is one member. The reading itself is used once and not kept, and nothing of it leaves the phone.'
      ),
      form.root
    )
    d.append(el('h2', '', 'Join with your passport'), body, status, retry, cancel)
    d.addEventListener('cancel', (e) => {
      // The system's Back: the same as Cancel, where Cancel is still offered.
      e.preventDefault()
      if (!cancel.hidden) finish({ error: 'Not joined.' })
    })
    document.body.append(d)
    d.showModal()
  })
}
