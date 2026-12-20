import type { Firestore, DocumentReference } from 'firebase-admin/firestore';
import { loadRoster, newBotId, ROSTER_DOC } from './roster';

/**
 * Re-keys the server bots: every bot gets a new random id and every stored reference to the old ids is rewritten
 * (docs/superpowers/specs/2026-12-20-bot-rekey-design.md). Pure Firestore logic, so the emulator test runs exactly the
 * code the CLI (scripts/rekey-bots.ts) runs.
 *
 * Shape of a run:
 *   plan     read-only: scan, count, list every document that would change, find references in places we did not expect
 *   apply    pause the bot jobs, pass 1 (rewrite references, copy bot docs to their new ids), flip `bots/_roster`,
 *            wait for instance caches, pass 2 (catch what changed meanwhile), verify, resume the jobs
 *   finalize delete the old `bots/{old}` and `social/{old}` documents once the owner has looked at the result
 * Every step is idempotent and the old->new map is stored in `bots/_rekey` before anything is written, so an
 * interrupted run is finished by running it again.
 */

export const REKEY_DOC = 'bots/_rekey';
export const PAUSE_DOC = 'config/bots';

/** Collections whose documents may legitimately hold a bot id. Anything else holding one stops the run. */
export const EXPECTED = new Set(['bots', 'social', 'economy', 'matches', 'invites', 'codes', 'leaderboards']);
/** Never rewritten or checked: admin-only history (design §7). */
const SKIP = new Set(['adminLog']);
/** Top-level fields that keep the old id on purpose. */
const KEEP_FIELDS: Record<string, string[]> = { bots: ['traitSeed'] };

type Json = unknown;

export interface Change { path: string; to: string; data: Json; copy: boolean; old: Json }
export interface Report {
  mode: 'plan' | 'apply' | 'finalize';
  bots: number;
  changed: number;
  byCollection: Record<string, number>;
  unexpected: { path: string }[];
  written: number;
  leftover: string[];
  flipped: boolean;
}

export interface RekeyOptions {
  apply?: boolean;
  finalize?: boolean;
  now?: number;
  /** Called with every document about to change (old content), before anything is written. */
  backup?: (path: string, data: Json) => void;
  log?: (msg: string) => void;
  newId?: () => string;
  /** Milliseconds to wait after flipping the roster so every function instance drops its cached copy (roster.ts: 60 s). */
  settleMs?: number;
}

/** Replaces old ids with new ones inside any JSON-like value: in strings (also as a part, e.g. `<id>-<day>`), and in map keys. */
export function makeRewriter(map: Record<string, string>) {
  const olds = Object.keys(map);
  const re = olds.length ? new RegExp(olds.join('|'), 'g') : null;
  let hits = 0;
  const str = (s: string) => (re ? s.replace(re, (m) => { hits++; return map[m]!; }) : s);
  const walk = (v: Json): Json => {
    if (typeof v === 'string') return str(v);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) {
      return Object.fromEntries(Object.entries(v as Record<string, Json>).map(([k, x]) => [str(k), walk(x)]));
    }
    return v; // Timestamps, numbers, booleans, null
  };
  return { rewrite: walk, str, hits: () => hits, reset: () => { hits = 0; } };
}

/** True if any old id appears in the value (strings, keys), ignoring the listed top-level fields. */
export function mentions(v: Json, olds: string[], keep: string[] = []): boolean {
  if (!olds.length) return false;
  const re = new RegExp(olds.join('|'));
  const walk = (x: Json, top: boolean): boolean => {
    if (typeof x === 'string') return re.test(x);
    if (Array.isArray(x)) return x.some((y) => walk(y, false));
    if (x && typeof x === 'object' && Object.getPrototypeOf(x) === Object.prototype) {
      return Object.entries(x as Record<string, Json>).some(([k, y]) => !(top && keep.includes(k)) && (re.test(k) || walk(y, false)));
    }
    return false;
  };
  return walk(v, true);
}

const collectionOf = (path: string) => path.split('/')[0]!;

