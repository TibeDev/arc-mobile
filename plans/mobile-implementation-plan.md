# Arc Mobile Implementation Plan

Status: proposal.
Date: 2026-11-28.

Goal: build Arc Mobile, a real installable phone app (Android first, iOS later)
that connects to a running Arc desktop over LAN or Tailscale and reuses the
existing remote WebSocket RPC.

---

## 1. Decision

Use **Capacitor** to wrap the existing Arc remote SPA (`src/remote/` in the
`arc-editor` repo) in a native shell.

Why Capacitor:

- The phone app is a **client**. Arc desktop owns execution, files, terminal,
  agents, and durable state. The phone only renders screens and talks to the
  desktop over HTTP + WebSocket.
- The remote SPA already exists and already speaks the RPC through
  `src/lib/transport.ts`. Capacitor reuses it. React Native/Expo would require a
  full UI rewrite.
- The native features the app needs are exactly Capacitor's strengths:
  secure storage, barcode/QR scanning, app lifecycle events, network change
  events, deep links. One npm plugin each.
- Tauri Mobile is rejected: thin mobile plugin ecosystem, slower Rust builds,
  no sidecar support on mobile, and no benefit for a thin client. The desktop
  Rust backend cannot run on a phone anyway.

Outputs:

- Android: **APK** (sideload/debug) and **AAB** (Play Store).
- iOS: **IPA** (App Store / TestFlight). Requires macOS + Xcode + Apple
  Developer account.

---

## 2. Architecture

```
Phone (Arc Mobile, Capacitor WebView)
  ├─ UI: reused remote SPA (React 19 + TypeScript + CodeMirror)
  ├─ Transport: WebSocket RPC + HTTP bootstrap (same as web remote)
  ├─ Native bridge (Capacitor plugins):
  │    ├─ secure storage (token/device credential)
  │    ├─ barcode scanner (QR pairing)
  │    ├─ app lifecycle (foreground/background)
  │    ├─ network status (re-probe on change)
  │    └─ deep links (open Tailscale app/store)
  └─ Route manager (shared TS)
        └─ probe LAN → Tailscale → error hints

Desktop (Arc, Rust + Tauri 2)
  └─ remote server (axum HTTP + WebSocket) — unchanged
```

Rules:

- Do not fork the RPC. Use the same methods as the remote SPA.
- Desktop stays the source of truth and the only executor.
- Tailscale is a system VPN. The app cannot toggle it. It deep-links and guides.
- Never store the Arc token in plain browser storage on the phone. Use
  Keystore (Android) / Keychain (iOS) through secure storage.

---

## 3. Repo layout

```
arc-mobile/
  plans/
    mobile-implementation-plan.md
  app/                      # Capacitor project root
    package.json
    capacitor.config.ts
    src/                    # shared TS: route manager, pairing, transport glue
    web/                    # built Arc remote SPA (copied from arc-editor)
    android/                # generated native Android project
    ios/                    # generated native iOS project
  .github/
    workflows/
      android.yml
      ios.yml
```

The Arc remote SPA is built in `arc-editor` (`npm run build:remote`) and its
`remote-dist/` output is copied into `arc-mobile/app/web/` for release builds.
During development, Capacitor's `server.url` can point at a running Arc dev
server for live reload.

---

## 4. Tools

- Capacitor 8: `@capacitor/core`, `@capacitor/cli`, `@capacitor/android`,
  `@capacitor/ios`
- `@capacitor/secure-storage` — token/credential in Keystore/Keychain
- `@capacitor/barcode-scanner` — QR pairing
- `@capacitor/app` — foreground/background lifecycle, deep links
- `@capacitor/network` — network-change re-probe
- Vite + React 19 + TypeScript (reuse existing remote SPA)
- Android Studio + JDK + Gradle (APK/AAB)
- Xcode + CocoaPods (IPA)
- GitHub Actions (Android on ubuntu, iOS on macOS)
- Optional later: `@capacitor/push-notifications`

---

## 5. Phases

### Phase 0 — Scaffold

- Create `app/` Capacitor project with the React/TS/Vite base.
- `npx cap add android` and `npx cap add ios`.
- Point Capacitor at the built remote SPA.
- Verify the SPA loads and opens a WebSocket to a running Arc desktop on a
  physical Android device.

