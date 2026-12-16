import type { CapacitorConfig } from '@capacitor/cli'

// The app id is the store identity on both platforms and cannot be changed once
// something is published under it.
const config: CapacitorConfig = {
  appId: 'org.souspli.app',
  appName: 'Souspli',
  webDir: 'dist'
}

export default config
