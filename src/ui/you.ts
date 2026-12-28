import type { RelayStatus } from '@souspli/shell/nostr/index.js'
import { shortAddress, toChecksumAddress } from '@souspli/shell/address.js'
import { identityQr } from '@souspli/shell/chrome/identity-qr.js'
import { device } from '../platform/device.js'
import { identityStore } from '../platform/identity.js'
import type { CoreApi } from '../shared/api.js'
import { button, el, notify } from './dom.js'
import { forumsSection } from './forums.js'
import { passportForm } from './passport.js'
import { scanIdentity } from './scan.js'

/** An address on one line, at whatever size that takes. */
const addressLine = (address: string): HTMLElement => el('p', 'mono address', toChecksumAddress(address))

/** Your name, your identity, and how the relays are doing. */
export function createYouPage(core: CoreApi, address: string, forumShown: () => void): { root: HTMLElement; show(): Promise<void>; conceal(): void; relays(r: RelayStatus[]): void; invited(invitation: string): void } {
  const root = el('section', 'you')
  root.dataset.testid = 'you-page'
  root.hidden = true
  /** Put away a key that is on the screen, and a camera that is on. */
  const concealers: (() => void)[] = []
  const name = el('div')
  const blocked = el('div')
  const filter = el('input')
  filter.type = 'checkbox'
  filter.dataset.testid = 'you-filter'
  filter.addEventListener('change', () => void core.setWordFilter(filter.checked).catch((e: Error) => notify(e.message, 'danger')))
  const relays = el('div')

  const section = (title: string, ...body: Node[]): HTMLElement => {
    const s = el('section', 'card')
    s.append(el('h2', '', title), ...body)
    return s
  }

  function drawRelays(list: RelayStatus[]): void {
    relays.replaceChildren(
      ...(list.length === 0 ? [el('p', 'dim', 'None yet. Joining the forum adds its relay.')] : []),
      ...list.map((r) => {
        const row = el('div', 'relay')
        row.dataset.state = r.state
        row.append(el('span', 'mono', r.url), el('span', 'dim', r.state === 'open' ? 'connected' : (r.error ?? r.state)))
        return row
      })
    )
  }

  async function drawName(): Promise<void> {
    const state = await core.forumState()
    if (!state.joined) return name.replaceChildren(el('p', 'dim', 'You choose one when you join the forum.'))
    const input = el('input', 'hn-input')
    input.value = typeof state.name === 'string' ? state.name : ''
    input.maxLength = 32
    input.autocomplete = 'off'
    input.setAttribute('aria-label', 'Your name')
    input.dataset.testid = 'you-name'
    const save = button('Save', () => {
      save.disabled = true
      void core
        .setForumName(input.value)
        .then((r) => (typeof r.error === 'string' ? notify(r.error, 'danger') : notify('Name changed.', 'success')))
        .finally(() => (save.disabled = false))
    })
    name.replaceChildren(input, el('p', 'dim', 'Public, signed by you, and not verified by anyone.'), save)
  }

  async function drawBlocked(): Promise<void> {
    const { authors, hiddenLetters } = await core.blockList()
    blocked.replaceChildren(
      ...(authors.length === 0 ? [el('p', 'dim', 'You have not blocked anyone.')] : []),
      ...authors.map((a) => {
        const row = el('div', 'blocked')
        row.dataset.testid = 'blocked-author'
        const who = el('span')
        who.append(el('span', '', a.name || 'No name'), el('span', 'mono dim', ` ${shortAddress(a.key)}`))
        row.append(who, button('Unblock', () => void core.unblockAuthor(a.scheme, a.key).then(drawBlocked)))
        return row
      }),
      ...(hiddenLetters > 0
        ? [
            el('p', 'dim', `${hiddenLetters} ${hiddenLetters === 1 ? 'post or comment' : 'posts and comments'} you reported or hid.`),
            button('Show them again', () => void core.showHiddenLetters().then(drawBlocked))
          ]
        : [])
    )
  }

  function filterChoice(): HTMLElement {
    const label = el('label', 'choice')
    label.append(filter, el('span', '', 'Fold posts that may be offensive'))
    return label
  }

  const copyButton = (label: string, text: string, secret: boolean): HTMLButtonElement => {
    const b = button(label, () =>
      void device.copy({ text, secret }).then(
        () => {
          b.textContent = 'Copied'
          setTimeout(() => (b.textContent = label), 1500)
        },
        () => notify('Could not copy it.', 'danger')
      )
    )
    return b
  }

  function backup(): HTMLElement {
    const box = el('div')
    const closed = (): void => {
      void device.shield({ on: false })
      box.replaceChildren(
        el('p', 'dim', 'Your identity is a private key kept on this phone only. Lose the phone without a copy and it is gone; nobody can reset it.'),
        button('Show private key', warn)
      )
    }
    const warn = (): void =>
      box.replaceChildren(
        el('p', '', 'Anyone who sees this key can post as you, for good. Show it only where nobody is looking, and keep the copy somewhere safe.'),
        button('Show it', () => void show(), 'btn--danger'),
        button('Cancel', closed)
      )
    const show = async (): Promise<void> => {
      const { secretHex } = await identityStore.load()
      if (!secretHex) return notify('There is no key to show.', 'danger')
      await device.shield({ on: true })
      const key = el('p', 'mono secret', secretHex)
      key.dataset.testid = 'you-secret'
      const qr = identityQr(secretHex)
      qr.className = 'qr'
      box.replaceChildren(
        qr,
        el('p', 'dim', 'On your other phone, open Souspli, then You → Use another identity → Scan a code. Scan it with nothing else: the code is the key.'),
        key,
        copyButton('Copy', secretHex, true),
        button('Hide', closed)
      )
    }
    concealers.push(closed)
    closed()
    return box
  }

  function replace(): HTMLElement {
    const box = el('div')
    let stopCamera = (): void => undefined
    const closed = (): void => {
      stopCamera()
      box.replaceChildren(
        el('p', 'dim', 'Already using Souspli on a computer? Bring that identity here and be the same person on both.'),
        button('Use another identity', form)
      )
    }
    const confirm = (r: { secretHex: string; address: string }): void => {
      stopCamera()
      if (r.address.replace(/^0x/i, '').toLowerCase() === address.toLowerCase()) {
        closed()
        return notify('That is the identity this phone already uses.')
      }
      box.replaceChildren(
        el('p', '', 'From now on this phone will post as:'),
        addressLine(r.address),
        el('p', 'dim', 'What you posted as your current identity stays posted under it. Save its private key first if you may want it back.'),
        button('Use this identity', () => void identityStore.save({ secretHex: r.secretHex }).then(() => location.reload(), (e) => notify(String(e), 'danger')), 'btn--danger'),
        button('Cancel', closed)
      )
    }
    const scan = (): void => {
      const camera = scanIdentity((secretHex) => {
        void core.readSecret(secretHex, 0).then((r) => ('error' in r ? (closed(), notify(r.error, 'danger')) : confirm(r)))
      })
      stopCamera = camera.stop
      box.replaceChildren(camera.root, button('Cancel', closed))
    }
    const form = (): void => {
      const typed = el('textarea', 'hn-textarea mono')
      typed.placeholder = 'private key, or recovery phrase'
      typed.autocapitalize = 'none'
      typed.autocomplete = 'off'
      typed.spellcheck = false
      typed.dataset.testid = 'you-import'
      const account = el('input', 'hn-input')
      account.type = 'number'
      account.min = '1'
      account.max = '100'
      account.value = '1'
      account.setAttribute('aria-label', 'Account number, for a recovery phrase')
      const err = el('p', 'error')
      const check = async (): Promise<void> => {
        const r = await core.readSecret(typed.value, Number(account.value) - 1)
        if ('error' in r) return void (err.textContent = r.error)
        typed.value = ''
        confirm(r)
      }
      box.replaceChildren(
        button('Scan a code', scan),
        el('p', 'dim', 'or type or paste it:'),
        typed,
        el('label', 'dim', 'Account number, if it is a recovery phrase'),
        account,
        err,
        button('Continue', () => void check()),
        button('Cancel', closed)
      )
    }
    concealers.push(closed)
    closed()
    return box
  }

  const forums = forumsSection(core, forumShown)
  concealers.push(forums.stop)

  function tryReader(): HTMLElement {
    const box = el('div')
    const result = el('p', 'dim')
    result.dataset.testid = 'passport-result'
    const form = passportForm((r) => {
      result.textContent = `Read ${r.sod.length} bytes of signed hashes and ${r.dg1.length} bytes of the data page. Nothing was kept.`
    })
    concealers.push(form.stop)
    box.append(form.root, result)
    return box
  }

  root.append(
    section('Your name', name),
    section('Forums', forums.root),
    section('Your identity', addressLine(address), copyButton('Copy address', toChecksumAddress(address), false), backup()),
    section('From another device', replace()),
    section(
      'Offensive words',
      filterChoice(),
      el('p', 'dim', 'Slurs, explicit sexual words and threats, from a short English list. You can still open what is folded. This app does not post them, whatever you choose here.')
    ),
    // Test builds only, until joining a forum by proof uses the reader: shows
    // that this phone can read a passport, and says only how much was read.
    ...(import.meta.env.VITE_TEST_PASSPORT_ROOT ? [section('Passport reader (test build)', tryReader())] : []),
    section('Blocked', blocked),
    section('Relays', relays)
  )
  return {
    root,
    async show() {
      await drawName()
      await forums.draw()
      await drawBlocked()
      filter.checked = await core.wordFilter()
      drawRelays(await core.relays())
    },
    conceal: () => concealers.forEach((f) => f()),
    relays: drawRelays,
    invited: (invitation) => forums.follow(invitation)
  }
}
