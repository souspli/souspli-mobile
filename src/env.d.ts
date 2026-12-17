/// <reference types="vite/client" />
interface ImportMetaEnv {
  /** Test builds only: a relay on 127.0.0.1 in place of the real one. */
  readonly VITE_TEST_RELAY?: string
}
