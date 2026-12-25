import { cborToJs, toHex } from '@souspli/format/index.js'
import type { StoredThing, ThingRow } from '@souspli/shell/library/index.js'
import type { LetterOpen, LetterRow } from '../shared/api.js'

/** More than this in one letter is not opened on a phone: every byte crosses
 *  to the native side in one piece. */
export const MAX_OPEN_BYTES = 16 * 1024 * 1024

export const letterRow = (r: ThingRow): LetterRow => ({
  envelopeHash: r.envelopeHash,
  title: r.title ?? null,
  type: r.type,
  authorScheme: r.authorScheme,
  authorKey: r.authorKey,
  petname: r.petname ?? null,
  sealed: r.sealed,
  received: r.receivedAt,
  read: r.read
})

/** What the container needs to show an admitted letter: never the envelope. */
export function letterOpen(stored: StoredThing): LetterOpen | { error: string } {
  const attachments: LetterOpen['attachments'] = []
  let total = stored.program.length
  for (const [name, att] of stored.manifest.att) {
    const bytes = stored.store.readAll(toHex(att.h))
    if (!bytes) return { error: `A file this letter came with is not on this phone: ${name}` }
    total += bytes.length
    if (total > MAX_OPEN_BYTES) return { error: 'This letter is too large to open on a phone yet.' }
    attachments.push({ name, mime: att.m, bytes })
  }
  return {
    header: letterRow(stored.row),
    html: stored.program,
    args: {
      type: stored.manifest.type,
      args: cborToJs(stored.manifest.args),
      attachments: attachments.map((a) => ({ name: a.name, mime: a.mime, size: a.bytes.length })),
      mode: 'view'
    },
    attachments
  }
}
