import type { CapacitorConfig } from '@capacitor/cli'

// The app id is the store identity on both platforms and cannot be changed once
// something is published under it.
const config: CapacitorConfig = {
  appId: 'org.souspli.app',
  appName: 'Souspli',
  webDir: 'dist',
  // Otherwise a debug build writes every plugin call to the system log, and
  // what passes between the page and IdentityStore is the private key.
  loggingBehavior: 'none',
  // The first that can name iOS 26, our minimum.
  experimental: { ios: { spm: { swiftToolsVersion: '6.2' } } }
}

export default config
