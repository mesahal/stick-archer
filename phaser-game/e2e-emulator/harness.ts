import { expect, type BrowserContext, type Page } from '@playwright/test';
import { initializeApp as initAdmin, getApps } from 'firebase-admin/app';
import { getAuth as adminAuth } from 'firebase-admin/auth';
import { getFirestore as adminDb } from 'firebase-admin/firestore';
import { boot } from '../e2e/helpers';

/**
 * Helpers for the emulator E2E. Every test makes its own users (unique ids), so tests do not need a
 * clean emulator and can run in any order. Several browser contexts = several players.
 */
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
const app = getApps().find((a) => a.name === 'e2e-harness') ?? initAdmin({ projectId: 'demo-stick-archer' }, 'e2e-harness');
export const auth = adminAuth(app);
export const db = adminDb(app);

export const ADMIN_URL = 'http://127.0.0.1:5002/admin';
let n = 0;
/** A name that is unique across runs (so leftovers from a previous run never collide). */
export const uniq = (p: string) => `${p}${Date.now().toString(36)}${(n++).toString(36)}`;

/** A new player: its own browser context (own storage, own Firebase sign-in) with the game booted on the emulators. */
export async function newPlayer(context: BrowserContext, name: string, query = ''): Promise<{ page: Page; errors: string[]; profile: string }> {
  const profile = uniq(name);
  const page = await context.newPage();
  const errors = await boot(page, profile, query);
  return { page, errors, profile };
}

/** The Firebase uid the game signed this slot in as. Firebase keeps the signed-in user in IndexedDB. */
export async function uidOf(page: Page): Promise<string> {
  const read = () =>
    page.evaluate(
      () =>
        new Promise<string | null>((resolve) => {
          const open = indexedDB.open('firebaseLocalStorageDb');
          open.onerror = () => resolve(null);
          open.onsuccess = () => {
            const dbh = open.result;
            if (!dbh.objectStoreNames.contains('firebaseLocalStorage')) return resolve(null);
            const all = dbh.transaction('firebaseLocalStorage').objectStore('firebaseLocalStorage').getAll();
            all.onsuccess = () => resolve((all.result.find((r: any) => String(r.fbase_key).startsWith('firebase:authUser:'))?.value?.uid as string) ?? null);
            all.onerror = () => resolve(null);
          };
        }),
    );
  await expect.poll(read, { timeout: 45_000, message: 'the game never signed in to the Auth emulator' }).not.toBeNull();
  return (await read())!;
}

/** Make a Google-style admin account in the Auth emulator and sign the admin page in as it (no popup). */
export async function signInAdminPage(page: Page, role: 'owner' | 'support', email = `${uniq(role)}@example.com`) {
  await page.goto(ADMIN_URL);
  // The Auth emulator accepts a fake Google credential; the page's own auth instance is the default app's.
  await page.evaluate(
    async ({ email, role }) => {
      const mod = await import('https://www.gstatic.com/firebasejs/12.0.0/firebase-auth.js');
      const a = mod.getAuth();
      const cred = mod.GoogleAuthProvider.credential(JSON.stringify({ sub: `sub-${email}`, email, email_verified: true }));
      const res = await mod.signInWithCredential(a, cred);
      return res.user.uid + role;
    },
    { email, role },
  );
  const user = await auth.getUserByEmail(email);
  await auth.setCustomUserClaims(user.uid, role === 'owner' ? { admin: true } : { adminRole: 'support' });
  // The page asks for a refreshed token on load; reload so it picks the claim up.
  await page.reload();
  await expect(page.locator('#app')).toBeVisible({ timeout: 30_000 });
  return { email, uid: user.uid };
}
