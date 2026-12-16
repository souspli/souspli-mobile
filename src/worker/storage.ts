// SQLite in this worker, its file in the origin private file system. Synchronous
// once open, which is what lets the desktop app's Library class run unchanged.

import sqlite3InitModule from '@sqlite.org/sqlite-wasm'
import type { Check } from './checks.js'

const FILE = '/spike.sqlite'

/** Counts the times this database was opened, in the database. The number going
 *  up across force-quits, restarts and app updates is the thing to look at. */
export async function checkStorage(): Promise<Check> {
  const name = 'Storage'
  try {
    const sqlite3 = await sqlite3InitModule()
    const pool = await sqlite3.installOpfsSAHPoolVfs({ name: 'souspli-spike' })
    const db = new pool.OpfsSAHPoolDb(FILE)
    try {
      db.exec('CREATE TABLE IF NOT EXISTS opens (n INTEGER PRIMARY KEY, at INTEGER NOT NULL)')
      db.exec({ sql: 'INSERT INTO opens (at) VALUES (?)', bind: [Date.now()] })
      const n = Number(db.selectValue('SELECT count(*) FROM opens'))
      const first = Number(db.selectValue('SELECT min(at) FROM opens'))
      const intact = db.selectValue('PRAGMA integrity_check') === 'ok'
      const persisted = (await navigator.storage.persisted?.()) ?? false
      return {
        name,
        ok: intact,
        detail: `opened ${n} time${n === 1 ? '' : 's'} since ${new Date(first).toISOString()}; ${intact ? 'intact' : 'DAMAGED'}; ${persisted ? 'persistent' : 'the system may evict it'}; SQLite ${sqlite3.version.libVersion}`
      }
    } finally {
      db.close()
    }
  } catch (e) {
    return { name, ok: false, detail: String((e as Error)?.message ?? e) }
  }
}
