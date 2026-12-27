import encodeQR from 'qr'

/** Text as a QR code. Black on white whatever the theme: a code the other way
 *  round is one that many readers cannot see. */
export function textQr(text: string, label: string): HTMLCanvasElement {
  const rows = encodeQR(text, 'raw', { ecc: 'medium', border: 4 })
  const SCALE = 6
  const c = document.createElement('canvas')
  c.width = c.height = rows.length * SCALE
  c.style.imageRendering = 'pixelated'
  c.setAttribute('role', 'img')
  c.setAttribute('aria-label', label)
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.fillStyle = '#000'
  rows.forEach((row, y) => row.forEach((on, x) => on && ctx.fillRect(x * SCALE, y * SCALE, SCALE, SCALE)))
  return c
}
