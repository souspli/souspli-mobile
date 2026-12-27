// The core, off the main thread: the desktop app's own library, forum and relay
// code (vendor/souspli/src/core), and what a phone brings to them.

import sqlite3InitModule from '@sqlite.org/sqlite-wasm'
import { secp256k1 } from '@noble/curves/secp256k1.js'
import { createCore, HEX64, type Core } from '@souspli/core/index.js'
import { cborToJs, fromHex, toHex } from '@souspli/format/index.js'
import { mnemonicToAccounts, validatePrivkeyHex, ethAddressHex } from '@souspli/shell/keyring/hd.js'
import { Identity } from '@souspli/shell/keyring/identity.js'
import { Library } from '@souspli/shell/library/index.js'
import { MAX_INLINE_BUNDLE } from '@souspli/shell/nostr/event.js'
import { NostrService, type RelayStatus } from '@souspli/shell/nostr/index.js'
import { SUGGESTED_RELAY, welcomeForumBundle } from '@souspli/shell/welcome/community.js'
import type { Call, CoreApi, ForumAdmission, ForumInvited, FromWorker } from '../shared/api.js'
import { Admission } from './admission.js'
import { fromBase64 } from '@souspli/shell/credential/bytes.js'
import { Credentials, testRoots } from './credentials.js'
import { letterOpen, letterRow } from './letters.js'
import { blobTable, memoryStore, sqlDb } from './sqlite.js'
import { REPORT_READERS } from '../shared/report-readers.js'

const tell = (m: FromWorker): void => self.postMessage(m)

/** Test builds only: the registry of a made-up state (vite.config.ts). */
const credentials = new Credentials(testRoots(import.meta.env.VITE_TEST_PASSPORT_ROOT))

/** Many letters arriving together are one change to what is on screen. */
let changeDue = false
function changed(): void {
  if (changeDue) return
  changeDue = true
  setTimeout(() => {
    changeDue = false
    tell({ event: 'changed' })
  }, 150)
}

let core: Core | null = null
let library: Library
/** A sealed letter is opened again from the bytes it arrived as. */
let reopen: (envelopeHash: string) => Promise<boolean>
const nostr = new NostrService()
nostr.setMaxBundleBytes(MAX_INLINE_BUNDLE)

async function openStorage(): Promise<{ library: Library; seedStore: ReturnType<typeof blobTable> }> {
  const sqlite3 = await sqlite3InitModule()
  // One worker at a time may hold these files, which is also the rule we want.
  const pool = await sqlite3.installOpfsSAHPoolVfs({ name: 'souspli', initialCapacity: 8 })
  const open = (file: string) => sqlDb(sqlite3, new pool.OpfsSAHPoolDb(file))
  const blobs = open('/blobs.sqlite')
  return {
    library: new Library({ db: open('/index.sqlite'), blobs: blobTable(blobs, 'blobs'), sealed: memoryStore() }, { maxOffers: 500 }),
    seedStore: blobTable(blobs, 'seeds')
  }
}

async function boot(secretHex: string): Promise<{ address: string }> {
  if (core) throw new Error('already open')
  const keyring = new Identity(fromHex(secretHex))
  const storage = await openStorage()
  library = storage.library
  const admission = new Admission()
  // What a sealed letter says is kept in memory only, so after a restart it is
  // read again from what arrived. As reopenSealed in the desktop app.
  reopen = async (envelopeHash) => {
    if (library.sealedOpen(envelopeHash)) return true
    const tarHash = library.sealedTarHash(envelopeHash)
    const tar = tarHash ? storage.seedStore.readAll(tarHash) : null
    if (!tar) return false
    const result = await admission.admit(tar, keyring.unsealer)
    if (result.status !== 'valid' || !result.sealed || toHex(result.envelopeHash) !== envelopeHash) return false
    library.store(result, Date.now())
    return true
  }
  credentials.store = { get: (h) => library.credentialVerdict(h), put: (h, v) => library.setCredentialVerdict(h, v, Date.now()) }
  core = createCore({
    library,
    seedStore: storage.seedStore,
    keyring,
    admission,
    nostr,
    // Proofs about a passport are checked here. A passport letter itself is not yet.
    credentials,
    community: {
      // Replaced in test builds only (vite.config.ts).
      relay: () => import.meta.env.VITE_TEST_RELAY || SUGGESTED_RELAY,
      // Replaced in test builds only (vite.config.ts), like the relay.
      forum: () => (import.meta.env.VITE_TEST_FORUM ? fromBase64(import.meta.env.VITE_TEST_FORUM) : welcomeForumBundle()),
      mayPrompt: () => true
    },
    filterWords: true,
    reportTo: REPORT_READERS,
    // There is no torrent client here: nothing is served, and a pointer is
    // noted for when there is an HTTPS copy to fetch.
    magnetFor: () => null,
    followable: (l) => /^(magnet:\?|https:\/\/)/i.test(l.trim()),
    owedOfferArrived: () => undefined,
    changed,
    // What happened and, for a post a relay did not take, what the relay said. Never a letter's contents.
    record: (e) => console.info('core', e.type, ...(['relay-post-not-accepted', 'forum-post-failed'].includes(e.type) ? [String((e as { outcome?: unknown }).outcome ?? ''), String((e as { reason?: unknown }).reason ?? '')] : []))
  })
  const { onRelayThing, resumeRelays } = core
  nostr.setHandler((ev, url) => void onRelayThing(ev, url).catch((e) => console.warn('relay letter', String(e))))
  resumeRelays()
  watchRelays()
  return { address: toHex(keyring.identity.address) }
}

