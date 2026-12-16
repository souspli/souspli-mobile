// The witness: listeners that must never hear from a letter. The desktop
// suite's canary (vendor/souspli/test/canary.ts) listens on loopback; a phone
// has to be able to reach this one, so it listens on the network.
import { createServer } from 'node:http'
import { createSocket } from 'node:dgram'

export async function startCanary(host) {
  let hits = []
  const server = createServer((req, res) => {
    hits.push({ transport: 'http', detail: `${req.method} ${req.url}` })
    res.writeHead(204, { 'access-control-allow-origin': '*', connection: 'close' })
    res.end()
  })
  server.on('connection', (s) => {
    s.on('error', () => {})
    hits.push({ transport: 'tcp', detail: s.remoteAddress ?? '' })
  })
  server.on('upgrade', (req, s) => {
    hits.push({ transport: 'ws', detail: req.url ?? '' })
    s.destroy()
  })
  server.on('clientError', (_e, s) => s.destroy())
  const udp = createSocket('udp4')
  udp.on('message', (m, from) => hits.push({ transport: 'udp', detail: `${from.address} ${m.length} bytes` }))
  await new Promise((r) => server.listen(0, '0.0.0.0', r))
  await new Promise((r) => udp.bind(0, '0.0.0.0', r))
  const tcpPort = server.address().port
  return {
    host: `${host}:${tcpPort}`,
    urls: {
      http: `http://${host}:${tcpPort}`,
      ws: `ws://${host}:${tcpPort}`,
      stun: `stun:${host}:${udp.address().port}`,
      turnTcp: `turn:${host}:${tcpPort}?transport=tcp`
    },
    take() {
      const h = hits
      hits = []
      return h
    },
    close() {
      server.closeAllConnections()
      server.close()
      udp.close()
    }
  }
}
