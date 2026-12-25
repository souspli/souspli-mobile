import { cborToJs, toHex } from '@souspli/format/index.js'
import { refTarget, type StoredThing, type ThingRow } from '@souspli/shell/library/index.js'
import type { LetterOpen, LetterRow } from '../shared/api.js'

/** More than this in one letter is not opened on a phone: every byte crosses
 *  to the native side in one piece. */
export const MAX_OPEN_BYTES = 16 * 1024 * 1024

/** Letters that carry an identity document itself. Checking one is the desktop app's so far. */
const DOCUMENT_TYPES: ReadonlySet<string> = new Set(['passport', 'driving-licence'])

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

/** What the container needs to show an admitted letter: never the envelope.
 *  `find` looks a letter up in the library, to say whether the one this
 *  replies to is here; `replies` is how many here say they reply to this. */
export function letterOpen(
  stored: StoredThing,
  find: (envelopeHash: string) => ThingRow | null,
  replies = 0,
  checkable: (type: string) => boolean = () => false
): LetterOpen | { error: string } {
  const attachments: LetterOpen['attachments'] = []
  let total = stored.program.length
  for (const [name, att] of stored.manifest.att) {
    const bytes = stored.store.readAll(toHex(att.h))
    if (!bytes) return { error: `A file this letter came with is not on this phone: ${name}` }
    total += bytes.length
    if (total > MAX_OPEN_BYTES) return { error: 'This letter is too large to open on a phone yet.' }
    attachments.push({ name, mime: att.m, bytes })
  }
  const claimed = refTarget(stored.manifest.args)
  const parent = claimed ? find(claimed) : null
  return {
    replyTo: claimed ? { envelopeHash: claimed, held: parent !== null, title: parent?.title ?? null, type: parent?.type ?? null } : null,
    replies,
    credential: checkable(stored.manifest.type) ? 'checkable' : DOCUMENT_TYPES.has(stored.manifest.type) ? 'not-here' : null,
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
