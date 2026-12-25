# Sending an iPhone build to TestFlight

The workflow **iOS to TestFlight** builds the app on a GitHub Mac, signs it and
uploads it. Nobody needs a Mac of their own, and the build uses whatever Xcode
GitHub's Macs carry.

First run on 2026-12-24 with Xcode 26.6: it sent 0.1.0 (202612241738) to
TestFlight.

## Set up once

1. **An App Store Connect key.** In App Store Connect: Users and Access →
   Integrations → App Store Connect API → Team Keys → add one with the
   **Admin** role. Download the `.p8` file (Apple offers it once) and note the
   Key ID and the Issuer ID. Xcode needs Admin to ask Apple for a signing
   certificate; a key with a lesser role can upload but not sign.
2. **An environment** in this repository called `testflight` (Settings →
   Environments), with yourself as a required reviewer and the deployment
   branch limited to `master`. Every run then waits for your approval.
3. **Three secrets on that environment**, not on the repository, so that no
   other workflow can read them:

   | Secret | What |
   |---|---|
   | `APPLE_API_KEY_P8` | The whole contents of the `.p8` file |
   | `APPLE_API_KEY_ID` | The Key ID |
   | `APPLE_API_ISSUER` | The Issuer ID |

4. **One variable** on the repository, `APPLE_TEAM_ID`: the ten-character Team
   ID from developer.apple.com → Account → Membership details.

## Each release

1. Raise `MARKETING_VERSION` in `ios/App/App.xcodeproj/project.pbxproj` when the
   version changes, and merge. The build number is set by the workflow from the
   time, so it never needs raising.
2. Actions → **iOS to TestFlight** → Run workflow, on `master`. Leave
   "Internal testers only" ticked unless the build is meant for external
   testers or the App Store: a build uploaded as internal can never go further.
3. Approve the run. After the upload, Apple takes some minutes to process the
   build before it shows in TestFlight.

## What is not stored

No certificate or provisioning profile is kept in the repository or in secrets.
Xcode uses the key to have Apple make and hold the distribution certificate
("cloud-managed"). Revoking the key in App Store Connect ends the workflow's
access.

Each run also has Apple make a development certificate, named "Created via
API", to build the archive with. They are listed at developer.apple.com →
Certificates, and an account can hold only so many. If a run fails saying the
limit is reached, revoke the old ones named that way there. Leave the Developer
ID Application certificate alone: the desktop app is signed with it.
