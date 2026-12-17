import type { RelayStatus } from '@souspli/shell/nostr/index.js'
import { toChecksumAddress } from '@souspli/shell/address.js'
import { identityStore } from '../platform/identity.js'
import type { CoreApi } from '../shared/api.js'
import { button, el, notify } from './dom.js'

/** Your name, your identity, and how the relays are doing. */
export function createYouPage(core: CoreApi, address: string): { root: HTMLElement; show(): Promise<void>; relays(r: RelayStatus[]): void } {
  const root = el('section', 'you')
  root.dataset.testid = 'you-page'
  root.hidden = true
  const name = el('div')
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

  function backup(): HTMLElement {
    const box = el('div')
    const closed = (): void =>
      box.replaceChildren(
        el('p', 'dim', 'Your identity is a private key kept on this phone only. Lose the phone without a copy and it is gone; nobody can reset it.'),
        button('Show private key', warn)
      )
    const warn = (): void =>
      box.replaceChildren(
        el('p', '', 'Anyone who sees this key can post as you, for good. Show it only where nobody is looking, and keep the copy somewhere safe.'),
        button('Show it', () => void show(), 'btn--danger'),
        button('Cancel', closed)
      )
    const show = async (): Promise<void> => {
      const { secretHex } = await identityStore.load()
      const key = el('p', 'mono secret', secretHex ?? '')
      key.dataset.testid = 'you-secret'
      box.replaceChildren(key, button('Hide', closed))
    }
    closed()
    return box
  }

  function replace(): HTMLElement {
    const box = el('div')
    const closed = (): void =>
      box.replaceChildren(
        el('p', 'dim', 'Already using Souspli on a computer? Bring that identity here and be the same person on both.'),
        button('Use another identity', form)
      )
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
        box.replaceChildren(
          el('p', '', 'From now on this phone will post as:'),
          el('p', 'mono', toChecksumAddress(r.address)),
          el('p', 'dim', 'What you posted as your current identity stays posted under it. Save its private key first if you may want it back.'),
          button('Use this identity', () => void identityStore.save({ secretHex: r.secretHex }).then(() => location.reload(), (e) => notify(String(e), 'danger')), 'btn--danger'),
          button('Cancel', closed)
        )
      }
      box.replaceChildren(
        typed,
        el('label', 'dim', 'Account number, if it is a recovery phrase'),
        account,
        err,
        button('Continue', () => void check()),
        button('Cancel', closed)
      )
    }
    closed()
    return box
  }

  root.append(
    section('Your name', name),
    section('Your identity', el('p', 'mono', toChecksumAddress(address)), backup()),
    section('From another device', replace()),
    section('Relays', relays)
  )
  return {
    root,
    async show() {
      await drawName()
      drawRelays(await core.relays())
    },
    relays: drawRelays
  }
}
