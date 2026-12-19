import { toChecksumAddress } from '@souspli/shell/address.js'
import type { ForumRow } from '@souspli/shell/chrome/forum.js'

/** Who reads reports. */
export const REPORT_TO = 'security@souspli.org'

export const REASONS = ['Spam or a scam', 'Harassment or threats', 'Sexual content', 'Illegal content', 'Bad manners, vulgar or off topic', 'Something else'] as const

export const kindOf = (r: ForumRow): 'comment' | 'post' => (r.type === 'comment' ? 'comment' : 'post')

/** What the email says. The letter is named by its hash, which is what finds it
 *  and cannot be mistaken for another; its words are not repeated. */
export function reportText(r: ForumRow, reason: string): { subject: string; body: string } {
  // Their choice of name may not add a line of its own.
  const name = r.name?.replace(/\s+/g, ' ')
  return {
    subject: `Report: a ${kindOf(r)} in the forum`,
    body: [
      `Reason: ${reason}`,
      `Letter: ${r.envelopeHash}`,
      `Signed by: ${toChecksumAddress(r.authorKey)}${name ? ` (calls themselves ${name})` : ''}`,
      '',
      'Anything to add:',
      ''
    ].join('\n')
  }
}

export function reportMail(r: ForumRow, reason: string): string {
  const { subject, body } = reportText(r, reason)
  // Mail apps want %20 and CRLF: URLSearchParams would write + and LF.
  return `mailto:${REPORT_TO}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.replaceAll('\n', '\r\n'))}`
}
