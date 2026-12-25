/// <reference types="vite/client" />
interface ImportMetaEnv {
  /** Test builds only: a relay on 127.0.0.1 in place of the real one. */
  readonly VITE_TEST_RELAY?: string
  /** Test builds only: a forum in place of the real one, as base64 (set from VITE_TEST_FORUM_FILE). Needs VITE_TEST_RELAY. */
  readonly VITE_TEST_FORUM?: string
  /** Test builds only: certificate registry roots of made-up states, for passport proofs. */
  readonly VITE_TEST_PASSPORT_ROOT?: string
}
