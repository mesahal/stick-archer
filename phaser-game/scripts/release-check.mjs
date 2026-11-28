#!/usr/bin/env node
/**
 * Production preflight for a Google Play release. Run by `npm run android:release` before the
 * signed bundle is built; stops with a list of problems instead of shipping a bad build.
 *
 *   node scripts/release-check.mjs            all checks
 *   node scripts/release-check.mjs --no-tests skip typecheck + tests (they ran already)
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const problems = [];
const notes = [];

// 1. Version: package.json is the one source; Gradle derives versionCode from it.
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(pkg.version);
if (!m) problems.push(`package.json version "${pkg.version}" must be plain MAJOR.MINOR.PATCH`);
else {
  const [maj, min, pat] = m.slice(1).map(Number);
  if (min > 99 || pat > 99) problems.push('minor and patch must be 0–99 (versionCode = MAJOR*10000 + MINOR*100 + PATCH)');
  if (maj < 1) problems.push(`version ${pkg.version} is pre-release; bump to 1.0.0 or higher for Play`);
  notes.push(`version ${pkg.version} → versionCode ${maj * 10000 + min * 100 + pat}`);
}

// 2. Signing: the upload key config must exist (it stays git-ignored).
const ksProps = join(root, 'android', 'keystore.properties');
if (!existsSync(ksProps)) problems.push('android/keystore.properties is missing — create the upload key first (README → Android app)');
else {
  const ks = Object.fromEntries(
    readFileSync(ksProps, 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
  );
  for (const k of ['storeFile', 'storePassword', 'keyAlias', 'keyPassword']) if (!ks[k]) problems.push(`keystore.properties has no ${k}`);
  if (ks.storeFile && !existsSync(ks.storeFile)) problems.push(`upload keystore not found at ${ks.storeFile}`);
}

// 3. Production config: real Firebase project, never the emulator, Photon set.
const envFile = join(root, '.env.local');
const env = existsSync(envFile)
  ? Object.fromEntries(readFileSync(envFile, 'utf8').split('\n').filter((l) => /^VITE_\w+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]))
  : {};
for (const k of ['VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_PROJECT_ID', 'VITE_FIREBASE_APP_ID', 'VITE_PHOTON_APP_ID', 'VITE_LOADOUT_PUBLIC_JWK'])
  if (!env[k]) problems.push(`.env.local has no ${k}`);
if (env.VITE_FIREBASE_EMULATOR) problems.push('.env.local sets VITE_FIREBASE_EMULATOR — a release must talk to the live project');
if (env.VITE_FIREBASE_PROJECT_ID?.startsWith('demo-')) problems.push(`.env.local points at the demo project ${env.VITE_FIREBASE_PROJECT_ID}`);
if (!existsSync(join(root, 'android', 'app', 'google-services.json'))) problems.push('android/app/google-services.json is missing (Google sign-in, Crashlytics, Analytics)');

// 4. Ads: testers must never get live ads (ECONOMY.md §11.7). A live AdMob ID baked into the
//    client is a red flag — live unit IDs come from the server switch, and only Google's test
//    publisher (3940256099942544) may appear in code.
const walk = (dir) => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));
for (const file of walk(join(root, 'src'))) {
  const text = readFileSync(file, 'utf8');
  for (const id of text.match(/ca-app-pub-\d{16}/g) ?? [])
    if (id !== 'ca-app-pub-3940256099942544') problems.push(`live AdMob ID ${id} in ${file.slice(root.length + 1)} — see ECONOMY.md §11.7`);
}

// 5. Typecheck + tests.
if (!process.argv.includes('--no-tests')) {
  for (const cmd of ['npm run typecheck', 'npm test']) {
    try {
      execSync(cmd, { cwd: root, stdio: 'pipe' });
      notes.push(`${cmd}: ok`);
    } catch (e) {
      problems.push(`${cmd} failed:\n${String(e.stdout ?? '').split('\n').slice(-15).join('\n')}`);
    }
  }
}

for (const n of notes) console.log(`  ✓ ${n}`);
if (problems.length) {
  console.error(`\nRelease check failed (${problems.length}):`);
  for (const p of problems) console.error(`  ✗ ${p}`);
  process.exit(1);
}
console.log('\nRelease check passed.');
