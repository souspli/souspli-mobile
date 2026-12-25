# Souspli for Android and iOS

The phone apps for [Souspli](https://github.com/souspli/souspli): signed letters,
and the forum. **Early development.** The forum works on Android and on an
iPhone, and both reach testers through the stores' test channels. On Android a
letter can be opened from a file, picked in the app or handed over by another
app with "Open with" (tried on one Pixel); not yet on iPhone.

The first version will let you join the forum, post, comment and vote, and open
and verify letters. It contains no torrent client.

## How it fits together

The letter format, signing, the library, the forum's rules and its page are **not
copied here**. They
come from the desktop repository, a git submodule at `vendor/souspli`, imported
as source. Change them there, then move the submodule.

| Path | |
|---|---|
| `src/ui/` | The trusted interface |
| `src/worker/` | The core, off the main thread: the shared code, SQLite under it, and a throwaway worker that decodes each arriving letter |
| `src/platform/` | What each phone does its own way. The private key is encrypted by the phone's key store (`IdentityStorePlugin`) |
| `android/`, `ios/` | The [Capacitor](https://capacitorjs.com) projects |
| `spikes/` | Throwaway experiments. Nothing in the app depends on them |
| `test/battery/`, `test/things/` | The escape battery for a phone's webview |

Minimum versions: iOS 26; Android 13, with WebView 158 to open letters
(the oldest the battery below has passed on).

## Build

Needs Node 24 and pnpm; JDK 21 and the Android SDK for Android; a Mac with Xcode
for iOS.

```bash
git clone --recurse-submodules <this repository>
pnpm install
pnpm test && pnpm typecheck && pnpm check:deps
pnpm dev                                        # in a desktop browser
pnpm sync && (cd android && ./gradlew assembleDebug)
pnpm sync && open ios/App/App.xcodeproj         # on a Mac
```

`check:deps` refuses to pass if this app's cryptography packages differ from the
versions the desktop app is tested with.

To publish on Google Play, see [docs/google-play.md](docs/google-play.md).

## Trying it without posting to the real forum

Nothing posted to the forum can be taken back, so use a relay on your computer:

```bash
pnpm test-relay                                  # prints ws://127.0.0.1:<port>
VITE_TEST_RELAY=ws://127.0.0.1:<port> pnpm sync
(cd android && ./gradlew installDebug)
adb reverse tcp:<port> tcp:<port>                # lets the phone reach it
```

Only debug builds may use such an address.

## Passport proofs

A letter can carry a proof about its signer's passport: that they hold a valid one, and optionally an age or a nationality, with no name attached. The phone checks these with the desktop app's own verifier (`vendor/souspli/src/shell/credential/proof.ts`) and the same pinned keys, in a worker that is started for one letter and ended after it (`src/worker/credential.worker.ts`). An open letter says what was proved, or why the proof failed. Verdicts are kept, so each proof is checked once.

Not here yet: making a proof on the phone, and checking a letter that carries the passport itself.

### Reading a passport (Android)

`PassportPlugin.kt` reads a passport's chip over NFC, with the reader from the [NFC ID tools](https://github.com/souspli/nfcid) cut down to what a proof needs: the signed list of hashes (EF.SOD) and the data page (DG1). No photo and no other file is read. The chip is unlocked with the document number and two dates the person types; those and the reading go to the page that asked, are written nowhere, and appear in no log. Nothing uses the reading yet: a test build (one made with `VITE_TEST_PASSPORT_ROOT`) has a "Passport reader" section under You that reads and reports only how many bytes came back.

It uses [JMRTD](https://jmrtd.org) and scuba, which are LGPL libraries, unmodified from Maven Central, with Bouncy Castle.

The app accepts passports of the states the desktop app does. To try it with the made-up passports in `vendor/souspli/test/passport-fixtures`, build with their registry root, which the app then names "TEST REGISTRY (not real states)":

```sh
VITE_TEST_PASSPORT_ROOT=0x2f401ce84ccc4baaac6e2ec29585e31c95867e7da21ce6bbb33361379fefede1 pnpm sync
```

`pnpm release:android` refuses to run with this set.

## The container spike

Can a phone's webview run a stranger's program with no way out to the network?
`spikes/android-container` is the attempt, and the battery is the test.

```bash
cd spikes/android-container && ./gradlew installDebug && cd ../..
pnpm battery        # prints an address to type into the app
```

The phone and the computer must be on the same network, and one you trust: while
it runs, anything on that network can reach the battery's ports.

Every attack runs unprotected first, then with every layer on, then under each
layer alone. An attack only counts as **held** if the same letter reached the
computer when nothing was stopping it; otherwise it is **inconclusive**. What it
cannot see: a DNS lookup that is never followed by a connection.

| Run on | Result |
|---|---|
| Pixel 10 Pro, Android 17, WebView 158 (2026-12-17) | Held against all 22: 20 in one run, the image and CSS attacks in a second, once the battery sent them over https |
| Pixel 10 Pro, Android 17, WebView 159 (2026-12-25) | Held against all 22 in one run, with the letter allowed to reach its own address so that it can load its attachments |
| iPhone | Not yet run |

On that phone, WebRTC from a blank frame was stopped by one layer only, the
`Connection-Allowlist` header. Run the battery again on new WebView versions.

## License

[Apache-2.0](LICENSE).
