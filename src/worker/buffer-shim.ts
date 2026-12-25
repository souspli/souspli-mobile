// The passport library the prover uses (@zkpassport/utils) expects Node's
// Buffer to exist. In a web worker it does not, so this supplies it. Imported
// first by prove.worker.ts, and by nothing else.
import { Buffer } from 'buffer/'

;(globalThis as unknown as { Buffer: typeof Buffer }).Buffer = Buffer