/** Every document under the collections we may touch or must check, with its data. Streams, so memory stays flat. */
async function* allDocs(db: Firestore): AsyncGenerator<{ ref: DocumentReference; data: Json }> {
  for (const col of await db.listCollections()) {
    if (SKIP.has(col.id)) continue;
    if (col.id === 'leaderboards') {
      for (const week of await col.listDocuments()) {
        for (const sub of await week.listCollections()) for await (const d of sub.stream() as AsyncIterable<FirebaseFirestore.QueryDocumentSnapshot>) yield { ref: d.ref, data: d.data() };
      }
      continue;
    }
    for await (const d of col.stream() as AsyncIterable<FirebaseFirestore.QueryDocumentSnapshot>) yield { ref: d.ref, data: d.data() };
  }
}

export async function rekey(db: Firestore, opts: RekeyOptions = {}): Promise<Report> {
  const log = opts.log ?? (() => undefined);
  const now = opts.now ?? Date.now();
  const roster = await loadRoster(db, now);
  const stateRef = db.doc(REKEY_DOC);
  const stateSnap = await stateRef.get();
  let map: Record<string, string> = (stateSnap.get('map') as Record<string, string> | undefined) ?? {};

  if (opts.finalize) return finalize(db, map, log);

  const alreadyFlipped = roster.ids.length > 0 && roster.ids.every((id) => Object.values(map).includes(id));
  if (!alreadyFlipped) {
    // New ids are chosen once and stored first, so a rerun (or a crash) reuses them.
    const fresh = opts.newId ?? newBotId;
    const missing = roster.ids.filter((id) => !map[id]);
    const taken = new Set([...Object.values(map), ...roster.ids]);
    for (const id of missing) {
      let n = fresh();
      while (taken.has(n)) n = fresh();
      taken.add(n);
      map[id] = n;
    }
    if (opts.apply && missing.length) await stateRef.set({ map, startedAt: now, v: 1 }, { merge: true });
  }
  const olds = Object.keys(map);
  const rw = makeRewriter(map);

  const scan = async () => {
    const changes: Change[] = [];
    const unexpected: { path: string }[] = [];
    for await (const { ref, data } of allDocs(db)) {
      const col = collectionOf(ref.path);
      if (ref.path === REKEY_DOC || ref.path === ROSTER_DOC) continue;
      const keep = KEEP_FIELDS[col] ?? [];
      const pathHit = olds.some((o) => ref.path.includes(o));
      if (!pathHit && !mentions(data, olds, keep)) continue;
      if (!EXPECTED.has(col)) { unexpected.push({ path: ref.path }); continue; }
      // Rewrite the data except the fields that keep their old id; for a bot doc the old id becomes its traitSeed.
      const body = data as Record<string, Json>;
      const kept = Object.fromEntries(keep.filter((k) => k in body).map((k) => [k, body[k]]));
      const rest = Object.fromEntries(Object.entries(body).filter(([k]) => !keep.includes(k)));
      let out = { ...(rw.rewrite(rest) as Record<string, Json>), ...kept } as Record<string, Json>;
      const to = rw.str(ref.path);
      if (col === 'bots' && to !== ref.path) out = { ...out, traitSeed: (kept.traitSeed as string | undefined) ?? ref.path.split('/')[1]! };
      changes.push({ path: ref.path, to, data: out, copy: to !== ref.path, old: data });
    }
    return { changes, unexpected };
  };

  const first = await scan();
  const byCollection: Record<string, number> = {};
  for (const c of first.changes) byCollection[collectionOf(c.path)] = (byCollection[collectionOf(c.path)] ?? 0) + 1;
  const report: Report = { mode: opts.apply ? 'apply' : 'plan', bots: roster.ids.length, changed: first.changes.length, byCollection, unexpected: first.unexpected, written: 0, leftover: [], flipped: alreadyFlipped };
  log(`scan: ${first.changes.length} documents reference the ${olds.length} old ids; ${first.unexpected.length} in unexpected places`);
  if (first.unexpected.length) log(`unexpected: ${first.unexpected.map((u) => u.path).join(', ')}`);

  for (const c of first.changes) opts.backup?.(c.path, c.old);
  if (!opts.apply) return report;
  if (first.unexpected.length) throw new Error(`Refusing to apply: old bot ids found in collections that were not expected (${first.unexpected.map((u) => u.path).slice(0, 5).join(', ')}). Look at them first.`);

  await db.doc(PAUSE_DOC).set({ paused: true, pausedAt: now }, { merge: true });
  log('bot jobs paused');
  try {
    const played = (d: Json) => ((d as { wins?: number; losses?: number }).wins ?? 0) + ((d as { wins?: number; losses?: number }).losses ?? 0);
    const writeAll = async (changes: Change[]) => {
      for (const c of changes) {
        const col = collectionOf(c.path);
        if (c.copy) {
          const target = db.doc(c.to);
          const cur = await target.get();
          // Never overwrite a document that already lives at the new id: for a bot keep whichever has played more
          // (the old copy may be newer if a stale instance wrote to it), for anything else the new one wins.
          const write = !cur.exists || (col === 'bots' && played(c.data) > played(cur.data()));
          if (write) { await target.set(c.data as Record<string, Json>); report.written++; }
          // A leaderboard row left at the old id would show up as a stranger; old bot and social docs wait for finalize.
          if (col === 'leaderboards') await db.doc(c.path).delete();
        } else {
          // In place: re-read inside a transaction so a player's own write made since the scan is not lost.
          await db.runTransaction(async (tx) => {
            const ref = db.doc(c.path);
            const snap = await tx.get(ref);
            if (!snap.exists) return;
            const keep = KEEP_FIELDS[col] ?? [];
            const body = snap.data() as Record<string, Json>;
            if (!mentions(body, olds, keep)) return;
            const kept = Object.fromEntries(keep.filter((k) => k in body).map((k) => [k, body[k]]));
            const rest = Object.fromEntries(Object.entries(body).filter(([k]) => !keep.includes(k)));
            tx.set(ref, { ...(rw.rewrite(rest) as Record<string, Json>), ...kept });
            report.written++;
          });
        }
      }
    };

    await writeAll(first.changes);
    log(`pass 1 wrote ${report.written}`);

    if (!alreadyFlipped) {
      await db.doc(ROSTER_DOC).set({ v: 1, ids: roster.ids.map((id) => map[id]!), migratedAt: now }, { merge: true });
      await stateRef.set({ flippedAt: now }, { merge: true });
      report.flipped = true;
      log('roster flipped to the new ids');
    }
    if (opts.settleMs) {
      log(`waiting ${Math.round(opts.settleMs / 1000)} s for function instances to drop the old roster`);
      await new Promise((r) => setTimeout(r, opts.settleMs));
    }

    const second = await scan();
    if (second.unexpected.length) throw new Error(`After the flip, old ids turned up in unexpected places: ${second.unexpected.map((u) => u.path).join(', ')}`);
    await writeAll(second.changes);
    log(`pass 2 total written ${report.written}`);

    // Verify: nothing may mention an old id any more, except the old bot and social docs that finalize deletes.
    const third = await scan();
    report.leftover = third.changes.filter((c) => !(c.copy && ['bots', 'social'].includes(collectionOf(c.path)))).map((c) => c.path);
    if (report.leftover.length) throw new Error(`Verification failed: ${report.leftover.length} documents still hold an old id (first: ${report.leftover.slice(0, 5).join(', ')})`);
    log('verified: no document holds an old bot id except the old bot and social docs awaiting finalize');
  } finally {
    await db.doc(PAUSE_DOC).set({ paused: false, resumedAt: Date.now() }, { merge: true });
    log('bot jobs resumed');
  }
  return report;
}

async function finalize(db: Firestore, map: Record<string, string>, log: (m: string) => void): Promise<Report> {
  const olds = Object.keys(map);
  if (!olds.length) throw new Error('Nothing to finalize: no re-key has run (bots/_rekey has no map).');
  const roster = await loadRoster(db);
  if (roster.has(olds[0])) throw new Error('The roster still holds the old ids: run the apply first.');
  let deleted = 0;
  for (const old of olds) {
    for (const path of [`bots/${old}`, `social/${old}`]) {
      const ref = db.doc(path);
      if ((await ref.get()).exists) { await ref.delete(); deleted++; }
    }
  }
  await db.doc(REKEY_DOC).set({ finalizedAt: Date.now() }, { merge: true });
  log(`finalized: deleted ${deleted} old bot and social documents`);
  return { mode: 'finalize', bots: olds.length, changed: 0, byCollection: {}, unexpected: [], written: deleted, leftover: [], flipped: true };
}
