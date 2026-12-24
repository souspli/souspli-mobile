import { button, el } from './dom.js'

let open: HTMLDialogElement | null = null

/** A panel over the page, from the bottom, where a thumb is. One at a time. */
export function showSheet(title: string, ...body: Node[]): void {
  closeSheet()
  const d = el('dialog', 'sheet')
  d.dataset.testid = 'sheet'
  d.append(el('h2', '', title), ...body, button('Cancel', closeSheet))
  d.addEventListener('click', (e) => {
    if (e.target === d) closeSheet() // the dimmed page behind it
  })
  d.addEventListener('close', () => {
    d.remove()
    if (open === d) open = null
  })
  document.body.append(d)
  open = d
  d.showModal()
}

/** True if there was one to close. */
export function closeSheet(): boolean {
  if (!open) return false
  const d = open
  open = null
  d.close()
  d.remove()
  return true
}
