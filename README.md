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

Android can alert when a chat finishes on the paired Arc host. Enable "Agent notifications" in Settings. The app runs an Android foreground service that holds a WebSocket to the Arc remote server, so no Firebase account, relay, or extra app is required. Android shows a permanent low-priority notification while the connection is active, and the host must stay reachable over the same Wi-Fi or Tailscale. Granting the battery-optimization exemption helps Android keep the connection alive. One host is monitored at a time. iOS closed-app notifications are not supported.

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
