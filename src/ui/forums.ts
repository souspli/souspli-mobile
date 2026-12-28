import { forumInvitation, invitedForum } from '@souspli/shell/chrome/forum-invitation.js'
import { device } from '../platform/device.js'
import type { CoreApi, ForumInvited, ForumListed } from '../shared/api.js'
import { button, el, notify } from './dom.js'
import { joinWithPassport } from './join-proof.js'
import { textQr } from './qr.js'
import { scanFor } from './scan.js'
import { closeSheet, showSheet } from './sheet.js'

const sentence = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1) + (/[.!?]$/.test(s) ? '' : '.')

/**
 * The forums this phone is in, and the way into another: an invitation, pasted
 * or scanned. There is no list of forums to browse; a forum is reached by
 * being told its address. `shown` is called when the forum on screen changed.
 */
export function forumsSection(core: CoreApi, shown: () => void): { root: HTMLElement; draw(): Promise<void>; stop(): void; follow(invitation: string): void } {
  const root = el('div', 'forums')
  root.dataset.testid = 'forums'
  const list = el('div')
  let stopCamera: (() => void) | null = null
  const stop = (): void => {
    stopCamera?.()
    stopCamera = null
  }

  async function draw(): Promise<void> {
    const state = await core.forumState()
    const forums = (state.forums ?? []) as ForumListed[]
    const community = (state.community ?? {}) as { forumHash?: string | null }
    const builtIn = typeof community.forumHash === 'string' ? community.forumHash : null
    list.replaceChildren(
      ...(forums.length === 0 ? [el('p', 'dim', 'None yet. Join the forum under Forum, or open an invitation to another.')] : []),
      // The forum built into the app, once another was joined first: the Forum
      // tab no longer offers it then, so it is offered here.
      ...(forums.length > 0 && builtIn && !forums.some((f) => f.root === builtIn) ? [communityRow(builtIn)] : []),
      ...forums.map((f) => {
        const row = el('div', 'forum-row')
        row.dataset.testid = 'forums-row'
        const showing = f.root === state.joined
        const what = el('div')
        what.append(el('span', '', f.name ?? 'A forum with no name'), el('span', 'dim', showing ? ' · showing' : ''), ...(f.requires ? [el('p', 'dim', `Admits by ${f.requires}`)] : []))
        const acts = el('div', 'forum-acts')
        acts.append(
          ...(showing ? [] : [button('Show', () => void core.forumSwitch(f.root).then((r) => (r.error ? notify(sentence(String(r.error)), 'danger') : shown())))]),
          button('Invite', () => invite(f)),
          button('Leave', () => leave(f))
        )
        row.append(what, acts)
        return row
      })
    )
  }

  function communityRow(root: string): HTMLElement {
    const row = el('div', 'forum-row')
    row.dataset.testid = 'forums-community'
    const acts = el('div', 'forum-acts')
    acts.append(button('Join', () => void look(root, true)))
    row.append(el('span', 'dim', 'The community forum, where everyone using Souspli starts'), acts)
    return row
  }

  function invite(f: ForumListed): void {
    const link = forumInvitation(f.root)
    const copy = button('Copy the link', () =>
      void device.copy({ text: link, secret: false }).then(
        () => (copy.textContent = 'Copied'),
        () => notify('Could not copy it.', 'danger')
      )
    )
    showSheet(
      `Invite to ${f.name ?? 'this forum'}`,
      el('p', 'dim', 'Anyone with this can find the forum. It lets nobody in by itself: they still have to join, and meet what the forum asks.'),
      textQr(link, 'The invitation, as a QR code'),
      el('p', 'mono invitation', link),
      copy
    )
  }

  function leave(f: ForumListed): void {
    showSheet(
      `Leave ${f.name ?? 'this forum'}?`,
      el('p', 'dim', 'This phone stops showing it. What you posted there stays with everyone who has it, and you can come back with an invitation.'),
      button('Leave', () => void core.forumLeave(f.root).then(() => (closeSheet(), shown(), void draw())), 'btn--danger')
    )
  }

  /** Paste or scan, then look at the forum, then join. */
  function open(): void {
    const typed = el('input', 'hn-input')
    typed.placeholder = 'https://souspli.org/f#…'
    typed.autocapitalize = 'none'
    typed.autocomplete = 'off'
    typed.spellcheck = false
    typed.dataset.testid = 'invitation-text'
    const said = el('p', 'dim')
    said.setAttribute('role', 'status')
    const camera = el('div')
    const follow = (text: string): void => {
      const root = invitedForum(text)
      if (!root) return void (said.textContent = 'That is not an invitation to a forum.')
      stop()
      void look(text)
    }
    const go = button('Open', () => follow(typed.value))
    go.dataset.testid = 'invitation-open'
    const scan = button('Scan a code', () => {
      const c = scanFor(invitedForum, (r) => follow(r), { hint: 'Point the phone at the invitation’s code.', wrong: 'That code is not an invitation to a forum.', instead: 'paste the link' })
      stopCamera = c.stop
      camera.replaceChildren(c.root)
      scan.hidden = true
    })
    showSheet(
      'Open an invitation',
      el('p', 'dim', 'Paste the link you were sent, or scan its code. Looking at the forum connects to the project’s relay, which learns your IP address.'),
      typed,
      go,
      scan,
      camera,
      said
    )
  }

  /** `ours`: the forum built into the app, which the project does run. */
  async function look(invitation: string, ours = false): Promise<void> {
    showSheet('Open an invitation', el('p', 'dim', 'Fetching the forum from the relay…'))
    const got = await core.forumInvited(invitation).catch((e: Error) => ({ error: e.message }))
    if ('error' in got) return showSheet('Open an invitation', el('p', '', sentence(got.error)))
    preview(got, ours)
  }

  function preview(f: ForumInvited, ours: boolean): void {
    const title = f.name ?? 'A forum with no name'
    if (f.joined) {
      return showSheet(title, el('p', 'dim', 'You are already in this forum.'), button('Show it', () => void core.forumSwitch(f.root).then(() => (closeSheet(), shown()))))
    }
    const name = el('input', 'hn-input')
    name.placeholder = 'Your name in this forum'
    name.maxLength = 32
    name.dataset.testid = 'invitation-name'
    const said = el('p', 'dim')
    said.setAttribute('role', 'status')
    const join = button('Join', () => void (async () => {
      if (!name.value.trim()) return void (said.textContent = 'Choose a name first.')
      join.disabled = true
      let r: Record<string, unknown>
      if (f.requires) {
        const admission = await core.forumAdmission(f.root)
        if (!admission || 'error' in admission) {
          join.disabled = false
          return void (said.textContent = sentence(admission ? admission.error : 'this forum does not ask for a proof after all'))
        }
        closeSheet()
        r = await joinWithPassport(core, name.value, admission, f.root)
        if (typeof r.error === 'string') return notify(sentence(r.error), r.error === 'Not joined.' ? 'neutral' : 'danger')
      } else {
        r = await core.forumJoin(name.value, f.root).catch((e: Error) => ({ error: e.message }))
        join.disabled = false
        if (typeof r.error === 'string') return void (said.textContent = sentence(r.error))
        closeSheet()
      }
      shown()
      void draw()
    })())
    join.dataset.testid = 'invitation-join'
    showSheet(
      title,
      ...(f.purpose ? [el('p', '', f.purpose)] : []),
      el('p', 'dim', f.requires ? `Admits by ${f.requires}. ${f.members ?? 0} admitted so far.` : 'Anyone can join with a name.'),
      el(
        'p',
        'dim',
        `${ours ? '' : 'This forum is run by whoever keeps it, not by the Souspli project. '}Your name, posts, comments and upvotes there are public, signed by your key, and cannot be unsaid.${ours ? '' : ' The same rules of conduct apply, and you can report or block as anywhere else.'}`
      ),
      name,
      join,
      said
    )
  }

  const add = button('Open an invitation', open)
  add.dataset.testid = 'forums-open'
  root.append(list, add)
  /** An invitation that came from outside the app, as a tapped link. Tapping
   *  it was the asking; the sheet still says what looking costs before it looks. */
  function follow(invitation: string): void {
    stop()
    if (!invitedForum(invitation)) return notify('That link is not an invitation to a forum.', 'danger')
    const go = button('Look at the forum', () => void look(invitation))
    go.dataset.testid = 'invitation-look'
    showSheet('An invitation to a forum', el('p', 'dim', 'Looking at the forum connects to the project’s relay, which learns your IP address. Nothing is joined yet.'), go)
  }

  return { root, draw, stop, follow }
}
