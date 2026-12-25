import { describe, expect, it } from 'vitest'
import { jsToCbor } from '@souspli/format/index.js'
import type { StoredThing } from '@souspli/shell/library/index.js'
import { argsJson } from '../src/shared/args-json.js'
import { letterOpen, MAX_OPEN_BYTES } from '../src/worker/letters.js'
import { Trail } from '../src/ui/trail.js'

/** What LetterViewPlugin.kt's script does with the three strings. Keep the two alike. */
function revive(a: ReturnType<typeof argsJson>): unknown {
  const box: { v: unknown } = { v: JSON.parse(a.json) }
  const put = (path: (string | number)[], value: unknown): void => {
    let at = box as unknown as Record<string | number, unknown>
    let key: string | number = 'v'
    for (const next of path) {
      at = at[key] as Record<string | number, unknown>
      key = next
    }
    at[key] = value
  }
  for (const [path, b64] of JSON.parse(a.bytes)) put(path, Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)))
  for (const [path, digits] of JSON.parse(a.big)) put(path, BigInt(digits))
  return box.v
}

describe('args on their way to the container', () => {
  it('come back as they went, bytes and large numbers included', () => {
    const args = {
      type: 'memo',
      args: { title: 'Hi', key: new Uint8Array([0, 255, 7]), n: 2n ** 70n, list: [1, new Uint8Array([9]), { deep: -5n }], none: null, yes: true },
      attachments: [{ name: 'a.png', mime: 'image/png', size: 3 }],
      mode: 'view'
    }
    expect(revive(argsJson(args))).toEqual(args)
  })

  it('carry bytes that are the whole value', () => {
    expect(revive(argsJson(new Uint8Array([1, 2])))).toEqual(new Uint8Array([1, 2]))
  })

  it('do not take an author’s words for bytes or numbers', () => {
    // Nothing written in args can name a path: the lists are built here.
    const tricky = { bytes: '[[["x"],"AA=="]]', big: '[[[],"1"]]', json: '{}', __proto__x: 1 }
    const out = argsJson(tricky)
    expect(out.bytes).toBe('[]')
    expect(out.big).toBe('[]')
    expect(revive(out)).toEqual(tricky)
  })

  it('keep a key named __proto__ as a key', () => {
    const odd = JSON.parse('{"__proto__": {"polluted": true}, "a": 1}')
    const back = revive(argsJson(odd)) as Record<string, unknown>
    expect(Object.keys(back).sort()).toEqual(['__proto__', 'a'])
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })
})

describe('taking a letter apart for the container', () => {
  const hash = (n: number): Uint8Array => new Uint8Array(32).fill(n)
  const hex = (n: number): string => n.toString(16).padStart(2, '0').repeat(32)
  function stored(files: Record<string, Uint8Array | null>): StoredThing {
    const att = new Map(Object.keys(files).map((name, i) => [name, { h: hash(i + 1), m: 'image/png', n: files[name]?.length ?? 0 }]))
    const byHash = new Map(Object.values(files).map((bytes, i) => [hex(i + 1), bytes]))
    return {
      row: { envelopeHash: 'e'.repeat(64), authorScheme: 'eth-eip191', authorKey: 'a'.repeat(40), type: 'memo', progHash: '', manifestHash: '', receivedAt: 5, created: 4, path: null, seq: null, sealed: false, read: false, isFork: false, title: 'Hello' },
      program: new TextEncoder().encode('<p>hi</p>'),
      manifest: { type: 'memo', args: jsToCbor({ title: 'Hello' }), att } as unknown as StoredThing['manifest'],
      store: { has: (h) => byHash.has(h), read: () => null, readAll: (h) => byHash.get(h) ?? null }
    }
  }

  it('gives the program, the args and each file by name', () => {
    const out = letterOpen(stored({ 'a.png': new Uint8Array([1, 2, 3]) }), () => null)
    if ('error' in out) throw new Error(out.error)
    expect(new TextDecoder().decode(out.html)).toBe('<p>hi</p>')
    expect(out.args).toEqual({ type: 'memo', args: { title: 'Hello' }, attachments: [{ name: 'a.png', mime: 'image/png', size: 3 }], mode: 'view' })
    expect(out.attachments).toEqual([{ name: 'a.png', mime: 'image/png', bytes: new Uint8Array([1, 2, 3]) }])
    expect(out.header).toMatchObject({ title: 'Hello', sealed: false, authorKey: 'a'.repeat(40) })
  })

  it('says what the letter claims to reply to, and whether that letter is here', () => {
    const reply = (): StoredThing => {
      const s = stored({})
      s.manifest = { ...s.manifest, args: jsToCbor({ body: 'Agreed', replyTo: 'b'.repeat(64) }) }
      return s
    }
    const plain = letterOpen(stored({}), () => null)
    const away = letterOpen(reply(), () => null)
    const here = letterOpen(reply(), (h) => (h === 'b'.repeat(64) ? { ...stored({}).row, envelopeHash: h, title: 'The first one', type: 'post' } : null))
    if ('error' in plain || 'error' in away || 'error' in here) throw new Error('not opened')
    expect(plain.replyTo).toBeNull()
    expect(away.replyTo).toEqual({ envelopeHash: 'b'.repeat(64), held: false, title: null, type: null })
    expect(here.replyTo).toEqual({ envelopeHash: 'b'.repeat(64), held: true, title: 'The first one', type: 'post' })
  })

  it('does not take just any words for a letter', () => {
    const s = stored({})
    s.manifest = { ...s.manifest, args: jsToCbor({ replyTo: 'the one about cats' }) }
    const out = letterOpen(s, () => {
      throw new Error('looked up something that is not a hash')
    })
    expect('error' in out ? null : out.replyTo).toBeNull()
  })

  it('refuses when a file is not here, and when it is all too much', () => {
    expect(letterOpen(stored({ 'gone.png': null }), () => null)).toEqual({ error: expect.stringContaining('gone.png') })
    expect(letterOpen(stored({ 'big.bin': new Uint8Array(MAX_OPEN_BYTES) }), () => null)).toEqual({ error: expect.stringContaining('too large') })
  })
})

describe('Back from a letter', () => {
  it('retraces a letter, its replies and one of them', () => {
    const t = new Trail()
    const [a, b] = ['a'.repeat(64), 'b'.repeat(64)]
    t.go({ tab: 'letters' })
    t.go({ tab: 'letters', open: a })
    t.go({ tab: 'letters', replies: a })
    t.go({ tab: 'letters', open: b })
    expect(t.back()).toEqual({ tab: 'letters', replies: a })
    expect(t.back()).toEqual({ tab: 'letters', open: a })
    expect(t.back()).toEqual({ tab: 'letters' })
  })

  it('goes to the list, then the front page, then out', () => {
    const t = new Trail()
    t.go({ tab: 'letters' })
    t.go({ tab: 'letters', open: 'e'.repeat(64) })
    expect(t.back()).toEqual({ tab: 'letters' })
    expect(t.back()).toEqual({ tab: 'forum', route: { page: 'top' } })
    expect(t.back()).toBeNull()
  })
})
