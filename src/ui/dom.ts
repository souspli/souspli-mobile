export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text !== undefined) e.textContent = text
  return e
}

export function button(text: string, onClick: () => void, cls = ''): HTMLButtonElement {
  const b = el('button', `btn ${cls}`.trim(), text)
  b.type = 'button'
  b.addEventListener('click', onClick)
  return b
}

const toasts = el('div', 'toasts')
toasts.setAttribute('role', 'status')

export function notify(msg: string, tone: 'success' | 'danger' | 'neutral' = 'neutral'): void {
  if (!toasts.isConnected) document.body.append(toasts)
  const t = el('div', 'toast', msg)
  t.dataset.tone = tone
  toasts.append(t)
  setTimeout(() => t.remove(), 5000)
}
