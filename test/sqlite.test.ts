import sqlite3InitModule from '@sqlite.org/sqlite-wasm'
import { beforeEach, describe, expect, it } from 'vitest'
import { schnorr } from '@noble/curves/secp256k1.js'
import { createCore } from '@souspli/core/index.js'
import { admitBundle, parseBundle } from '@souspli/format/index.js'
import { Identity } from '@souspli/shell/keyring/identity.js'
import { Library } from '@souspli/shell/library/index.js'
import type { SqlDb } from '@souspli/shell/library/storage.js'
import { welcomeForumBundle } from '@souspli/shell/welcome/community.js'
import { blobTable, memoryStore, sqlDb } from '../src/worker/sqlite.js'

// The phone's storage under the desktop's library. In memory here; the same
// SQLite writes to the phone's private file system in the app.

const sqlite3 = await sqlite3InitModule()
const memory = (): SqlDb => sqlDb(sqlite3, new sqlite3.oo1.DB(':memory:'))

describe('the storage a phone brings', () => {
  let db: SqlDb
  beforeEach(() => {
    db = memory()
    db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY, v)')
  })
  const all = (): unknown[] => db.prepare('SELECT v FROM t ORDER BY id').all()

  it('answers as better-sqlite3 does', () => {
    const add = db.prepare('INSERT INTO t (v) VALUES (?)')
    expect(add.run('a')).toMatchObject({ changes: 1 })
    expect(Number(add.run(new Uint8Array([1, 2])).lastInsertRowid)).toBe(2)
    expect(db.prepare('SELECT v FROM t WHERE id = ?').get(9)).toBeUndefined()
    expect(all()).toEqual([{ v: 'a' }, { v: new Uint8Array([1, 2]) }])
    expect(() => add.run(undefined)).toThrow(TypeError)
    expect(() => add.run(true)).toThrow(TypeError)
  })

  it('forgets what a statement was last given', () => {
    db.prepare('INSERT INTO t (v) VALUES (?)').run('a')
    expect(db.prepare('SELECT v FROM t WHERE v = ?').get('a')).toEqual({ v: 'a' })
    expect(db.prepare('SELECT v FROM t WHERE v = ?').get('b')).toBeUndefined()
  })

  it('keeps all of a transaction or none, inner ones included', () => {
    const add = (v: string) => () => void db.prepare('INSERT INTO t (v) VALUES (?)').run(v)
    const fail = (): void => {
      throw new Error('no')
    }
    db.transaction(() => {
      add('kept')()
      expect(() => db.transaction(() => (add('inner')(), fail()))()).toThrow('no')
    })()
    expect(() => db.transaction(() => (db.transaction(add('gone'))(), fail()))()).toThrow('no')
    expect(all()).toEqual([{ v: 'kept' }])
  })

  it('survives more statements than it keeps ready', () => {
    for (let i = 0; i < 600; i++) db.prepare(`SELECT ${i} AS n`).get()
    expect(db.prepare('SELECT 0 AS n').get()).toEqual({ n: 0 })
  })

  it('keeps blobs by hash, the empty one too', async () => {
    const blobs = blobTable(db, 'blobs')
    const h = blobs.put(new Uint8Array([1, 2, 3, 4]))
    expect(blobs.put(new Uint8Array([1, 2, 3, 4]))).toBe(h)
    expect(blobs.readAll(h)).toEqual(new Uint8Array([1, 2, 3, 4]))
    expect(new Uint8Array(await new Response(blobs.read(h, 1, 2)).arrayBuffer())).toEqual(new Uint8Array([2, 3]))
    expect(blobs.readAll(blobs.put(new Uint8Array(0)))).toEqual(new Uint8Array(0))
    expect(blobs.list()).toHaveLength(2)
    expect(blobs.delete(h)).toBe(true)
    expect(blobs.has(h)).toBe(false)
    expect(blobs.has("' OR 1=1")).toBe(false)
  })
})

it('runs the forum: join, post, comment, vote', async () => {
  const keyring = new Identity(new Uint8Array(32).fill(5))
  expect(keyring.identity.nostrPubkey).toEqual(schnorr.getPublicKey(keyring.nostrSecret))
  const blobs = memory()
  const library = new Library({ db: memory(), blobs: blobTable(blobs, 'blobs'), sealed: memoryStore() })
  const core = createCore({
    library,
    seedStore: blobTable(blobs, 'seeds'),
    keyring,
    admission: { admit: async (raw, unsealer) => admitBundle(parseBundle(raw), unsealer ? { unsealer } : {}) },
    nostr: {
      status: () => [{ url: 'wss://relay.invalid', state: 'open', error: null, received: 0, refused: 0 }],
      connect: () => undefined,
      subscribe: () => undefined,
      publishAndWait: async () => [{ url: 'wss://relay.invalid', outcome: 'accepted', message: '' }],
      listBy: async () => []
    },
    credentials: { covers: () => false, known: () => null, check: async () => null },
    community: { relay: () => 'wss://relay.invalid', forum: () => welcomeForumBundle(), mayPrompt: () => true },
    magnetFor: () => null,
    followable: () => false,
    owedOfferArrived: () => undefined,
    changed: () => undefined,
    record: () => undefined
  })
  expect(await core.joinForum('Ada')).toMatchObject({ name: 'Ada' })
  const post = await core.forumSubmit({ kind: 'post', title: 'From a phone' })
  expect(post).toMatchObject({ shared: true })
  const h = String(post.envelopeHash)
  await core.forumSubmit({ kind: 'comment', replyTo: h, body: 'and a reply' })
  await core.castVote(h, 1)
  expect(core.forumFront('top').rows).toMatchObject([{ title: 'From a phone', points: 1, comments: 1, name: 'Ada' }])
})
