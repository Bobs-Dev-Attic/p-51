# P-51 Mustang: working notes

## Every change
1. Bump `version` in `package.json` (patch for fixes and small additions, minor for new features
   or missions).
2. Add a section for that version at the top of `CHANGELOG.md`, written for players. CI makes it
   the release notes, and the game shows the version on screen.
3. Run `npm run lint` and `npm test`, then commit and push. Every change gets its own commit.
4. Open a pull request to `main` and merge it once its checks pass, so the update is published.

Pushes to `main` publish a numbered GitHub release that installed copies update from (see
README, "Automatic updates"). The APK must be signed with the key in the
`ANDROID_DEBUG_KEYSTORE_B64` secret, or updates won't install.

## Constraints
- Landscape only: `android:screenOrientation="sensorLandscape"` in
  `android/app/src/main/AndroidManifest.xml`; the browser build locks or asks to rotate.
- No image files: models and textures are made in code. Sounds are synthesized, except
  recordings the user supplies, which go in `public/sfx/` (listed in `public/sfx/CREDITS.txt`).
- Capacitor's CLI needs Node 24.
