# Publishing on Google Play

What to do and what to answer in Play Console. The app id is `org.souspli.app` and can
never be changed after the first upload.

## The upload key, once

Google keeps the key that signs what testers install (Play App Signing). You keep the
*upload key*, which proves a bundle came from you. If it is lost, Google can replace it.
It never goes in this repository.

```bash
keytool -genkeypair -v -keystore ~/souspli-upload.jks -alias upload \
  -keyalg RSA -keysize 4096 -validity 10000
```

Then write `android/keystore.properties`, which git ignores:

```properties
storeFile=/absolute/path/to/souspli-upload.jks
storePassword=...
keyAlias=upload
keyPassword=...
```

Keep a copy of the key file and its password somewhere other than this computer.

## Each release

```bash
pnpm release:android 1        # the version code: a higher whole number each time
```

This refuses to run with a test relay set, builds the page, and writes
`android/app/build/outputs/bundle/release/app-release.aab`. Change `versionName` in
`android/app/build.gradle` when the version people see should change.

## Internal testing, the first time

Internal testing reaches up to 100 people you name by Google account, usually within
minutes. It needs none of the store listing or the forms below.

1. Play Console → **Create app**. Name `Souspli`, language English, **App**, **Free**.
2. **Test and release → Testing → Internal testing → Create new release**.
3. Accept Play App Signing, upload `app-release.aab`, give the release a name, save and
   **start rollout**.
4. **Testers** tab: make an email list, add the testers' Google accounts, and send them
   the opt-in link shown there.

## Before closed or open testing, or production

Play Console asks for all of the following under **Policy → App content** and
**Grow → Store presence**.

### Terms of use

Google's rule for apps where people post requires that a person accepts terms saying
what may not be posted, before posting. The app shows them before anything else
(`src/ui/terms.ts`), and the full text is at `https://souspli.org/use/terms/`.

The terms say that we can remove a post from our relay and refuse a key. The relay's
`scripts/admin.mjs`, in the desktop repository, does both from the letter hash that a
report gives.

### Store listing

- **App name:** Souspli
- **Short description** (80 characters at most):
  `A forum where every post is signed by its author. No account, no ads.`
- **Full description:**

  ```
  Souspli is a small forum where every post, comment and vote is signed by the person who made it.

  There is no account to create. The app makes a key on your phone, you choose a name, and you join. Nobody asks for your email address or phone number.

  • Read and post links and discussions in Coffee Talk
  • Comment and vote
  • Block an author or hide a post
  • Report a post to the people who run the forum
  • Delete your own posts
  • Move your identity to another device with a QR code

  What you post is public and signed with your key. The key stays on your phone, encrypted by the phone and left out of cloud backups. If you lose it, nobody can restore it.

  No ads, no analytics, no tracking.

  Souspli is open source: https://github.com/souspli
  This is an early version. The desktop app can also open and send signed letters; the phone app cannot yet.
  ```
- **Category:** Social. **Contact email:** security@souspli.org.
  **Website:** https://souspli.org
- **Graphics**, in [google-play/](google-play/): `icon-512.png`, `feature-1024x500.png`,
  and four phone screenshots at 1080×1920. The screenshots show invented posts on a
  relay on the developer's computer, never the real forum.

### Privacy policy

`https://souspli.org/use/privacy-policy/`

### App access

All of the app works without signing in. No instructions needed.

### Ads

No ads.

### Data safety

Google counts as *collected* anything the app sends off the phone, here to the relay at
`relay.souspli.org`.

| Question | Answer |
|---|---|
| Does the app collect or share any of the required data types? | Yes |
| Is all of it encrypted in transit? | Yes |
| Can people ask for their data to be deleted? | Yes |
| Personal info → Name | Collected, not shared. Required. Purpose: app functionality. (The forum name a person chooses.) |
| Personal info → User IDs | Collected, not shared. Required. Purpose: app functionality. (The public address of the person's key.) |
| App activity → Other user-generated content | Collected, not shared. Required. Purpose: app functionality. (Posts, comments, votes.) |
| Everything else, including location, contacts, photos, device IDs, diagnostics | Not collected |

Notes for whoever fills this in:

- Posts are public, but Google does not count that as *sharing*, because the person
  posts them on purpose and is told they are public.
- The relay keeps a scrambled form of the IP address for about two hours to limit how
  much one connection posts. Google's form has no entry for an IP address used that way.
  The privacy policy describes it.
- A report is sent by the app as an encrypted letter that only the two accounts in
  `src/shared/report-readers.ts` can open. It is user-generated content like a post,
  under the same entry.
- The camera picture is read on the phone and not sent, so it is not collected.

### Account deletion

The app has no account in Google's sense: the identity is a key made on the phone, and
no server registers it. Answer that the app does not let people create an account. If
Google disagrees, the deletion page is the privacy policy's "Deleting things" section.

### Content rating questionnaire

Category: social. People can interact and exchange content: **yes**. The content is
user-made and not checked before it appears: **yes**. Reporting and blocking exist:
**yes**. No violence, sexual content, gambling or drugs in the app itself. No location
sharing. No purchases.

### Target audience

**18 and over** only, as the terms and the agreement screen say. That keeps Google's
Families rules out of it and allows its Restrict Minor Access setting.

### Other declarations

Not a news app, not a health app, not a financial app, not a government app. No
advertising ID.
