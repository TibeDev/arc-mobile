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

## Agent notifications

Arc can alert you when a chat finishes on the paired Arc host. Enable "Agent notifications" in Settings. The app posts a local notification when a run completes or fails while Arc is in the background but still running. These alerts use the app's existing connection, so no Firebase, APNs, or relay is required. Once the OS suspends or closes the app (iOS does this quickly), no alerts arrive until you reopen it. This works on Android and iOS.

## Dictation

When speech to text is turned on in Arc on the desktop and a model is installed, the chat composer shows a mic button. Tap it to record and tap again to stop. The clip is recorded as AAC (m4a), sent to the desktop over the existing connection, and transcribed there with the desktop's model; text is inserted once, after you stop. There is no live preview on mobile.

The recorder writes the clip to the app's private cache. Arc Mobile deletes it right after reading it. If the app is killed mid-recording, the file stays until the OS clears the cache. Android asks for microphone permission on first use.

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
