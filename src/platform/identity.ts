import { Capacitor, registerPlugin } from '@capacitor/core'

// Where the private key is kept: encrypted by the phone's own key store, in a
// file that is left out of backups. The native side is IdentityStorePlugin.

interface IdentityStorePlugin {
  /** Null only when there has never been one. Anything else it cannot read is
   *  an error: a key that might be recoverable is never replaced silently. */
  load(): Promise<{ secretHex: string | null }>
  /** Replaces the identity. The one before it is kept beside it, encrypted. */
  save(o: { secretHex: string }): Promise<void>
}

const DEV_KEY = 'souspli-dev-identity'

/** For trying the app in a desktop browser. Not in a real build: there, a
 *  platform without a key store is an error. */
const inBrowser: IdentityStorePlugin = {
  load: async () => ({ secretHex: localStorage.getItem(DEV_KEY) }),
  save: async ({ secretHex }) => localStorage.setItem(DEV_KEY, secretHex)
}

export const identityStore: IdentityStorePlugin =
  (import.meta.env.DEV || import.meta.env.VITE_TEST_RELAY) && !Capacitor.isNativePlatform() ? inBrowser : registerPlugin<IdentityStorePlugin>('IdentityStore')
