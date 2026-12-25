import { shortAddress, toChecksumAddress } from '@souspli/shell/address.js'
import { letterView, type Place } from '../platform/letter-view.js'
import type { CoreApi, LetterRow } from '../shared/api.js'
import { credentialWords } from '../shared/credential-words.js'
import { argsJson, base64 } from '../shared/args-json.js'
import { button, el, notify } from './dom.js'

const who = (r: LetterRow): string => r.petname ?? shortAddress(r.authorKey)
const when = (ms: number): string => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

/** The letters on this phone, and one of them open.
 *
 *  A letter's program is a stranger's. It is drawn by the container, in a web
 *  view of its own over `stage`, and everything that says who signed it is
 *  drawn here, where the letter cannot reach. */
export function createLettersPage(
  core: CoreApi,
  on: { open(envelopeHash: string): void; replies(envelopeHash: string): void; back(): void }
): { root: HTMLElement; add(raw: Uint8Array): Promise<void>; list(): Promise<void>; replies(envelopeHash: string): Promise<void>; letter(envelopeHash: string): Promise<void>; close(): void; refresh(): void } {
  const root = el('section', 'hn-page letters')
  root.dataset.testid = 'letters-page'
  root.hidden = true
  const bar = el('header', 'hn-bar')
  const body = el('div', 'hn-body')
  const facts = el('div', 'letter-facts')
  const stage = el('div', 'letter-stage')
  stage.dataset.testid = 'letter-stage'
  root.append(bar, body, facts, stage)

  /** Which opening is the current one: a slow one must not land on a later page. */
  let turn = 0
  let showing: 'list' | 'replies' | 'letter' | null = null

  const place = (): Place => {
    const r = stage.getBoundingClientRect()
    return { x: r.left, y: r.top, width: r.width, height: r.height, pageWidth: window.innerWidth }
  }
  const moved = (): void => {
    if (showing === 'letter') void letterView?.place(place()).catch(() => undefined)
  }
  new ResizeObserver(moved).observe(stage)
  window.addEventListener('resize', moved)
  void letterView?.addListener('gone', () => {
    if (showing === 'letter') stage.replaceChildren(el('p', 'dim', 'This letter stopped working and was closed.'))
  })

  function close(): void {
    turn++
    showing = null
    void letterView?.close().catch(() => undefined)
  }

  /** Bytes that say they are a letter: from a file picked here, or one another app handed over. */
  async function add(raw: Uint8Array): Promise<void> {
    try {
      const r = await core.letterAdd(raw)
      if (r.status === 'valid' && typeof r.envelopeHash === 'string') on.open(r.envelopeHash)
      else notify(`Not opened: ${String(r.reason ?? 'it is not a letter')}`, 'danger')
    } catch (e) {
      notify((e as Error).message, 'danger')
    }
  }

  const file = el('input')
  file.type = 'file'
  file.hidden = true
  file.dataset.testid = 'letters-file'
  file.addEventListener('change', () => {
    const chosen = file.files?.[0]
    file.value = ''
    if (!chosen) return
    void chosen.arrayBuffer().then((b) => add(new Uint8Array(b)))
  })

  function rowList(rows: LetterRow[]): HTMLElement {
    const items = el('ul', 'hn-list')
    for (const r of rows) {
      const row = el('li', 'hn-row letter-row')
      row.dataset.testid = 'letter-row'
      const open = el('button', 'letter-open')
      open.type = 'button'
      open.append(
        el('span', r.read ? 'hn-titleline' : 'hn-titleline unread', r.title ?? `A ${r.type}`),
        el('span', 'hn-sub', [r.type, who(r), when(r.received), ...(r.sealed ? ['sealed'] : [])].join(' · '))
      )
      open.addEventListener('click', () => on.open(r.envelopeHash))
      row.append(open)
      items.append(row)
    }
    return items
  }

  function backButton(label: string): HTMLElement {
    const back = el('button', 'hn-link letter-back', label)
    back.type = 'button'
    back.addEventListener('click', on.back)
    return back
  }

  /** The letters here that say they reply to one. The list leaves them out. */
  async function replies(envelopeHash: string): Promise<void> {
    close()
    showing = 'replies'
    const mine = turn
    bar.replaceChildren(backButton('‹ Back'), el('span', 'hn-brand', 'Replies'))
    facts.hidden = stage.hidden = true
    body.hidden = false
    body.replaceChildren()
    const rows = await core.letterReplies(envelopeHash)
    if (mine !== turn) return
    body.replaceChildren(rows.length === 0 ? el('p', 'hn-empty', 'No replies to it are on this phone.') : rowList(rows))
  }

  async function list(): Promise<void> {
    close()
    showing = 'list'
    bar.replaceChildren(el('span', 'hn-brand', 'Letters'))
    facts.hidden = stage.hidden = true
    body.hidden = false
    const rows = await core.letters()
    if (showing !== 'list') return
    body.replaceChildren(
      button('Open a letter from a file', () => file.click(), 'letters-add'),
      file,
      rows.length === 0 ? el('p', 'hn-empty', 'No letters yet. One that someone sends you as a file can be opened here.') : rowList(rows)
    )
  }

  function says(text: string): void {
    stage.replaceChildren(el('p', 'dim letter-says', text))
  }

  async function letter(envelopeHash: string): Promise<void> {
    close()
    const mine = turn
    showing = 'letter'
    body.hidden = true
    facts.hidden = stage.hidden = false
    bar.replaceChildren(backButton('‹ Back'))
    facts.replaceChildren()
    says('Opening…')

    const opened = await core.letterOpen(envelopeHash)
    if (mine !== turn) return
    if ('error' in opened) return says(opened.error)
    const h = opened.header
    // The letter's own words are marked as its own: it may call itself anything.
    facts.replaceChildren(
      el('p', 'letter-title', h.title ?? `A ${h.type}`),
      el('p', 'dim', `Signed by ${h.petname ? `${h.petname}, ` : ''}${toChecksumAddress(h.authorKey)}. The signature was checked on this phone.`),
      el('p', 'dim', `It calls itself a ${h.type}.${h.sealed ? ' Sealed: only the people it was written to can read it.' : ''}`)
    )
    if (opened.credential === 'not-here') {
      facts.append(el('p', 'dim', 'It carries an identity document. This phone cannot check one yet; Souspli on a computer can.'))
    } else if (opened.credential === 'checkable') {
      const line = el('p', 'dim letter-credential', 'Checking the proof it carries…')
      line.dataset.testid = 'letter-credential'
      facts.append(line)
      void core.letterCredential(envelopeHash).then(
        (verdict) => {
          if (mine !== turn || !verdict) return
          line.textContent = credentialWords(verdict)
          line.dataset.status = verdict.status
        },
        (e) => {
          console.warn('letter credential', String(e))
          if (mine === turn) line.textContent = 'The proof it carries could not be checked just now.'
        }
      )
    }
    const to = opened.replyTo
    if (to) {
      // What it replies to is the letter's word. Whether that letter is here is ours.
      const line = el('p', 'dim letter-reply')
      line.dataset.testid = 'letter-reply'
      if (to.held) {
        const open = el('button', 'hn-link', to.title ?? `a ${to.type ?? 'letter'}`)
        open.type = 'button'
        open.dataset.testid = 'letter-reply-open'
        open.addEventListener('click', () => on.open(to.envelopeHash))
        line.append('It says it replies to ', open, ', which is on this phone.')
      } else {
        line.append(`It says it replies to a letter that is not on this phone (${to.envelopeHash.slice(0, 8)}…${to.envelopeHash.slice(-6)}).`)
      }
      facts.append(line)
    }
    if (opened.replies > 0) {
      const line = el('p', 'dim letter-reply')
      const see = el('button', 'hn-link', opened.replies === 1 ? '1 letter on this phone' : `${opened.replies} letters on this phone`)
      see.type = 'button'
      see.dataset.testid = 'letter-replies'
      see.addEventListener('click', () => on.replies(envelopeHash))
      line.append(see, opened.replies === 1 ? ' says it replies to this.' : ' say they reply to this.')
      facts.append(line)
    }
    if (!letterView) return says('Letters cannot be opened on this device yet. On a computer, Souspli opens them.')
    const support = await letterView.support()
    if (mine !== turn) return
    if (!support.ok) {
      return says(
        support.webView < support.needs
          ? `To open a letter safely this phone needs Android System WebView ${support.needs} or later, and has ${support.webView}. It is updated from the Play Store.`
          : `This phone cannot keep a letter away from the network, so it is not opened. (${support.missing.join(', ')})`
      )
    }
    try {
      await guarded
      stage.replaceChildren()
      await letterView.open({
        ...place(),
        html: base64(opened.html),
        args: argsJson(opened.args),
        attachments: opened.attachments.map((a) => ({ name: a.name, mime: a.mime, data: base64(a.bytes) }))
      })
      // Someone left while it was opening.
      if (mine !== turn) void letterView.close()
    } catch (e) {
      if (mine === turn) says(`This letter could not be opened. (${(e as Error).message})`)
    }
  }

  return { root, add, list, replies, letter, close, refresh: () => void (showing === 'list' && list()) }
}

/** Settled once the app's web views can reach its relays and nothing else. */
let guarded: Promise<void> = Promise.resolve()

/** Call with the relays' hosts at the start, and again when they change. */
export function guardNetwork(hosts: string[]): void {
  if (!letterView) return
  const view = letterView
  guarded = guarded.catch(() => undefined).then(() => view.guard({ except: hosts }))
  // Opening a letter waits on this and reports it. Here it is only noted.
  guarded.catch((e: Error) => console.warn('guard', e.message))
}
