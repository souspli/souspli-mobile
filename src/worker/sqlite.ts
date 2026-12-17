// The library's storage (vendor/souspli/src/shell/library/storage.ts), on
// SQLite compiled to WebAssembly. Synchronous, like the desktop's.

import type { Database, PreparedStatement, Sqlite3Static } from '@sqlite.org/sqlite-wasm'
import { hash, toHex } from '@souspli/format/index.js'
import type { BlobStore, MemoryStore, SqlDb, SqlStatement } from '@souspli/shell/library/storage.js'

/** Statements kept ready. The library writes about 200 different ones, and
 *  prepares each where it uses it, as better-sqlite3 encourages. */
const MAX_PREPARED = 256

type Bindable = string | number | bigint | Uint8Array | null

/** better-sqlite3 refuses what SQLite has no type for; so does this. */
function bindable(v: unknown): Bindable {
  if (v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'bigint' || v instanceof Uint8Array) return v
  throw new TypeError(`cannot store a ${typeof v} in SQLite`)
}

export function sqlDb(sqlite3: Sqlite3Static, db: Database): SqlDb {
  const prepared = new Map<string, PreparedStatement>()

  function use<T>(sql: string, params: unknown[], work: (s: PreparedStatement) => T): T {
    let s = prepared.get(sql)
    if (s) prepared.delete(sql) // put back last: the first is the least recently used
    else s = db.prepare(sql)
    prepared.set(sql, s)
    if (prepared.size > MAX_PREPARED) {
      const [oldest, stale] = prepared.entries().next().value!
      prepared.delete(oldest)
      stale.finalize()
    }
    try {
      if (params.length > 0) s.bind(params.map(bindable))
      return work(s)
    } finally {
      s.reset()
      s.clearBindings()
    }
  }

  const statement = (sql: string): SqlStatement => ({
    run: (...params) =>
      use(sql, params, (s) => {
        while (s.step()) {
          /* a RETURNING clause would give rows; run ignores them */
        }
        return { changes: db.changes(), lastInsertRowid: sqlite3.capi.sqlite3_last_insert_rowid(db.pointer!) }
      }),
    get: (...params) => use(sql, params, (s) => (s.step() ? s.get({}) : undefined)),
    all: (...params) =>
      use(sql, params, (s) => {
        const rows: unknown[] = []
        while (s.step()) rows.push(s.get({}))
        return rows
      })
  })

  let depth = 0
  return {
    prepare: statement,
    exec: (sql) => void db.exec(sql),
    pragma: (source) => db.selectObjects(`PRAGMA ${source}`),
    transaction: (fn) => () => {
      const point = `t${depth}`
      db.exec(depth === 0 ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${point}`)
      depth++
      try {
        fn()
        db.exec(depth === 1 ? 'COMMIT' : `RELEASE ${point}`)
      } catch (e) {
        db.exec(depth === 1 ? 'ROLLBACK' : `ROLLBACK TO ${point}; RELEASE ${point}`)
        throw e
      } finally {
        depth--
      }
    },
    close() {
      for (const s of prepared.values()) s.finalize()
      prepared.clear()
      db.close()
    }
  }
}

const HEX64 = /^[0-9a-f]{64}$/

const streamOf = (bytes: Uint8Array): ReadableStream<Uint8Array> =>
  new ReadableStream({
    start(c) {
      c.enqueue(bytes)
      c.close()
    }
  })

/** Blobs by their hash, in a table. A phone has no folder to put them in that a
 *  worker can write without waiting, and a row is written whole or not at all. */
export function blobTable(db: SqlDb, table: 'blobs' | 'seeds'): BlobStore {
  db.exec(`CREATE TABLE IF NOT EXISTS ${table} (hash TEXT PRIMARY KEY, bytes BLOB NOT NULL) WITHOUT ROWID`)
  const readAll = (h: string): Uint8Array | null => {
    if (!HEX64.test(h)) return null
    const row = db.prepare(`SELECT bytes FROM ${table} WHERE hash = ?`).get(h) as { bytes: Uint8Array | null } | undefined
    // An empty blob comes back as null.
    return row ? (row.bytes ?? new Uint8Array(0)) : null
  }
  return {
    has: (h) => HEX64.test(h) && db.prepare(`SELECT 1 FROM ${table} WHERE hash = ?`).get(h) !== undefined,
    readAll,
    read(h, start, end) {
      const bytes = readAll(h)
      return bytes && streamOf(bytes.slice(start, end + 1))
    },
    put(bytes) {
      const h = toHex(hash(bytes))
      db.prepare(`INSERT OR IGNORE INTO ${table} (hash, bytes) VALUES (?, ?)`).run(h, bytes)
      return h
    },
    delete: (h) => HEX64.test(h) && db.prepare(`DELETE FROM ${table} WHERE hash = ?`).run(h).changes > 0,
    list: () => (db.prepare(`SELECT hash FROM ${table}`).all() as { hash: string }[]).map((r) => r.hash)
  }
}

/** What a sealed letter held, once opened. Never written down. */
export function memoryStore(): MemoryStore {
  const held = new Map<string, Uint8Array>()
  return {
    has: (h) => held.has(h),
    readAll: (h) => held.get(h) ?? null,
    read(h, start, end) {
      const bytes = held.get(h)
      return bytes ? streamOf(bytes.slice(start, end + 1)) : null
    },
    put(bytes) {
      const h = toHex(hash(bytes))
      held.set(h, bytes)
      return h
    },
    delete: (h) => held.delete(h)
  }
}
