import './app.css'
import type { Check } from '../worker/checks.js'

const app = document.getElementById('app')!
const el = (tag: string, text: string): HTMLElement => {
  const e = document.createElement(tag)
  e.textContent = text
  return e
}

const list = document.createElement('dl')
app.append(el('h1', 'Souspli'), el('p', 'Development build. It checks this phone; there is no forum in it yet.'), list)

function show(c: Check): void {
  const dd = el('dd', c.detail)
  dd.dataset.state = c.ok ? 'ok' : 'failed'
  list.append(el('dt', c.name), dd)
}

const worker = new Worker(new URL('../worker/core.worker.ts', import.meta.url), { type: 'module' })
worker.addEventListener('message', (e: MessageEvent<Check>) => show(e.data))
worker.addEventListener('error', (e) => show({ name: 'Worker', ok: false, detail: e.message || 'failed to start' }))
show({ name: 'Engine', ok: true, detail: navigator.userAgent })
