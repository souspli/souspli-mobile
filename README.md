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

Not here yet: checking a letter that carries the passport itself.

### Reading a passport (Android)

`PassportPlugin.kt` reads a passport's chip over NFC, with the reader from the [NFC ID tools](https://github.com/souspli/nfcid) cut down to what a proof needs: the signed list of hashes (EF.SOD) and the data page (DG1). No photo and no other file is read. The chip is unlocked with the document number and two dates the person types; those and the reading go to the page that asked, are written nowhere, and appear in no log. A test build (one made with `VITE_TEST_PASSPORT_ROOT`) has a "Passport reader" section under You that reads and reports only how many bytes came back.

It uses [JMRTD](https://jmrtd.org) and scuba, which are LGPL libraries, unmodified from Maven Central, with Bouncy Castle.

The app accepts passports of the states the desktop app does. To try it with the made-up passports in `vendor/souspli/test/passport-fixtures`, build with their registry root, which the app then names "TEST REGISTRY (not real states)":

```sh
VITE_TEST_PASSPORT_ROOT=0x2f401ce84ccc4baaac6e2ec29585e31c95867e7da21ce6bbb33361379fefede1 pnpm sync
```

`pnpm release:android` refuses to run with this set.

## Other forums

The app starts in the forum built into it and reaches any other by invitation: `https://souspli.org/f#<the forum's hash>`, pasted or scanned under **You → Forums → Open an invitation**. There is no list of forums to browse. The phone fetches the forum's own letter from the project's relay (the only relay it uses), shows its name and what it asks, and joins on a yes: by name, or by passport proof where the forum has a rule. Several forums can be joined at once, each under its own name; the Forum tab shows one, and Forums switches between them, shows an invitation as a link and a QR code, and leaves one. The logic is the shared core's (`vendor/souspli/src/core/joined.ts`); `src/ui/forums.ts` is the screen.

A tapped invitation opens the app. On Android `MainActivity` claims `https://souspli.org/f` (an app link, verified against the site's `/.well-known/assetlinks.json`, which names the key Google Play signs with); on iOS the app has the associated domain `applinks:souspli.org` (the site's `apple-app-site-association`). Either way the link waits in the `Incoming` plugin until the page is up and the terms are agreed to, and the page then says what looking costs before it fetches anything. A debug build is not vouched for by the site: try it with `adb shell am start -a android.intent.action.VIEW -d '<link>' org.souspli.app.dev`.

### Joining a forum that admits by proof

When the app's forum has a passport rule, pressing Join opens a sheet that reads the passport, makes the proof on the phone and publishes it with the name (`src/ui/join-proof.ts`). The proof is made by the desktop app's prover (`vendor/souspli/src/shell/credential/prove.ts`) in a worker that the page ends as soon as it answers (`src/worker/prove.worker.ts`); on a Pixel 10 Pro that takes about 40 seconds. The core checks the proof before anything is published, and if the relay does not take it the forum stays unjoined and the same proof can be offered again without making it twice.

Proving needs about 46 MB of files (circuits, reference string, certificate registries) that are not in this repository. `pnpm build` fetches whichever are missing into `public/proving` and checks every one against the hashes the desktop repository pins; the app checks them again each time it reads one. They ship inside the app.

The real forum has no passport rule. To try this, build against a test relay with a forum that has one:

```sh
VITE_TEST_RELAY=ws://127.0.0.1:<port> VITE_TEST_FORUM_FILE=/path/to/forum.thing pnpm sync
```

`VITE_TEST_FORUM_FILE` is refused without `VITE_TEST_RELAY`, and by `pnpm release:android`. With `VITE_TEST_PASSPORT_ROOT` as well, and `SOUSPLI_TEST_REGISTRY` naming that made-up state's registry file, the prover accepts its passports too; such a passport has no chip, so the page takes its reading from `window.souspliTestReading(dg1, sod)` (base64), which exists in those builds only.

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