/** NostrService has no event for this, and one small look is cheap. */
function watchRelays(): void {
  let last = ''
  setInterval(() => {
    const relays = nostr.status()
    const now = relays.map((r) => `${r.url} ${r.state} ${r.error ?? ''}`).join('\n')
    if (now === last) return
    last = now
    tell({ event: 'relays', relays })
  }, 1000)
}

const open = (): Core => {
  if (!core) throw new Error('not open yet')
  return core
}

const api: CoreApi = {
  boot,
  newSecret: async () => toHex(secp256k1.utils.randomSecretKey()),
  async readSecret(typed, account) {
    if (!typed.trim().includes(' ')) {
      const r = validatePrivkeyHex(typed)
      return r.ok ? { secretHex: toHex(r.privkey), address: ethAddressHex(r.privkey) } : { error: r.error }
    }
    const index = Number.isInteger(account) ? Math.min(99, Math.max(0, account)) : 0
    try {
      const found = mnemonicToAccounts(typed, index + 1)[index]!
      return { secretHex: toHex(found.privkey), address: found.address }
    } catch {
      return { error: 'Not a valid recovery phrase. Check the words and how many there are.' }
    }
  },
  forumState: async () => open().forumState(),
  forumJoin: (name, invited) => open().joinForum(name, invited),
  forumInvited: async (invitation) => (await open().forumInvited(invitation)) as ForumInvited | { error: string },
  forumSwitch: async (root) => open().forumSwitch(root),
  forumLeave: async (root) => open().forumLeave(root),
  forumAdmission: async (invited) => (await open().forumAdmission(invited)) as ForumAdmission | { error: string } | null,
  forumJoinWithProof: (name, pkg, invited) => open().joinForumWithProof(name, pkg, invited),
  forumFront: async (sort) => open().forumFront(sort),
  forumItem: async (h) => open().forumItem(h),
  forumSubmit: (input) => open().forumSubmit(input),
  forumDelete: (h) => open().forumDelete(h),
  forumReport: (h, reason, note) => open().forumReport(h, reason, note),
  forumLink: async (h) => open().forumLink(h),
  setForumName: (name) => open().setForumName(name),
  vote: (h, dir) => open().castVote(h, dir),
  blockAuthor: async (h, name) => open().blockAuthor(h, name),
  unblockAuthor: async (scheme, key) => open().unblockAuthor(scheme, key),
  hideLetter: async (h) => open().hideLetter(h),
  showHiddenLetters: async () => open().showHiddenLetters(),
  blockList: async () => open().blockList() as Awaited<ReturnType<CoreApi['blockList']>>,
  wordFilter: async () => open().wordFilter(),
  setWordFilter: async (on) => open().setWordFilter(on),
  async letters() {
    const core = open()
    const forum = core.forumState().joined
    // The forum has its own page: its posts, comments and votes are not listed twice.
    const inForum = new Set(typeof forum === 'string' ? [forum, ...library.feed({ inGroup: forum, limit: 100_000 }).map((r) => r.envelopeHash)] : [])
    return library
      .feed({ rollUp: true, limit: 500 })
      .filter((r) => !inForum.has(r.envelopeHash))
      .map(letterRow)
  },
  async letterAdd(raw) {
    if (!(raw instanceof Uint8Array)) return { status: 'invalid', reason: 'not a file' }
    return open().ingestBytes(raw)
  },
  async letterOpen(envelopeHash) {
    open()
    if (typeof envelopeHash !== 'string' || !HEX64.test(envelopeHash)) return { error: 'No such letter.' }
    const row = library.get(envelopeHash)
    if (!row) return { error: 'That letter is not on this phone.' }
    if (row.sealed && !(await reopen(envelopeHash))) return { error: 'This letter is sealed, and this identity cannot open it.' }
    const stored = library.load(envelopeHash)
    if (!stored) return { error: 'Part of this letter is missing from this phone.' }
    const opened = letterOpen(stored, (h) => library.get(h), library.countRefsTo(envelopeHash), (type) => credentials.covers(type))
    if (!('error' in opened)) library.markRead(envelopeHash)
    return opened
  },
  async letterCredential(envelopeHash) {
    open()
    if (typeof envelopeHash !== 'string' || !HEX64.test(envelopeHash)) return null
    const stored = library.load(envelopeHash)
    if (!stored) return null
    return credentials.check(envelopeHash, { type: stored.manifest.type, args: cborToJs(stored.manifest.args), authorScheme: stored.row.authorScheme, authorKey: stored.row.authorKey })
  },
  async letterReplies(envelopeHash) {
    open()
    if (typeof envelopeHash !== 'string' || !HEX64.test(envelopeHash)) return []
    return library.feed({ replyTo: envelopeHash, limit: 200 }).map(letterRow)
  },
  relays: async (): Promise<RelayStatus[]> => nostr.status(),
  async relayHosts() {
    open()
    const urls = [import.meta.env.VITE_TEST_RELAY || SUGGESTED_RELAY, ...library.relays()]
    const hosts = new Set<string>()
    for (const url of urls) {
      try {
        hosts.add(new URL(url).hostname)
      } catch {
        // Not an address: nothing connects to it either.
      }
    }
    return [...hosts]
  },
  async reconnect() {
    // A socket that slept can look open and be dead. Ask again from the cursor.
    const { resumeRelays } = open()
    for (const url of library.relays()) nostr.disconnect(url)
    resumeRelays()
  }
}

self.addEventListener('message', (e: MessageEvent<Call>) => {
  const { id, method, args } = e.data
  const fn = Object.hasOwn(api, method) ? (api[method] as (...a: unknown[]) => Promise<unknown>) : null
  if (!fn) return tell({ id, error: 'no such call' })
  Promise.resolve()
    .then(() => fn(...args))
    .then(
      (ok) => tell({ id, ok }),
      (err) => tell({ id, error: err instanceof Error ? err.message : String(err) })
    )
})
