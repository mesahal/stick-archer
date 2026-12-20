/**
 * Re-keys the server bots (functions/src/rekey.ts, docs/superpowers/specs/2026-12-20-bot-rekey-design.md).
 *
 *   npx vite-node scripts/rekey-bots.ts -- --project demo-stick-archer              dry run (default), against the emulator if FIRESTORE_EMULATOR_HOST is set
 *   npx vite-node scripts/rekey-bots.ts -- --project stick-archer-ea654             dry run against the live project (read-only)
 *   npx vite-node scripts/rekey-bots.ts -- --project stick-archer-ea654 --apply     the real run (asks you to type the project id)
 *   npx vite-node scripts/rekey-bots.ts -- --project stick-archer-ea654 --finalize  delete the old bot and social docs, after you checked the result
 *
 * Every run writes the old content of each document it would change to a JSON-lines file (--backup-dir, default
 * ./rekey-backup) BEFORE writing anything. Live runs need credentials: `gcloud auth application-default login`
 * or GOOGLE_APPLICATION_CREDENTIALS. The script never runs as part of a deploy.
 */
import { appendFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { rekey } from '../src/rekey';

const args = process.argv.slice(2).filter((a) => a !== '--');
const flag = (n: string) => args.includes(`--${n}`);
const value = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };

const project = value('project');
if (!project) { console.error('Pass --project <id>.'); process.exit(2); }
const emulator = !!process.env.FIRESTORE_EMULATOR_HOST;
const apply = flag('apply');
const finalize = flag('finalize');
if (apply && finalize) { console.error('Pick one of --apply and --finalize.'); process.exit(2); }

const db = getFirestore(initializeApp({ projectId: project }, 'rekey'));
const dir = resolve(value('backup-dir') ?? './rekey-backup');
mkdirSync(dir, { recursive: true });
const file = resolve(dir, `rekey-${project}-${new Date().toISOString().replace(/[:.]/g, '-')}.jsonl`);

if ((apply || finalize) && !emulator) {
  console.log(`This ${finalize ? 'DELETES the old bot and social documents of' : 'REWRITES live player documents in'} the project "${project}".`);
  console.log('Have point-in-time recovery or a Firestore export in place first, and run this at a quiet hour.');
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const typed = await rl.question(`Type the project id (${project}) to continue: `);
  rl.close();
  if (typed.trim() !== project) { console.error('Not confirmed. Nothing was changed.'); process.exit(1); }
}

const report = await rekey(db, {
  apply,
  finalize,
  settleMs: emulator ? 0 : 75_000,
  log: (m) => console.log(m),
  backup: (path, data) => appendFileSync(file, `${JSON.stringify({ path, data }, (_k, v) => (v && typeof v === 'object' && typeof v.toMillis === 'function' ? { _ts: v.toMillis() } : v))}\n`),
});
console.log(JSON.stringify(report, null, 2));
console.log(finalize ? 'The old documents it deleted are in the backup written by the apply run.' : apply ? `Backup of every changed document: ${file}` : `Dry run only. The documents that would change are listed in ${file}. Nothing was written.`);
