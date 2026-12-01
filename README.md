# Arc Mobile

Mobile client for an Arc desktop workspace. Pair with the Arc remote server over LAN or Tailscale, then browse projects and threads from your phone.

Built with Capacitor 8, React 19, TypeScript, and Vite. Android is generated; iOS uses Capacitor's Swift Package Manager template.

## Requirements

- Node.js 22 and npm
- Android: JDK 21, Android SDK 36
- iOS: macOS with Xcode

## Development

```sh
cd app
npm ci
npm run dev
```

Open http://localhost:5173. The web app still needs a reachable Arc desktop instance to connect to.

## Native builds

Sync the web build and platform plugins:

```sh
cd app
npm run sync
```

Android (opens Android Studio):

```sh
npm run android
```

Or build a debug APK directly:

```sh
cd app/android
./gradlew assembleDebug
```

iOS:

```sh
cd app
npx cap add ios
npx cap sync ios
npx cap open ios
```

Run from Xcode. Check `app/capacitor.config.ts` before changing the app ID or display name.

## iOS notifications

The app notifies you when an agent needs approval, asks a question, finishes, or fails. Tapping a notification opens that thread.

**Local notifications** work with any signing, including free sideloading. They only fire while the connection to Arc is still alive, which iOS keeps for roughly 30 seconds after you leave the app.

**Remote push (APNs)** also reaches the phone when the app is suspended or closed. It needs all of the following:

- A paid Apple Developer account, an App ID with Push Notifications enabled, and a provisioning profile that includes it. Free sideload certificates cannot receive push.
- The iOS project patched for push: `npm run ios:push` after `npx cap add ios` (CI does this). Pass `development` for the sandbox APNs environment: `node scripts/ios-push-setup.mjs development`. Skip this step for free Personal Team builds in Xcode, which reject the push entitlement.
- Arc desktop support for the protocol below.

Arc desktop push protocol:

- On each connection the app calls the WebSocket method `push_register` with `{ token, platform: "ios", bundleId }`. `token` is the hex APNs device token. `bundleId` is the APNs topic, because re-signing tools may change it.
- If `push_register` succeeds, the app turns off its local notifications and leaves all alerts to the desktop. If it returns an error (for example "unknown method"), the app keeps using local notifications.
- The desktop sends an alert for `approval-requested`, `question-requested`, and a thread moving from `working` to `done` or `error`. It includes `threadId` at the top level of the payload, for example `{ "aps": { "alert": { "title": "Approval needed", "body": "…" }, "thread-id": "<threadId>" }, "threadId": "<threadId>" }`.
- Try the production APNs host first. If it rejects the token with `BadDeviceToken`, fall back to sandbox, since development-signed builds get sandbox tokens.

## Releases

`.github/workflows/release.yml` builds Android and iOS and publishes a GitHub release.

- Push to `master`: main release, tag `v<version>+<run>`
- Push to `pre-release`: prerelease, tag `v<version>-beta.<run>`
- Push a `v*` tag: release with that tag
- Pull requests build without releasing

`<version>` comes from `app/package.json` with any prerelease suffix removed. `<run>` is the GitHub Actions run number.

Asset names are `arc-mobile.apk` and `arc-mobile.ipa`. The APK is debug-signed unless Android signing secrets are configured. The IPA is unsigned; sign it with a local certificate before installing.

Configure these repository secrets to sign Android release builds:

- `ANDROID_KEYSTORE_BASE64`
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`

## Project layout

```text
app/            Capacitor project (web app, Android, iOS)
app/src/        React source, connection handling, remote client
.github/        CI release workflow
plans/          Design and implementation notes
```
