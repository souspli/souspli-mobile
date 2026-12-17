import '@souspli/shell/chrome/evm-ui.css'
import './app.css'
import { createForumPage, type ForumRoute } from '@souspli/shell/chrome/forum.js'
import { shortAddress, toChecksumAddress } from '@souspli/shell/address.js'
import type { RelayStatus } from '@souspli/shell/nostr/index.js'
import { identityStore } from '../platform/identity.js'
import { startCore } from './core.js'
import { button, el, notify } from './dom.js'
import { createYouPage } from './you.js'

const app = document.getElementById('app')!

/** Something is wrong that only a person can sort out. */
function stopped(title: string, why: string): void {
  const page = el('section', 'stopped')
  page.append(el('h1', '', title), el('p', '', why), button('Try again', () => location.reload()))
  app.replaceChildren(page)
}

type Place = { tab: 'you' } | { tab: 'forum'; route: ForumRoute }

async function main(): Promise<void> {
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

  // ── Places, and the Back button ────────────────────────────────────────────
  let place: Place = { tab: 'forum', route: { page: 'top' } }
  const went = (next: Place): void => {
    const same = JSON.stringify(next) === JSON.stringify(place)
    place = next
    if (!same) history.pushState(next, '')
  }
  history.replaceState(place, '')

  const forum = createForumPage({
    shell: {
      forumState: () => core.forumState(),
      forumJoin: (name) => core.forumJoin(name),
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
    onRoute: (route) => went({ tab: 'forum', route }),
    onJoinSettled(joined) {
      if (!joined) notify('Nothing was sent. You can join whenever you like.')
    },
    notify,
    shortKey: (k) => shortAddress(k),
    fullKey: (k) => toChecksumAddress(k)
  })
  const you = createYouPage(core, address)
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
    forum: tab('Forum', 'forum', () => go({ tab: 'forum', route: { page: 'top' } })),
    you: tab('You', 'you', () => go({ tab: 'you' }))
  }

  async function show(p: Place): Promise<void> {
    for (const [name, b] of Object.entries(buttons)) b.setAttribute('aria-current', String(name === p.tab))
    you.root.hidden = p.tab !== 'you'
    if (p.tab === 'you') {
      forum.close()
      await you.show()
    } else await forum.open(p.route)
  }
  const go = (p: Place): void => {
    went(p)
    void show(p)
  }
  addEventListener('popstate', (e) => {
    place = (e.state as Place | null) ?? { tab: 'forum', route: { page: 'top' } }
    void show(place)
  })

  app.replaceChildren(offline, forum.root, you.root, tabs)
  onChanged = () => forum.refresh()
  onRelays = (list) => {
    you.relays(list)
    offline.hidden = list.length === 0 || list.some((r) => r.state !== 'closed' && r.state !== 'failed')
  }

  // Android stops a hidden app's sockets without telling them.
  let hiddenAt = 0
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenAt = Date.now()
    else if (Date.now() - hiddenAt > 20_000) void core.reconnect()
  })
  await show(place)
}

main().catch((e) => stopped('Souspli could not start', String((e as Error)?.message ?? e)))
