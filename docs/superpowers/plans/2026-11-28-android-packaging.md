# Android Packaging Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An installable, offline Android build of the game (`com.mdsahal.stickarcher`) with landscape fullscreen, the back button, icon/splash, and honest handling of what needs Photon or the native Google plugin.

**Architecture:** Capacitor 8 wraps `phaser-game/dist`. A small `src/native/` layer (platform detection, back-button routing) keeps native concerns out of scenes. The Android project lives in `phaser-game/android/`.

**Tech Stack:** Capacitor 8.6, @capacitor/app, @capacitor/assets 4 (sharp), Android Gradle (SDK 36 installed), Pixel_9 AVD.

**Spec:** `docs/superpowers/specs/2026-11-28-android-packaging-design.md`

## Global Constraints

- App ID `com.mdsahal.stickarcher`, name "Stick Archer", `webDir: 'dist'`, Android only.
- Landscape only; immersive fullscreen.
- Back: modal open → close; Game → pause; Menu → minimize; Matchmaking → cancel; Boot → nothing; everything else → HOME.
- Google sign-in on native: "Coming soon on Android". CHALLENGE without a cross-device transport: "Friendly duels need internet play (coming soon)".
- No keystore is created or committed; `android/keystore.properties` is git-ignored and hook-blocked.
- `npm run typecheck` and `npm test` pass after every task; commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

---

### Task 1: Native layer — platform detection, back routing, modal stack

**Files:** Create `src/native/platform.ts`, `src/native/back.ts`, `src/native/back.test.ts`; modify `src/ui/widgets.ts` (modal stack), `src/ui/modals.ts` (Google button), `src/scenes/FriendsScene.ts` (CHALLENGE), `src/main.ts` (install back handler).

**Produces:** `isNative(): boolean`, `crossDeviceOnline(): boolean`; `type BackAction = 'close' | 'pause' | 'home' | 'cancel' | 'minimize' | 'none'`, `backAction(sceneKey: string | null, modalOpen: boolean): BackAction`, `installBackButton(game: Phaser.Game): void`; `closeTopModal(): boolean` in widgets.

- [ ] **Step 1: Failing test** — `src/native/back.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { backAction } from './back';

describe('Android back button', () => {
  it('closes an open popup first, anywhere', () => {
    expect(backAction('Game', true)).toBe('close');
    expect(backAction('Menu', true)).toBe('close');
  });
  it('pauses a match, cancels matchmaking, leaves the app from HOME', () => {
    expect(backAction('Game', false)).toBe('pause');
    expect(backAction('Matchmaking', false)).toBe('cancel');
    expect(backAction('Menu', false)).toBe('minimize');
    expect(backAction('Boot', false)).toBe('none');
    expect(backAction(null, false)).toBe('none');
  });
  it('other screens go to HOME', () => {
    for (const s of ['Archers', 'Shop', 'Goals', 'Friends', 'Result']) expect(backAction(s, false)).toBe('home');
  });
});
```

- [ ] **Step 2:** run → FAIL.

- [ ] **Step 3: Implement.** `src/native/platform.ts`:

```ts
import { Capacitor } from '@capacitor/core';

/** Running inside the Android app (Capacitor), not a browser. */
export const isNative = () => Capacitor.isNativePlatform();

/**
 * Can two devices meet in a room? Photon (not built yet) or, in development, the SharedWorker hub
 * that links browser tabs. The Android WebView has neither, so friendly duels can't happen there yet.
 */
export const crossDeviceOnline = () => !!import.meta.env.VITE_PHOTON_APP_ID || typeof SharedWorker !== 'undefined';
```

`src/native/back.ts`:

```ts
import Phaser from 'phaser';
import { App } from '@capacitor/app';
import { closeTopModal, hasOpenModal } from '../ui/widgets';
import { goTo } from '../ui/shell';
import { isNative } from './platform';

export type BackAction = 'close' | 'pause' | 'home' | 'cancel' | 'minimize' | 'none';

/** What the Android back button does on a screen (spec: Back button). Pure. */
export function backAction(sceneKey: string | null, modalOpen: boolean): BackAction {
  if (modalOpen) return 'close';
  switch (sceneKey) {
    case null:
    case 'Boot':
      return 'none';
    case 'Game':
      return 'pause';
    case 'Matchmaking':
      return 'cancel';
    case 'Menu':
      return 'minimize';
    default:
      return 'home';
  }
}

type WithBack = Phaser.Scene & { openPause?: () => void; cancel?: () => void; toMenu?: () => void };

export function installBackButton(game: Phaser.Game) {
  if (!isNative()) return;
  void App.addListener('backButton', () => {
    const scene = game.scene.getScenes(true)[0] as WithBack | undefined;
    switch (backAction(scene?.sys.settings.key ?? null, hasOpenModal())) {
      case 'close':
        closeTopModal();
        break;
      case 'pause':
        scene?.openPause?.();
        break;
      case 'cancel':
        scene?.cancel?.();
        break;
      case 'home':
        if (scene?.toMenu) scene.toMenu();
        else if (scene) goTo(scene, 'Menu');
        break;
      case 'minimize':
        void App.minimizeApp();
        break;
    }
  });
}
```

Make `openPause` (GameScene), `cancel` (MatchmakingScene) and `toMenu` (ResultScene) non-private (drop `private`).

`widgets.ts` modal stack: module-level `const openModals: (() => void)[] = [];` In `makeModal`, after `close` is defined: `openModals.push(close);` and inside `close` (first lines, after the `closed` guard): `const i = openModals.indexOf(close); if (i >= 0) openModals.splice(i, 1);`. Also remove it when the scene shuts down: `scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { const i = openModals.indexOf(close); if (i >= 0) openModals.splice(i, 1); });`. Export:

