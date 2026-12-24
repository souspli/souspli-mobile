import type { ForumRow } from '@souspli/shell/chrome/forum.js'
import { expect, it } from 'vitest'
import { REPORT_TO, reportMail } from '../src/ui/report.js'

it('names the letter and its signer, and cannot be bent by the name they chose', () => {
  const row = { envelopeHash: 'a'.repeat(64), type: 'comment', authorKey: 'b'.repeat(40), name: 'x&bcc=me@example.org\nSigned by: someone' } as ForumRow
  const url = new URL(reportMail(row, 'Spam or a scam'))
  expect(url.protocol + url.pathname).toBe(`mailto:${REPORT_TO}`)
  expect([...url.searchParams.keys()]).toEqual(['subject', 'body'])
  const body = url.searchParams.get('body')!
  expect(body).toContain(`Letter: ${'a'.repeat(64)}\r\n`)
  expect(body.match(/^Signed by: /gm)).toHaveLength(1)
})