### Phase 1 — Transport and bootstrap

- Port the remote SPA transport into `app/src`.
- Read routes and `environmentId` from `GET /api/bootstrap`.
- Keep access-token flow compatible with the web link fragment.
- Handle reconnect: heartbeat, exponential backoff, refetch state on reconnect.

### Phase 2 — Secure pairing

- QR scan with `@capacitor/barcode-scanner`.
- Optional manual "enter link".
- Exchange the one-time pairing token for a device session.
- Store `environmentId`, routes, and device credential in secure storage.
- Auto-connect on next launch without QR.

### Phase 3 — Route manager

Shared TS module used by the app:

1. Load saved environment and routes.
2. Start with the last working route.
3. Probe `GET /api/bootstrap` with a short timeout (~2s).
4. Validate `environmentId` matches.
5. On failure, try the next route (LAN first, then Tailscale).
6. Save the working route.
7. Re-probe on foreground and on network change.
8. If all fail, show guidance:
   - Tailscale route exists → "Enable Tailscale" (install/open).
   - No Tailscale route → "Open Arc on your desktop" / "Connect to home Wi-Fi".

### Phase 4 — Android release

- `npx cap sync android`.
- Create a signing keystore.
- Build AAB (`bundleRelease`) and APK (`assembleRelease`).
- Play Console internal testing track.

### Phase 5 — iOS release

- `npx cap sync ios`.
- Xcode archive + export IPA.
- Apple Developer account, distribution cert, provisioning profile.
- TestFlight.

### Phase 6 — Polish

- On-demand Tailscale guidance per platform.
- Last-route memory and clear offline states.
- Session/device management.
- Optional push notifications (out of v1 scope).

---

## 6. CI (GitHub Actions)

### Android — `android.yml` (ubuntu-latest)

- Steps: checkout → setup Node → `npm ci` → build remote SPA → `npx cap sync
  android` → `actions/setup-java` → `android-actions/setup-android` →
  `./gradlew bundleRelease` and `assembleRelease`.
- Signing: keystore and passwords from GitHub Secrets, passed via Gradle props.
- Artifacts: upload AAB + APK.
- Optional: `r0adkll/upload-google-play` for Play upload on tags.

### iOS — `ios.yml` (macos-latest)

- Steps: checkout → setup Node → `npm ci` → build remote SPA → `npx cap sync
  ios` → `xcodebuild archive` + `-exportArchive`.
- Signing: `apple-actions/import-codesign-certs` (cert into keychain) +
  provisioning profile, or App Store Connect API key.
- Upload to TestFlight via `xcrun altool` / `notarytool`.
- Trigger on tags only (cost + secrets).

### Notes

- Store builds bundle the SPA locally. Do not ship `server.url` remote mode.
- `server.url` is for development reload only.
- Prefer Fastlane lanes per platform if signing steps grow.

---

## 7. Security

- Token and device credential only in Keystore/Keychain.
- Store builds bundle assets; no remote URL wrapper.
- Log route failures without logging tokens.
- Reset link on desktop rotates the token and revokes devices; the app must
  re-pair.
- Do not enable Tailscale Funnel. Keep access on the tailnet + LAN only.

---

## 8. Risks

- **Store review:** a pure remote-URL WebView wrapper gets rejected (Apple 4.2,
  Google spam). Mitigate by bundling the SPA and shipping real functionality
  (pairing, saved environments, route switching).
- **Background WebSocket dies** when the app is backgrounded. Always reconnect
  on foreground; never assume the socket survived.
- **iOS signing and Mac runner cost** are the main CI time sinks.
- **Tailscale is a system VPN** — the app cannot toggle it, only guide.

---

## 9. Out of scope (v1)

- Running the Arc backend on the phone.
- Relay / Cloudflare Tunnel / port forwarding.
- Tailscale Funnel / public exposure.
- Public-key device pairing (reuse token exchange first).
- Push notifications.
- Desktop UI rewrite.

---

## 10. Next step

Scaffold `app/`, wire the remote SPA, verify RPC in a device WebView, then build
the route manager and pairing before the release phases.
