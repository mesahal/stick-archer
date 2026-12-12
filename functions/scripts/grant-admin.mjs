// Gives (or takes) the `admin` custom claim that unlocks the admin panel (site/admin.html).
//
//   node scripts/grant-admin.mjs <email> [--revoke] [--project stick-archer-ea654]
//
// Uses Application Default Credentials: run `gcloud auth application-default login` first, or point
// GOOGLE_APPLICATION_CREDENTIALS at a service-account key. For the emulator, set
// FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 and pass --project demo-stick-archer.
// The person must have signed in to the app (or the panel) with Google once, so the account exists.
// The claim reaches their token on the next refresh: sign out and in again on /admin.
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const args = process.argv.slice(2);
const email = args.find((a) => !a.startsWith('--') && a.includes('@'));
const revoke = args.includes('--revoke');
const pi = args.indexOf('--project');
const projectId = pi >= 0 ? args[pi + 1] : 'stick-archer-ea654';
if (!email) {
  console.error('usage: node scripts/grant-admin.mjs <email> [--revoke] [--project <id>]');
  process.exit(1);
}

initializeApp({ projectId });
const auth = getAuth();
const user = await auth.getUserByEmail(email);
if (!user.providerData.some((p) => p.providerId === 'google.com')) {
  console.error(`${email} has no Google sign-in linked; the admin panel only accepts Google accounts.`);
  process.exit(1);
}
await auth.setCustomUserClaims(user.uid, { ...(user.customClaims ?? {}), admin: revoke ? null : true });
if (revoke) await auth.revokeRefreshTokens(user.uid);
console.log(`${revoke ? 'Removed admin from' : 'Granted admin to'} ${email} (${user.uid}) on ${projectId}.`);
