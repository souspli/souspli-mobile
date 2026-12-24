import { readIdentityCode } from '@souspli/shell/keyring/transfer.js'
import decodeQR from 'qr/decode.js'
import { el } from './dom.js'

const EVERY_MS = 150
const SIDE = 640

/** A camera looking for an identity. Nothing it sees is kept or sent: each
 *  picture is read here and overwritten by the next. */
export function scanIdentity(found: (secretHex: string) => void): { root: HTMLElement; stop(): void } {
  const root = el('div', 'scan')
  const video = el('video')
  video.muted = true
  video.playsInline = true
  video.dataset.testid = 'scan-video'
  const said = el('p', 'dim', 'On your computer, open Souspli, then Account & Keys → Reveal private key. Point the phone at the code.')
  root.append(video, said)

  let stream: MediaStream | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false
  const stop = (): void => {
    stopped = true
    clearTimeout(timer)
    for (const t of stream?.getTracks() ?? []) t.stop()
    video.srcObject = null
  }

  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIDE
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const look = (): void => {
    if (stopped) return
    const side = Math.min(video.videoWidth, video.videoHeight)
    if (side > 0) {
      // The middle square, which is what the person sees.
      ctx.drawImage(video, (video.videoWidth - side) / 2, (video.videoHeight - side) / 2, side, side, 0, 0, SIDE, SIDE)
      let text: string | null = null
      try {
        text = decodeQR(ctx.getImageData(0, 0, SIDE, SIDE))
      } catch {
        // No code in this picture.
      }
      const secretHex = text === null ? null : readIdentityCode(text)
      if (secretHex) {
        stop()
        return found(secretHex)
      }
      if (text !== null) said.textContent = 'That code is not a Souspli identity.'
    }
    timer = setTimeout(look, EVERY_MS)
  }

  void (async () => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 1280 } } })
      stream = s
      if (stopped) return stop() // closed while the phone was asking
      video.srcObject = s
      await video.play()
      look()
    } catch (e) {
      if (stopped) return
      video.remove()
      said.textContent =
        (e as Error).name === 'NotAllowedError'
          ? 'Souspli may not use the camera. Allow it in the phone’s settings, or paste the key instead.'
          : `The camera would not start (${(e as Error).name}). Paste the key instead.`
    }
  })()
  return { root, stop }
}
