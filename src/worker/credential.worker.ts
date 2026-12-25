import pins from '@souspli/shell/credential/pins.json'
import { fromHex, toHex } from '@souspli/shell/credential/bytes.js'
import { verifyProofPackage, type ProofBackend, type ProofResult } from '@souspli/shell/credential/proof.js'

// ── Checks one passport proof, then is thrown away ──────────────────────────
//
// A proof package is bytes from a stranger, read by a proof system's own
// parser. Like the admission worker this holds no keys and no library, is
// started for one letter and ended after it, and a crash or a hang here costs
// one verdict. The counterpart of vendor/souspli/src/shell/credential/worker.ts.

export interface CheckRequest {
  /** The letter's args as plain values. */
  args: unknown
  /** The author's address as proofs name it, or null when the key has none. */
  address: string | null
  nowMs: number
  /** TEST builds only: certificate registry roots besides the shipped ones. */
  extraRoots: { name: string; root: string }[]
}

// A verifier needs two points of the reference string, written out here so
// that nothing is fetched. See bb.ts in the shared code for where they are from.
const SRS_G1 = '0000000000000000000000000000000000000000000000000000000000000001' + '0000000000000000000000000000000000000000000000000000000000000002'
const SRS_G2 =
  '0118c4d5b837bcc2bc89b5b398b5974e9f5944073b32078b7e231fec938883b0' +
  '260e01b251f6f1c7e7ff4e580791dee8ea51d87a358e038b4efe30fac09383c1' +
  '22febda3c0c0632a56475b4214e5615e11e6dd3f96e6cea2854a87d4dacc5e55' +
  '04fc6369f7110fe3d25156c1bb9a72859cf2a04641f99ba4ee413c80da6a5fe4'
const TARGET = { verifierTarget: 'noir-recursive' } as const

async function openBackend(): Promise<ProofBackend> {
  const { Barretenberg, BackendType, UltraHonkVerifierBackend } = await import('@aztec-foundation/bb.js')
  const api = await Barretenberg.new({ backend: BackendType.Wasm, threads: 1, skipSrsInit: true })
  await api.srsInitSrs({ pointsBuf: fromHex(SRS_G1), numPoints: 1, g2Point: fromHex(SRS_G2) })
  const verifier = new UltraHonkVerifierBackend(api)
  return {
    async verify(verificationKey, proof, publicInputs) {
      try {
        return await verifier.verifyProof({ proof, publicInputs, verificationKey }, TARGET)
      } catch {
        // What the proof system cannot even parse does not verify.
        return false
      }
    },
    async poseidon2(inputs) {
      const { hash } = await api.poseidon2Hash({ inputs: inputs.map((v) => fromHex(v.toString(16).padStart(64, '0'))) })
      return BigInt('0x' + toHex(hash))
    }
  }
}

self.addEventListener('message', (e: MessageEvent<CheckRequest>) => {
  const { args, address, nowMs, extraRoots } = e.data
  const answer = (result: ProofResult): void => self.postMessage(result)
  openBackend().then(
    (backend) =>
      verifyProofPackage(args, { ...pins, roots: [...pins.roots, ...extraRoots] }, address, nowMs, backend).then(answer, (err: Error) =>
        answer({ status: 'unverifiable', reason: `the check did not complete: ${err.message}` })
      ),
    (err: Error) => answer({ status: 'unverifiable', reason: `the proof system could not be started: ${err.message}` })
  )
})
