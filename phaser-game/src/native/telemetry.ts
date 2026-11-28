import { FirebaseAnalytics } from '@capacitor-firebase/analytics';
import { FirebaseCrashlytics } from '@capacitor-firebase/crashlytics';
import { account } from '../account/account';
import { economy } from '../economy';
import { eventsFor } from './events';
import { profile } from '../state/save';
import { isNative } from './platform';

/**
 * Crash reporting (Firebase Crashlytics) and gameplay analytics (Firebase Analytics), Android app
 * only — the web build sends nothing. Events follow ECONOMY.md §15; what they carry is listed in
 * the privacy policy (repo site/privacy.html), so keep both in step.
 */
export function installTelemetry() {
  if (!isNative()) return;
  // Crash reports carry the player ID so a support email can be matched to its crashes.
  account.on(() => {
    void FirebaseCrashlytics.setUserId({ userId: account.playerId() }).catch(() => undefined);
  });
  // Script errors don't crash the app, so report them as non-fatal.
  const report = (message: string) => void FirebaseCrashlytics.recordException({ message: message.slice(0, 500) }).catch(() => undefined);
  window.addEventListener('error', (e) => report(`${e.message} @ ${e.filename}:${e.lineno}`));
  window.addEventListener('unhandledrejection', (e) => report(`unhandled rejection: ${String((e.reason as Error)?.stack ?? e.reason)}`));

  economy.onAction((req, result) => {
    for (const ev of eventsFor(req, result, profile.level)) void FirebaseAnalytics.logEvent({ name: ev.name, params: ev.params }).catch(() => undefined);
  });
}
