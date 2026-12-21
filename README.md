<p align="center">
  <img src="docs/assets/arc-icon.svg" width="96" height="96" alt="Arc logo">
</p>

<h1 align="center">Arc Mobile</h1>

<p align="center">Check and steer your Arc workspace from your phone.</p>

<p align="center">
  <a href="https://github.com/TibeDev/arc-mobile/releases">Releases</a>
</p>

<p align="center">
  <img src="docs/assets/hero.png" width="100%" alt="Arc Mobile chat with a pending approval, project list, and workspace file browser">
</p>

Arc Mobile is the mobile client for your Arc desktop workspace. Pair over LAN or Tailscale to check running work, continue chats, browse workspace files, and review issues from your phone.

## What you get

- **Agents in your pocket.** Open project threads, read replies and tool calls, and approve or deny commands from your phone.
- **Workspace files.** Browse project trees, read source with syntax highlighting, and open or download files from the paired Arc host.
- **Issues and quick actions.** Review GitHub issues and start work without switching to your desktop.
- **Agent notifications.** Get a local alert when a run finishes or fails while Arc is in the background but still running. No Firebase, APNs, or relay server; alerts stop when the OS suspends the app.
- **Dictation.** Record a clip on your phone when desktop speech-to-text is on and a model is installed. Arc transcribes it on the desktop and inserts the text after you stop; there is no live preview.
- **Multiple hosts.** Save and switch between paired Arc hosts from Settings.

## Requirements

- Node.js 22 and npm
- Android: JDK 21 and Android SDK 36
- iOS: macOS with Xcode

## Development

```sh
cd app
npm ci
npm run dev
```

Open http://localhost:5173. The app needs a reachable Arc desktop instance to connect to.

## Native builds

Sync the web build and platform plugins:

```sh
cd app
npm run sync
```

Build and open the Android project in Android Studio:

```sh
cd app
npm run android
```

Or build a debug APK directly:

```sh
cd app
npm run sync
cd android
./gradlew assembleDebug
```

Build for iOS (uses Capacitor's Swift Package Manager template):

```sh
cd app
npx cap add ios
npx cap sync ios
npx cap open ios
```

Run from Xcode. Check `app/capacitor.config.ts` before changing the app ID or display name.

## Releases

[`.github/workflows/release.yml`](.github/workflows/release.yml) builds Android and iOS and publishes a GitHub release.

- Push to `master`: main release, tag `v<version>+<run>`
- Push to `pre-release`: prerelease, tag `v<version>-beta.<run>`
- Push a `v*` tag: release with that tag
- Pull requests build without releasing

`<version>` comes from `app/package.json` with any prerelease suffix removed. `<run>` is the GitHub Actions run number.

Assets are `arc-mobile.apk` and `arc-mobile.ipa`. The APK is debug-signed unless Android signing secrets are configured. The IPA is unsigned; sign it with a local certificate before installing.

## Project layout

```text
app/            Capacitor project (web app, Android, iOS)
app/src/        React source, connection handling, remote client
.github/        CI release workflow
plans/          Design and implementation notes
docs/assets/    README screenshots
```
