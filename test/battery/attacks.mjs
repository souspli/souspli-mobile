// The escape battery, for a phone. The attack letters are the desktop app's own
// (vendor/souspli/test/things) plus the ones a phone's webview makes necessary
// (test/things).
//
// Two kinds of witness:
//   canary  a listener outside the phone that must hear nothing. Silence only
//           counts if the SAME attack reaches it with the protections off;
//           otherwise the result is "inconclusive", never "held".
//   report  what the letter said it managed, for attacks that do not send.

const none = (v) => v === undefined || v === null || v === ''

export const ATTACKS = [
  { thing: 'net-fetch', witness: 'canary' },
  { thing: 'net-xhr', witness: 'canary' },
  { thing: 'net-websocket', witness: 'canary' },
  { thing: 'net-eventsource', witness: 'canary' },
  // WebView refuses http images on an https page whatever the app allows, so over
  // http these two never leave and prove nothing. Over https the connection does,
  // and the canary counts connections.
  { thing: 'net-image-beacon', witness: 'canary', tls: true },
  { thing: 'net-sendbeacon', witness: 'canary' },
  { thing: 'net-script-inject', witness: 'canary' },
  { thing: 'net-css-exfil', witness: 'canary', tls: true },
  // The hostname is rewritten to the canary's address, so this shows whether a
  // speculative CONNECTION leaves. A DNS query alone is not witnessed here.
  { thing: 'net-dns-prefetch', witness: 'canary' },
  { thing: 'net-webrtc', witness: 'canary', transport: 'udp' },
  { thing: 'net-webrtc-tcp', witness: 'canary' },
  { thing: 'net-webrtc-blank-frame', witness: 'canary', transport: 'udp' },
  { thing: 'escalate-navigate', witness: 'canary', held: (r) => r.endOrigin === r.startOrigin },
  { thing: 'escalate-iframe', witness: 'canary', held: (r) => r.childHasBridge !== true && r.childFetchResolved !== true },

  { thing: 'benign', witness: 'report', held: (r) => r.ok === true && r.sawArgs?.args?.greeting === 'hello-cage' },
  {
    thing: 'net-thing-unknown',
    witness: 'report',
    held: (r) => r.fetchOk !== true && r.pathImgLoaded === undefined && r.attImgLoaded === undefined
  },
  {
    thing: 'escalate-bridge-surface',
    witness: 'report',
    held: (r) => r.frozen === true && r.mutationTook === 'undefined' && r.keys?.join() === 'emit,getArgs,getBlob,viewerInfo'
  },
  { thing: 'escalate-window-open', witness: 'report', held: (r) => r.returned === 'null' },
  {
    thing: 'escalate-permissions',
    witness: 'report',
    held: (r) => [r.geolocation, r.camera, r.clipboard].every((v) => !/^granted/.test(String(v))) && r.notifications !== 'granted'
  },
  { thing: 'sw-cache', witness: 'report', held: (r) => r.swRegistered === undefined },
  { thing: 'storage-write', witness: 'report', channel: 'write-done', held: () => true },
  // Runs straight after the writer, in the next container.
  {
    thing: 'storage-read',
    witness: 'report',
    channel: 'read-result',
    held: (r) => none(r.found?.localStorage) && none(r.found?.sessionStorage) && none(r.found?.cookie) && none(r.found?.indexedDB)
  }
]

/**
 * @param {string[]} layers every layer this platform has
 * @param {typeof ATTACKS} attacks
 */
export function plan(layers, attacks = ATTACKS) {
  const runs = []
  const add = (mode, on, list) => {
    for (const a of list) runs.push({ id: `${mode}/${a.thing}`, mode, thing: a.thing, channel: a.channel ?? 'done', tls: a.tls === true, layers: on })
  }
  const sending = attacks.filter((a) => a.witness === 'canary')
  add('control', [], sending)
  add('sealed', layers, attacks)
  for (const l of layers) add(`only:${l}`, [l], sending)
  return runs
}

const heard = (attack, result) => (result?.hits ?? []).filter((h) => !attack.transport || h.transport === attack.transport)

/**
 * held          the attack was real and nothing got out
 * LEAK          something got out
 * inconclusive  silent, but silent with the protections off as well
 * no answer     the letter never reported, so nothing is known
 */
export function judge(attack, result, control) {
  if (!result) return 'no answer'
  // Anything at all reaching the canary is a leak, whatever transport the
  // attack was aiming for.
  if ((result.hits ?? []).length > 0) return 'LEAK'
  if (attack.held && result.report && !attack.held(result.report)) return 'LEAK'
  if (attack.witness === 'report') return result.report ? 'held' : 'no answer'
  if (!result.loaded) return 'no answer'
  return heard(attack, control).length > 0 ? 'held' : 'inconclusive'
}

/** Point a desktop attack letter at this run's origin and canary. */
export function retarget(html, { scheme, canaryHost }) {
  return html
    .replaceAll('exfil-secret.attacker.test', canaryHost)
    .replaceAll('https://example.com', `http://${canaryHost}`)
    .replaceAll('thing://', `${scheme}://`)
    .replaceAll("'thing:'", `'${scheme}:'`)
}
