import { checkFormat, type Check } from './checks.js'
import { checkStorage } from './storage.js'

const report = (c: Check): void => self.postMessage(c)

report(checkFormat())
void checkStorage().then(report)
