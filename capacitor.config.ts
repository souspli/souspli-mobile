import type { CapacitorConfig } from '@capacitor/cli'

// The app id is the store identity on both platforms and cannot be changed once
// something is published under it.
const config: CapacitorConfig = {
  appId: 'org.souspli.app',
  appName: 'Souspli',
  webDir: 'dist',
  // The first that can name iOS 26, our minimum.
  experimental: { ios: { spm: { swiftToolsVersion: '6.2' } } }
}

export default config
