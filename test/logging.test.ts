import { expect, it } from 'vitest'
import config from '../capacitor.config.js'

it('never logs plugin calls, one of which carries the private key', () => {
  expect(config.loggingBehavior).toBe('none')
  expect(config.android?.loggingBehavior).toBeUndefined()
  expect(config.ios?.loggingBehavior).toBeUndefined()
})
