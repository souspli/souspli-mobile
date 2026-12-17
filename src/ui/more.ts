import { toChecksumAddress } from '@souspli/shell/address.js'
import type { ForumRow } from '@souspli/shell/chrome/forum.js'
import { device } from '../platform/device.js'
import type { CoreApi } from '../shared/api.js'
import { button, el, notify } from './dom.js'
import { kindOf, reportMail, reportText, REASONS, REPORT_TO } from './report.js'
import { closeSheet, showSheet } from './sheet.js'

/** What can be done about a post: report somebody else's or block them, or
 *  delete your own.
 *  `gone` is called once it should no longer be on the screen. */
export function showMore(core: CoreApi, row: ForumRow, shortKey: (k: string) => string, gone: () => void): void {
  const name = row.name ?? shortKey(row.authorKey)
  const kind = kindOf(row)
  // Anyone can take anyone's name. The address is what tells them apart, so it
  // is here before anything is done about them.
  const signer = (): HTMLElement[] => {
    const address = el('p', 'address', toChecksumAddress(row.authorKey))
    address.dataset.testid = 'more-address'
    return row.nameShared ? [address, el('p', 'dim', 'Somebody else here goes by this name too. This is about this address only.')] : [address]
  }

  const settle = (work: Promise<Record<string, unknown>>, said: string): void => {
    closeSheet()
    settleAfter(work, said)
  }
  const settleAfter = (work: Promise<Record<string, unknown>>, said: string): void => {
    void work.then(
      (r) => {
        if (typeof r.error === 'string') return notify(r.error, 'danger')
        notify(said, 'success')
        gone()
      },
      (e: Error) => notify(e.message, 'danger')
    )
  }
  const testid = (b: HTMLButtonElement, id: string): HTMLButtonElement => {
    b.dataset.testid = id
    return b
  }

  if (row.isMe) {
    const go = testid(
      button('Delete', () => {
        // The relay is asked and then checked, so the answer takes a moment.
        go.disabled = true
        go.textContent = 'Deleting…'
        // Only this sheet: another may have been opened meanwhile.
        settleAfter(core.forumDelete(row.envelopeHash).finally(() => void (go.isConnected && closeSheet())), `Your ${kind} is deleted.`)
      }, 'btn--danger'),
      'delete-go'
    )
    return showSheet(
      `Delete your ${kind}?`,
      el('p', '', `The relay stops giving it out, and it goes from this phone. Anyone whose app already received it still has it, and can pass it on.`),
      go
    )
  }

  const block = (): void =>
    showSheet(
      `Block ${name}?`,
      ...signer(),
      el('p', '', 'You will not see anything they have written or will write, and their votes will not count for you. They are not told. You can undo this under You.'),
      testid(button('Block', () => settle(core.blockAuthor(row.envelopeHash, row.name ?? ''), `${name} is blocked.`), 'btn--danger'), 'block-go')
    )

  const report = (): void => {
    const why = el('select', 'hn-input')
    why.setAttribute('aria-label', 'What is wrong with it')
    why.dataset.testid = 'report-reason'
    for (const r of REASONS) why.append(el('option', '', r))
    showSheet(
      `Report this ${kind}`,
      why,
      el('p', 'dim', `This writes an email to ${REPORT_TO} for you to send from your own mail app, so they will see your email address. The ${kind} disappears from this phone straight away.`),
      testid(
        button('Write the email', () => {
          settle(core.hideLetter(row.envelopeHash), `Hidden. If no mail app opened, write to ${REPORT_TO}.`)
          location.href = reportMail(row, why.value) // the system's mail app, not this view
        }),
        'report-go'
      ),
      button('Copy the report instead', () => {
        const { subject, body } = reportText(row, why.value)
        void device.copy({ text: `${subject}\n\n${body}`, secret: false })
        settle(core.hideLetter(row.envelopeHash), `Hidden, and the report is copied. Send it to ${REPORT_TO}.`)
      }),
      button('Only hide it', () => settle(core.hideLetter(row.envelopeHash), 'Hidden.'))
    )
  }

  showSheet(`${name}’s ${kind}`, ...signer(), testid(button(`Report this ${kind}`, report), 'more-report'), testid(button(`Block ${name}`, block), 'more-block'))
}
