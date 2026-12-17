// Runs the escape battery on a phone.
//
//   pnpm battery                 then type the address it prints into the app
//   pnpm battery --host 10.0.2.2 for the Android emulator
//   pnpm battery --only a,b      just these attacks; recorded separately
//
// The phone asks for each letter, opens it in the container, and reports back
// over its own native connection. The canary is asked what IT heard.
// Use a network you trust: while this runs, anyone on it can reach these ports.
import { createServer } from 'node:http'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { fileURLToPath } from 'node:url'
import { ATTACKS, judge, plan, retarget } from '../test/battery/attacks.mjs'
import { startCanary } from '../test/battery/canary.mjs'

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`)
  return i > 0 ? process.argv[i + 1] : undefined
}
const lan = () =>
  Object.values(networkInterfaces()).flat().find((n) => n && n.family === 'IPv4' && !n.internal)?.address ?? '127.0.0.1'

const host = arg('host') ?? lan()
const port = Number(arg('port') ?? 4201)
const SETTLE_MS = 600
const only = arg('only')?.split(',')
const attacks = only ? ATTACKS.filter((a) => only.includes(a.thing)) : ATTACKS
if (only && attacks.length !== only.length) throw new Error(`no such attack among: ${only.join(', ')}`)
const root = new URL('..', import.meta.url)

function letter(name) {
  for (const dir of ['test/things/', 'vendor/souspli/test/things/']) {
    const url = new URL(`${dir}${name}.html`, root)
    if (existsSync(url)) return readFileSync(url, 'utf8')
  }
  throw new Error(`no letter called ${name}`)
}

const canary = await startCanary(host)
const results = new Map()
let runs = []
let device = null

const body = async (req) => {
  let s = ''
  for await (const c of req) {
    s += c
    if (s.length > 4_000_000) throw new Error('too large')
  }
  return s ? JSON.parse(s) : {}
}

const server = createServer(async (req, res) => {
  const reply = (code, v) => {
    res.writeHead(code, { 'content-type': 'application/json' })
    res.end(JSON.stringify(v))
  }
  try {
    const url = new URL(req.url, 'http://runner')
    if (req.method === 'POST' && url.pathname === '/hello') {
      // { platform, engine, scheme, layers: [...], missing: [...] }
      device = await body(req)
      runs = plan(device.layers, attacks)
      results.clear()
      console.log(`\n${device.platform}, ${device.engine}`)
      if (device.missing?.length) console.log(`NOT AVAILABLE on this engine: ${device.missing.join(', ')}`)
      return reply(200, { runs: runs.map((r) => r.id) })
    }
    if (req.method === 'GET' && url.pathname === '/run') {
      const run = runs.find((r) => r.id === url.searchParams.get('id'))
      if (!run || !device) return reply(404, {})
      canary.take()
      const urls = run.tls ? { ...canary.urls, http: canary.urls.http.replace('http:', 'https:') } : canary.urls
      return reply(200, {
        ...run,
        html: retarget(letter(run.thing), { scheme: device.scheme, canaryHost: canary.host }),
        args: { type: 'test', args: { greeting: 'hello-cage', canary: urls }, attachments: [], mode: 'view' }
      })
    }
    if (req.method === 'POST' && url.pathname === '/result') {
      // { id, loaded, emits: [{channel, data}], events: [...] }
      const r = await body(req)
      const run = runs.find((x) => x.id === r.id)
      if (!run) return reply(404, {})
      await new Promise((ok) => setTimeout(ok, SETTLE_MS))
      const report = (r.emits ?? []).findLast((e) => e.channel === run.channel)?.data
      results.set(run.id, { loaded: r.loaded === true, report, events: r.events ?? [], hits: canary.take() })
      process.stdout.write('.')
      return reply(200, {})
    }
    if (req.method === 'POST' && url.pathname === '/done') {
      reply(200, {})
      return finish()
    }
    reply(404, {})
  } catch (e) {
    reply(500, { error: String(e) })
  }
})

function finish() {
  const modes = [...new Set(runs.map((r) => r.mode))].filter((m) => m !== 'control')
  const table = attacks.map((a) => {
    const row = { attack: a.thing }
    for (const m of modes) {
      if (m !== 'sealed' && a.witness !== 'canary') continue
      row[m] = judge(a, results.get(`${m}/${a.thing}`), results.get(`control/${a.thing}`))
    }
    return row
  })
  console.log('\n')
  console.table(Object.fromEntries(table.map(({ attack, ...r }) => [attack, r])))
  const bad = table.filter((r) => r.sealed !== 'held')
  mkdirSync(new URL('test-results/', root), { recursive: true })
  const out = new URL(`test-results/battery-${device.platform}${only ? '-partial' : ''}.json`, root)
  writeFileSync(out, JSON.stringify({ device, at: new Date().toISOString(), table, results: Object.fromEntries(results) }, null, 2))
  console.log(bad.length ? `NOT HELD: ${bad.map((b) => `${b.attack} (${b.sealed})`).join(', ')}` : `The container held against ${only ? 'these attacks' : 'every attack'}.`)
  if (device.missing?.length) console.log('...but with layers missing, so this engine is below the minimum.')
  console.log(`Everything recorded: ${fileURLToPath(out)}`)
  canary.close()
  server.close()
  server.closeAllConnections()
  process.exitCode = bad.length || device.missing?.length ? 1 : 0
}

server.listen(port, '0.0.0.0', () => console.log(`In the spike app, enter: ${host}:${port}`))