```ts
export const hasOpenModal = () => openModals.length > 0;
/** Closes the most recent popup (Android back). */
export function closeTopModal() {
  const close = openModals[openModals.length - 1];
  close?.();
  return !!close;
}
```

`modals.ts` (`openAccount`): where the Google sign-in button's handler starts, `if (isNative()) return toast(scene, 'Coming soon on Android');` and label stays. `FriendsScene` CHALLENGE handler: first line `if (!crossDeviceOnline()) return toast(this, 'Friendly duels need internet play (coming soon)', CSS.danger);` and include `crossDeviceOnline()` in `canChallenge`. `main.ts`: `installBackButton(game);`.

- [ ] **Step 4:** `npm i @capacitor/core@8.6.3 @capacitor/app@8` (exact compatible versions from npm), tests pass, typecheck. **Commit** "Native layer: platform detection and Android back button".

---

### Task 2: Capacitor project, Android settings, icon/splash, scripts

**Files:** `phaser-game/package.json`, `capacitor.config.ts`, `android/**` (generated), `assets/icon.png`, `assets/splash.png`, `scripts/make-native-assets.mjs`, `.gitignore`, `../.githooks/pre-commit`.

- [ ] `npm i -D @capacitor/cli@8.6.3 @capacitor/assets@4.0.0` and `npm i @capacitor/android@8.6.3`.
- [ ] `capacitor.config.ts`:

```ts
import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.mdsahal.stickarcher',
  appName: 'Stick Archer',
  webDir: 'dist',
  android: { backgroundColor: '#1d4fb8' },
};

export default config;
```

- [ ] `npm run build && npx cap add android`.
- [ ] `android/app/src/main/AndroidManifest.xml`: on the main `<activity>` add `android:screenOrientation="sensorLandscape"`.
- [ ] `MainActivity.java` — immersive fullscreen:

```java
package com.mdsahal.stickarcher;

import android.os.Bundle;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    hideSystemBars();
  }

  @Override
  public void onWindowFocusChanged(boolean hasFocus) {
    super.onWindowFocusChanged(hasFocus);
    if (hasFocus) hideSystemBars();
  }

  /** Landscape game: no status or navigation bar; a swipe shows them for a moment. */
  private void hideSystemBars() {
    WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
    WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
    c.hide(WindowInsetsCompat.Type.systemBars());
    c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
  }
}
```

- [ ] Release signing in `android/app/build.gradle` (inside `android { … }`):

```groovy
    def keystoreFile = rootProject.file('keystore.properties')
    if (keystoreFile.exists()) {
        def ks = new Properties()
        keystoreFile.withInputStream { ks.load(it) }
        signingConfigs {
            release {
                storeFile file(ks['storeFile'])
                storePassword ks['storePassword']
                keyAlias ks['keyAlias']
                keyPassword ks['keyPassword']
            }
        }
        buildTypes { release { signingConfig signingConfigs.release } }
    }
```

`android/.gitignore` += `keystore.properties`; `.githooks/pre-commit` pattern += `|(^|/)keystore\.properties$`.

- [ ] Icon/splash sources: `scripts/make-native-assets.mjs` uses `sharp` (installed with @capacitor/assets) to write `assets/icon.png` (1024² `#1d4fb8` with `public/assets/portraits/adventurer.jpg` scaled to 820 and centred, rounded by a circle mask) and `assets/splash.png` + `assets/splash-dark.png` (2732², `public/assets/bg/menu_bg.jpg` cover-cropped, icon 700² centred). Script `"android:assets": "node scripts/make-native-assets.mjs && capacitor-assets generate --android --iconBackgroundColor '#1d4fb8' --splashBackgroundColor '#1d4fb8'"`.
- [ ] Scripts: `"android:sync": "npm run build && cap sync android"`, `"android:apk": "npm run android:sync && cd android && ./gradlew assembleDebug"`, `"android:aab": "npm run android:sync && cd android && ./gradlew bundleRelease"`, `"android:open": "cap open android"`.
- [ ] `npm run android:assets && npm run android:apk` → `android/app/build/outputs/apk/debug/app-debug.apk` exists. **Commit** "Android app with Capacitor: landscape fullscreen, icon, splash, release signing hook".

---

### Task 3: Device check + docs

- [ ] Boot `Pixel_9` headless (`emulator -avd Pixel_9 -no-window -no-audio -no-snapshot-save &`, `adb wait-for-device`, wait for `sys.boot_completed`), `adb install -r app-debug.apk`, `adb shell monkey -p com.mdsahal.stickarcher 1`. Evidence via `adb exec-out screencap -p > scratch.png`:
  1. HOME renders in landscape, no system bars.
  2. Start a practice match (tap PRACTICE area per screenshot), screenshot in-match.
  3. `adb shell input keyevent KEYCODE_BACK` → pause modal; again → resumes.
  4. Back to HOME (pause → MENU or back from another tab) → `KEYCODE_BACK` → app backgrounded (`dumpsys activity` shows another activity on top).
  5. `adb logcat -d | grep -i "chromium\|capacitor"` has no JS errors.
- [ ] Docs: `phaser-game/README.md` (Android section: commands, `ANDROID_HOME`, release keystore setup command, Google sign-in + Photon caveats), `PROJECT_DOCUMENTATION.md` §3 Android row 🟡 (emulator-verified, not on a real phone, not signed), `DECISIONS.md` (Capacitor, app ID, landscape/immersive, CHALLENGE disabled without cross-device transport), `ONLINE_AND_ACCOUNTS.md` §6 (Android Google sign-in owner steps). **Commit** "Document the Android build".
