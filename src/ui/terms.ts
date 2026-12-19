import { button, el } from './dom.js'

// Both app stores require that a person agrees to terms saying what may not be
// posted, before they can post. This is the short form of
// https://souspli.org/use/terms/, shown before anything else, so that it also
// reaches somebody whose identity had joined the forum on another device.

/** Raise it when the terms change in a way people must agree to again. */
const VERSION = '1'
const KEY = 'terms-agreed'

const RULES = [
  'threats, harassment or calls for violence',
  'slurs, or claims that a group of people is less than human',
  'vulgarity',
  'anything sexual that involves a minor',
  'pornography',
  'somebody else’s private information',
  'spam, scams or anything illegal'
]

function agreed(): boolean {
  try {
    return localStorage.getItem(KEY) === VERSION
  } catch {
    return false
  }
}

/** Leaves the app: the system browser opens it. */
function outside(text: string, url: string, testid: string): HTMLAnchorElement {
  const a = el('a', '', text)
  a.href = url
  a.dataset.testid = testid
  a.addEventListener('click', (e) => {
    e.preventDefault()
    window.open(url, '_blank', 'noopener')
  })
  return a
}

/** Settles once the person has agreed, at once if they already have. */
export function termsAgreed(app: HTMLElement): Promise<void> {
  if (agreed()) return Promise.resolve()
  return new Promise((resolve) => {
    const page = el('section', 'stopped terms')
    page.dataset.testid = 'terms'
    const list = el('ul')
    for (const r of RULES) list.append(el('li', '', r))
    const links = el('p')
    links.append(
      outside('Terms of use', 'https://souspli.org/use/terms/', 'terms-full'),
      ' · ',
      outside('Privacy policy', 'https://souspli.org/use/privacy-policy/', 'terms-privacy')
    )
    const go = button(
      'I agree',
      () => {
        try {
          localStorage.setItem(KEY, VERSION)
        } catch {
          // Asked again next time, which is the safe way to fail.
        }
        resolve()
      },
      'hn-button'
    )
    go.dataset.testid = 'terms-agree'
    page.append(
      el('h1', '', 'Before you start'),
      el('p', '', 'Souspli has a public forum. What you post there is signed by you, and anyone can read it.'),
      el('p', '', 'We expect good manners at all times, and clear, articulate posts made in good faith that keep to the subject.'),
      el('p', '', 'You agree not to post:'),
      list,
      el('p', '', 'Posts that break these rules are hidden or removed, and their authors can be shut out. You can report a post or block its author from the ⋯ beside it.'),
      el('p', '', 'You must be 18 or older.'),
      links,
      go,
      el('p', 'dim', 'By pressing I agree, you accept the terms of use.')
    )
    app.replaceChildren(page)
  })
}
