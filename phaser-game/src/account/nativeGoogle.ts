import { GoogleAuthProvider, type OAuthCredential } from 'firebase/auth';

/**
 * Google sign-in inside the Android app. The web popup can't run in the WebView, so the native
 * account picker (@capacitor-firebase/authentication, skipNativeAuth) hands us a Google ID token
 * and the JS Firebase SDK links it to the guest exactly like the web flow
 * (docs/superpowers/specs/2026-11-28-photon-and-android-google-design.md).
 * The plugin is imported on demand so the web build never touches it.
 */
const plugin = () => import('@capacitor-firebase/authentication').then((m) => m.FirebaseAuthentication);

/** A Firebase credential for the Google account the player picked; null if they backed out. */
export async function nativeGoogleCredential(): Promise<OAuthCredential | null> {
  const auth = await plugin();
  try {
    const r = await auth.signInWithGoogle();
    const idToken = r.credential?.idToken;
    if (!idToken) throw new Error('Google sign-in returned no ID token');
    return GoogleAuthProvider.credential(idToken, r.credential?.accessToken);
  } catch (e) {
    if (/cancel/i.test(String((e as { message?: string })?.message ?? e))) return null;
    throw e;
  }
}

/** Forget the picked Google account too, so the picker shows again next time. */
export async function nativeGoogleSignOut() {
  await (await plugin()).signOut().catch(() => undefined);
}
