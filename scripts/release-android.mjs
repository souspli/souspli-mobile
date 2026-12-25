// Build what goes to Google Play: android/app/build/outputs/bundle/release/app-release.aab
//
//   pnpm release:android <version code>     a whole number, higher at each upload
//
// It is signed if android/keystore.properties names a key (see
// android/app/build.gradle), and Google Play accepts only a signed one.
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'

const code = process.argv[2]
if (!/^[1-9]\d*$/.test(code ?? '')) {
  console.error('usage: pnpm release:android <version code>')
  process.exit(1)
}
// A build pointed at a relay on the developer's computer must never be published.
if (process.env.VITE_TEST_RELAY) {
  console.error('VITE_TEST_RELAY is set: a release uses the real relay. Unset it and run this again.')
  process.exit(1)
}
// Nor one that takes a made-up state's passports for real ones.
if (process.env.VITE_TEST_PASSPORT_ROOT || process.env.VITE_TEST_FORUM_FILE || process.env.VITE_TEST_FORUM) {
  console.error('A test passport root or test forum is set: a release has the real forum and trusts real states only. Unset them and run this again.')
  process.exit(1)
}
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: 'inherit' })
run('pnpm', ['sync'])
run('./gradlew', ['--no-daemon', 'bundleRelease', `-PversionCode=${code}`], 'android')
const signed = existsSync('android/keystore.properties')
console.log(`\nandroid/app/build/outputs/bundle/release/app-release.aab, version code ${code}, ${signed ? 'signed' : 'NOT signed: add android/keystore.properties'}`)
