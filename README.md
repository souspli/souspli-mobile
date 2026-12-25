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
