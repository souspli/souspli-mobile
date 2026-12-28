import { joinWithPassport } from './join-proof.js'
import '@souspli/shell/chrome/evm-ui.css'
import './app.css'
import { createForumPage } from '@souspli/shell/chrome/forum.js'
import { shortAddress, toChecksumAddress } from '@souspli/shell/address.js'
import type { RelayStatus } from '@souspli/shell/nostr/index.js'
import { identityStore } from '../platform/identity.js'
import { onIncoming } from '../platform/incoming.js'
import { startCore } from './core.js'
import { button, el, notify } from './dom.js'
import { showMore } from './more.js'
import { closeSheet } from './sheet.js'
import { HOME, Trail, type Place } from './trail.js'
import { termsAgreed } from './terms.js'
import { createYouPage } from './you.js'
import { createLettersPage, guardNetwork } from './letters.js'

declare global {
  interface Window {
    /** Asked by MainActivity when Back is pressed. False: nowhere to go. */
    souspliBack?: () => boolean
  }
}

const app = document.getElementById('app')!

/** Something is wrong that only a person can sort out. */
function stopped(title: string, why: string): void {
  const page = el('section', 'stopped')
  page.append(el('h1', '', title), el('p', '', why), button('Try again', () => location.reload()))
  app.replaceChildren(page)
}

async function main(): Promise<void> {
  // Nothing is made, read or sent before this.
  await termsAgreed(app)
  app.replaceChildren()
  let onChanged = (): void => undefined
  let onRelays = (_r: RelayStatus[]): void => undefined
  const core = startCore({
    changed: () => onChanged(),
    relays: (r) => onRelays(r),
    crashed: (why) => stopped('Souspli stopped', why)
  })

  let secretHex: string
  try {
    const held = (await identityStore.load()).secretHex
    secretHex = held ?? (await core.newSecret())
    if (!held) await identityStore.save({ secretHex })
  } catch (e) {
    return stopped('Your identity could not be read', `It has not been replaced, and may still be readable after a restart of the phone. (${(e as Error).message})`)
  }
  let address: string
  try {
    address = (await core.boot(secretHex)).address
  } catch (e) {
    return stopped('Your letters could not be opened', `Is Souspli open twice? (${(e as Error).message})`)
  }
  // A library is not a cache. The answer may be no, and it still works then.
  void navigator.storage.persist?.()

  const trail = new Trail()
  const forum = createForumPage({
    shell: {
      forumState: () => core.forumState(),
      async forumJoin(name) {
        // A forum that admits by passport proof asks for more than a name.
        const admission = await core.forumAdmission()
        if (!admission) return core.forumJoin(name)
        if ('error' in admission) return { error: admission.error }
        return joinWithPassport(core, name, admission)
      },
      forumFront: (sort) => core.forumFront(sort),
      forumItem: (h) => core.forumItem(h),
      forumSubmit: (input) => core.forumSubmit(input),
      async forumOpenLink(h) {
        const url = await core.forumLink(h)
        // Leaves the app: the system browser opens it, never this web view.
        if (url) window.open(url, '_blank', 'noopener')
        return url !== null
      },
      vote: (h, dir) => core.vote(h, dir),
      overlay: () => undefined
    },
    setVisible: () => undefined,
    onRoute: (route) => trail.go({ tab: 'forum', route }),
    more: (row) =>
      showMore(core, row, shortAddress, () => {
        // Not on a page whose post has just gone.
        const { here } = trail
        const onIt = here.tab === 'forum' && here.route.page === 'item'
        if (onIt) void core.forumItem(here.route.page === 'item' ? here.route.hash : '').then((r) => (r.error ? back() : void show(here)))
        else void show(here)
      }),
    onJoinSettled(joined) {
      if (!joined) notify('Nothing was sent. You can join whenever you like.')
    },
    notify,
    shortKey: (k) => shortAddress(k),
    fullKey: (k) => toChecksumAddress(k)
  })
  const you = createYouPage(core, address, () => go(HOME))
  const letters = createLettersPage(core, { open: (h) => go({ tab: 'letters', open: h }), replies: (h) => go({ tab: 'letters', replies: h }), back: () => void back() })
  // Before any letter is opened, and again when a relay is added.
  let guardedFor = ''
  const guard = (): void =>
    void core.relayHosts().then((hosts) => {
      const key = hosts.sort().join(' ')
      if (key === guardedFor) return
      guardedFor = key
      guardNetwork(hosts)
    })
  guard()
  const offline = el('div', 'offline', 'Not connected. You are seeing what this phone already has.')
  offline.hidden = true

  const tabs = el('nav', 'tabs')
  const tab = (label: string, name: Place['tab'], onClick: () => void): HTMLButtonElement => {
    const b = el('button', 'tab', label)
    b.type = 'button'
    b.dataset.testid = `tab-${name}`
    b.addEventListener('click', onClick)
    tabs.append(b)
    return b
  }
  const buttons = {
    forum: tab('Forum', 'forum', () => go(HOME)),
    letters: tab('Letters', 'letters', () => go({ tab: 'letters' })),
    you: tab('You', 'you', () => go({ tab: 'you' }))
  }

  async function show(p: Place): Promise<void> {
    for (const [name, b] of Object.entries(buttons)) b.setAttribute('aria-current', String(name === p.tab))
    you.root.hidden = p.tab !== 'you'
    letters.root.hidden = p.tab !== 'letters'
    you.conceal()
    if (p.tab !== 'letters') letters.close()
    if (p.tab !== 'forum') forum.close()
    if (p.tab === 'you') await you.show()
    else if (p.tab === 'letters') await (p.open ? letters.letter(p.open) : p.replies ? letters.replies(p.replies) : letters.list())
    else await forum.open(p.route)
  }
  const go = (p: Place): void => {
    trail.go(p)
    void show(p)
  }
  const back = (): boolean => {
    if (closeSheet()) return true
    const p = trail.back()
    if (p) void show(p)
    return p !== null
  }
  window.souspliBack = back

  app.replaceChildren(offline, forum.root, letters.root, you.root, tabs)
  onChanged = () => {
    forum.refresh()
    letters.refresh()
  }
  onRelays = (list) => {
    you.relays(list)
    guard()
    offline.hidden = list.length === 0 || list.some((r) => r.state !== 'closed' && r.state !== 'failed')
  }

  // Android stops a hidden app's sockets without telling them.
  let hiddenAt = 0
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      hiddenAt = Date.now()
      you.conceal()
    } else if (Date.now() - hiddenAt > 20_000) void core.reconnect()
  })
  await show(trail.here)
  // Only now: a file handed over waits until there is a page to show it on,
  // and until the terms have been agreed to.
  onIncoming(
    (raw) => {
      closeSheet()
      void letters.add(raw)
    },
    (why) => notify(`Not opened: ${why}`, 'danger'),
    // An invitation to a forum, tapped in another app (the only link the app
    // answers to).
    (url) => {
      closeSheet()
      go({ tab: 'you' })
      you.invited(url)
    }
  )
}

main().catch((e) => stopped('Souspli could not start', String((e as Error)?.message ?? e)))
