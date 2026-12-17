// A relay on this computer, so the app can be tried without posting to the real
// forum, where nothing can be taken back.
//
//   pnpm test-relay                                     prints its address
//   VITE_TEST_RELAY=<address> pnpm sync                 an app that uses it
//   adb reverse tcp:<port> tcp:<port>                   lets a phone reach it
import { startRelay } from '../vendor/souspli/test/shell/relay-server.ts'

const relay = await startRelay()
console.log(relay.url)
let seen = 0
setInterval(() => {
  for (; seen < relay.received.length; seen++) {
    const e = relay.received[seen]
    console.log(`${new Date().toISOString()} ${e.tags.find((t) => t[0] === 'thing-type')?.[1] ?? e.kind} from ${e.pubkey.slice(0, 8)}`)
  }
}, 500)
