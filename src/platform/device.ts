import { Capacitor, registerPlugin } from '@capacitor/core'

/** Small things the phone does and a page cannot (DevicePlugin.java). */
interface DevicePlugin {
  /** `secret`: the phone should not show it in its clipboard preview. */
  copy(o: { text: string; secret: boolean }): Promise<void>
  /** While on, the screen cannot be captured, nor seen among recent apps. */
  shield(o: { on: boolean }): Promise<void>
}

const inBrowser: DevicePlugin = {
  copy: ({ text }) => navigator.clipboard.writeText(text),
  shield: async () => undefined
}

export const device: DevicePlugin = Capacitor.isNativePlatform() ? registerPlugin<DevicePlugin>('Device') : inBrowser
