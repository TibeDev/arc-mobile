# Release Guide

## Project release configuration

- Repository: `TibeDev/arc-mobile`
- Package: `app/package.json` (`version`: `0.1.0-beta.1`)
- Workflow: `.github/workflows/release.yml`
- Build system: Vite web app, Capacitor, Gradle for Android, Xcode for iOS
- Base version: `app/package.json` `version`, with any prerelease suffix removed for branch-triggered versions
- Run number suffix: GitHub Actions run number (`github.run_number`)
- Version code / build number: GitHub Actions run number

### Supported release types

#### Stable

- Trigger: push to `master`
- Version: `<base version>`
- Tag: `v<base version>+<run number>`
- Target branch: `master`
- GitHub release: not a pre-release
- Workflow: `Release`

#### Beta

- Trigger: push to `pre-release`
- Version: `<base version>-beta.<run number>`
- Tag: `v<base version>-beta.<run number>`
- Target branch: `pre-release`
- GitHub release: pre-release
- Workflow: `Release`

#### Tag release

- Trigger: push a tag matching `v*`
- Version: tag name without leading `v`
- Tag: the pushed tag
- Target: commit referenced by the tag
- GitHub release: pre-release when the tag contains `-`; otherwise not a pre-release
- Workflow: `Release`

### Workflow behavior

- Pull requests run build jobs without publishing a release.
- `workflow_dispatch` builds artifacts but does not publish a release.
- The release job requires both Android and iOS jobs to succeed.
- Android builds a release APK when signing secrets are configured, otherwise a debug-signed APK.
- Required Android secrets (optional signing): `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.
- Expected release assets: `arc-mobile.apk`, `arc-mobile.ipa`.
- The workflow creates release notes from the fixed template in `NOTES.md`.
- The workflow publishes the GitHub release with `--target "$GITHUB_SHA"`.

## Release procedure

1. Check `git status`; do not release with unintended uncommitted changes.
2. Confirm the source branch/commit is appropriate for the release type.
3. Optionally update `app/package.json` `version` if the base version should change.
4. Optional local verification:
   ```sh
   cd app
   npm ci
   npm run build
   ```
5. Trigger the documented workflow:
   - Stable: push to `master`.
   - Beta: push to `pre-release`.
   - Tag release:
     ```sh
     git tag v<version>
     git push origin v<version>
     ```
6. Wait for the `Release` workflow to complete.

## Verification

1. Verify the tag exists remotely:
   ```sh
   git ls-remote --tags origin 'v*'
   ```
2. Verify the GitHub release exists and has the expected pre-release status:
   ```sh
   gh release view <tag>
   gh release list --limit 5
   ```
3. Verify the workflow run succeeded:
   ```sh
   gh run list --workflow Release --limit 5
   ```
4. Verify `arc-mobile.apk` and `arc-mobile.ipa` are attached to the release:
   ```sh
   gh release view <tag> --json assets
   ```

## Notes

- Branch pushes derive versions from `app/package.json`; the workflow does not update that file.
- `workflow_dispatch` builds artifacts only and does not publish a GitHub release.
