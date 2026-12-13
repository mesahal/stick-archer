// Gives (or takes) the `admin` custom claim that unlocks the admin panel (site/admin.html).
//
//   node scripts/grant-admin.mjs <email> [--role owner|support] [--revoke] [--project stick-archer-ea654]
//
// owner (default): can do everything. support: can look players up, grant within the caps, set and clear
// cheat flags and read; cannot ban, unban, edit config or reset a device (functions/src/admin.ts).
// A person has one role: giving a new one replaces the old.
//
// Uses Application Default Credentials: run `gcloud auth application-default login` first, or point
// GOOGLE_APPLICATION_CREDENTIALS at a service-account key. For the emulator, set
// FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 and pass --project demo-stick-archer.
// The person must have signed in to the app (or the panel) with Google once, so the account exists.
// The claim reaches their token on the next refresh: sign out and in again on /admin.
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const args = process.argv.slice(2);
const email = args.find((a) => a.includes('@'));
const revoke = args.includes('--revoke');
const ri = args.indexOf('--role');
const role = ri >= 0 ? args[ri + 1] : 'owner';
const pi = args.indexOf('--project');
const projectId = pi >= 0 ? args[pi + 1] : 'stick-archer-ea654';
if (!email || !['owner', 'support'].includes(role)) {
  console.error('usage: node scripts/grant-admin.mjs <email> [--role owner|support] [--revoke] [--project <id>]');
  process.exit(1);
}

initializeApp({ projectId });
const auth = getAuth();
const user = await auth.getUserByEmail(email);
if (!user.providerData.some((p) => p.providerId === 'google.com')) {
  console.error(`${email} has no Google sign-in linked; the admin panel only accepts Google accounts.`);
  process.exit(1);
}
// owner = admin:true; support = adminRole:'support' with admin removed. Either way the other claim is cleared.
await auth.setCustomUserClaims(user.uid, { ...(user.customClaims ?? {}), admin: !revoke && role === 'owner' ? true : null, adminRole: !revoke && role === 'support' ? 'support' : null });
if (revoke) await auth.revokeRefreshTokens(user.uid);
console.log(`${revoke ? 'Removed admin access from' : `Granted the ${role} role to`} ${email} (${user.uid}) on ${projectId}.`);
