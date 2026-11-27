# Android packaging (Capacitor) — design

**Date:** 2026-11-28 · **Status:** approved by the owner

## Goal

An installable Android app of the Phaser game, built on this machine, that runs offline and keeps
every feature that doesn't need infrastructure the owner hasn't set up yet.

## Decisions

| Topic | Decision |
|---|---|
| Wrapper | Capacitor 8 (`@capacitor/core`, `@capacitor/cli`, `@capacitor/android`, `@capacitor/app`; `@capacitor/assets` as a dev tool). iOS not in scope |
| App ID / name | `com.mdsahal.stickarcher` (owner's `com.mdsahal.*` pattern) / "Stick Archer" |
| Project | `phaser-game/capacitor.config.ts`, `webDir: 'dist'`; the generated `phaser-game/android/` is committed |
| Orientation | Landscape only (`android:screenOrientation="sensorLandscape"`) |
| Fullscreen | Immersive: system bars hidden, revealed by a swipe (`MainActivity` with `WindowInsetsControllerCompat`) |
| Back button | `@capacitor/app` `backButton`: an open modal closes → in a match, pause → other screens go to HOME → on HOME the app goes to the background (`App.minimizeApp()`). Routing is the pure `backAction()` in `src/native/back.ts` |
| Icon / splash | `@capacitor/assets` from `phaser-game/assets/icon.png` (1024², adventurer portrait on royal blue) and `assets/splash.png` (2732², title on the menu background); background colour `#1d4fb8` |
| Firebase | Built in from `.env.local` at build time; none → local mode. Anonymous auth, Firestore and Functions work in the WebView. Google sign-in (popup) doesn't: on native the Google button shows "Coming soon on Android" until `@capacitor-firebase/authentication` + `google-services.json` + SHA-1 (owner setup, documented) |
| Online duels | No `SharedWorker` in the Android WebView → the in-page hub → ONLINE DUEL plays the disguised bot until the Photon adapter exists. CHALLENGE (friendly duel) is disabled when no cross-device transport exists: toast "Friendly duels need internet play (coming soon)" |
| Release | `android/app/build.gradle` reads `android/keystore.properties` (git-ignored, blocked by the pre-commit hook) for a release `signingConfig`; `npm run android:aab` → `bundleRelease`. No keystore is created by this work; the docs show the owner's `keytool` command |
| Scripts (`phaser-game/package.json`) | `android:sync` (build + `cap sync android`), `android:apk` (sync + `./gradlew assembleDebug`), `android:aab` (sync + `./gradlew bundleRelease`), `android:open`, `android:assets` |

## Native detection

`src/native/platform.ts`: `isNative()` = `Capacitor.isNativePlatform()`; `crossDeviceOnline()` =
Photon configured **or** `SharedWorker` exists (dev two-tab play). Used by the account modal
(Google button) and FriendsScene (CHALLENGE).

## Testing

- Unit: `back.test.ts` — modal open → `close`; Game → `pause`; Menu → `minimize`; Archers/Shop/Goals/Friends/Result/Matchmaking → `home`.
- Build: `npm run android:apk` produces `android/app/build/outputs/apk/debug/app-debug.apk`.
- Device: boot the `Pixel_9` AVD, `adb install`, launch; screenshots via `adb exec-out screencap`: HOME in landscape fullscreen, a practice match, back button → pause, back on HOME → app in background.
