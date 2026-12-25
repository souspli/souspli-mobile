// A letter's args, in a form that can cross to the phone's native side.
//
// Args may hold bytes and whole numbers too large for JSON. Those are left out
// of the JSON and listed beside it, each with the path to where it belongs, so
// that nothing an author can write in args is mistaken for one of them.
// LetterViewPlugin puts them back.

type Path = (string | number)[]

export interface ArgsJson {
  json: string
  /** Each: where it goes, and the bytes in base64. */
  bytes: string
  /** Each: where it goes, and the number in digits. */
  big: string
}

export function base64(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

export function argsJson(value: unknown): ArgsJson {
  const bytes: [Path, string][] = []
  const big: [Path, string][] = []
  const walk = (v: unknown, path: Path): unknown => {
    if (v instanceof Uint8Array) {
      bytes.push([path, base64(v)])
      return null
    }
    if (typeof v === 'bigint') {
      big.push([path, v.toString()])
      return null
    }
    if (Array.isArray(v)) return v.map((item, i) => walk(item, [...path, i]))
    if (v !== null && typeof v === 'object') {
      // Without a prototype: an author may name a key __proto__.
      const out: Record<string, unknown> = Object.create(null)
      for (const [k, item] of Object.entries(v)) out[k] = walk(item, [...path, k])
      return out
    }
    return v === undefined ? null : v
  }
  const json = JSON.stringify(walk(value, []))
  return { json, bytes: JSON.stringify(bytes), big: JSON.stringify(big) }
}
