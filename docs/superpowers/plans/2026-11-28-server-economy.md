# Server-Authoritative Economy Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move every balance and economy rule from the browser save to a Firebase callable function (`eco`) with Firestore storage, testable end to end on the local emulator, while the game keeps its local mode when Firebase isn't configured.

**Architecture:** The pure rules engine in `phaser-game/src/economy/` gains a pure server entry point (`runAction` in `protocol.ts`) and a shared snapshot type (`snapshot.ts`); both are unit-tested in the game's Vitest suite. `functions/` is a thin Firestore wrapper bundled with esbuild that imports that code. On the device, an `EconomyFacade` (`remote.ts`) keeps the synchronous API: it predicts deterministic actions locally and confirms with the server; four random actions become async; offline match reports queue.

**Tech Stack:** TypeScript 5.6, Vitest 2.1, Firebase JS SDK 11 (client), firebase-functions 7 + firebase-admin 14 (server), esbuild 0.28, Firebase CLI 15 emulators (Auth, Firestore, Functions; Java 17 present).

**Spec:** `docs/superpowers/specs/2026-11-28-server-economy-design.md`

## Global Constraints

- Scope: match rewards, timed chests, chest slots, archer select/unlock/upgrade, tour select, daily deals, challenges, achievements. No friends, gifts, ads, purchases, signed loadouts.
- Offline while signed in: matches queue (max 20, every entry has a `matchId`); every other action returns `{ ok: false, reason: 'No connection' }` and changes nothing.
- Server progress starts fresh: local economy progress is never uploaded.
- Without a Firebase config the game behaves exactly as today (local economy).
- Server time and server randomness decide timers and rolls; the uid comes from the auth context, never from args.
- `economy/{uid}` is read-only for its owner and never writable by clients.
- One callable named `eco`; request `{ action, args }`, response `{ result, state }`.
- The emulator project id is `demo-stick-archer` (the `demo-` prefix means it can never touch a real project).
- Gameplay, the in-match HUD and `src/net/` are not changed, except adding a `matchId` to practice/bot results.
- Every task ends with `npm run typecheck` and `npm test` passing in `phaser-game/`.
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## File map

| File | Status | Responsibility |
|---|---|---|
| `phaser-game/src/economy/economy.ts` | modify | `claimTimedChest`; `EcoProfile` gains claim times; `MatchReward.queued` |
| `phaser-game/src/economy/snapshot.ts` | create | `EcoSnapshot` type, `freshSnapshot()`, `snapshotOf(profile)`, `applySnapshot(profile, snap)` |
| `phaser-game/src/economy/protocol.ts` | create | Action names, argument validation, pure `runAction` (the server's logic) |
| `phaser-game/src/economy/protocol.test.ts` | create | Tests for `runAction` |
| `phaser-game/src/economy/remote.ts` | create | `EcoTransport` interface, `EconomyFacade` (local or server-backed) |
| `phaser-game/src/economy/remote.test.ts` | create | Facade tests with a fake transport |
| `phaser-game/src/economy/index.ts` | modify | Export the facade as `economy` |
| `phaser-game/src/state/save.ts` | modify | Remove `claimChest`; `pendingMatches`; starting balance from `snapshot.ts` |
| `phaser-game/src/scenes/GameScene.ts` | modify | `matchId` for practice/bot |
| `phaser-game/src/scenes/ResultScene.ts`, `src/ui/chests.ts`, `src/scenes/GoalsScene.ts`, `src/ui/modals.ts`, `src/ui/shell.ts` | modify | Async random actions, notices, timed-chest claim through the facade |
| `phaser-game/src/account/*` | modify | Cloud save = preferences only; transport + emulator wiring; guest → Google transfer |
| `phaser-game/firestore.rules` | modify | Trimmed `profiles`, read-only `economy` |
| `functions/*` | create | `eco` callable, Firestore transaction, transfer tickets, emulator tests |
| `firebase.json`, `.firebaserc` | create | Emulator + deploy config |

---

### Task 1: Timed chests move into the engine

**Files:**
- Modify: `phaser-game/src/economy/economy.ts` (`EcoProfile`, `MatchReward`, new method after `selectTour`)
- Modify: `phaser-game/src/economy/economy.test.ts` (fixture + new test)
- Modify: `phaser-game/src/state/save.ts` (delete `claimChest`)
- Modify: `phaser-game/src/state/save.test.ts` (delete the claim test)
- Modify: `phaser-game/src/ui/modals.ts:164` (call the engine)

**Interfaces:**
- Produces: `Economy.claimTimedChest(kind: 'hourly' | 'twelve'): Result<{ coins: number; gems: number }>`; `EcoProfile.lastHourlyClaim`, `EcoProfile.last12hClaim`; `MatchReward.queued?: boolean`.

- [ ] **Step 1: Failing test.** In `economy.test.ts`, add `lastHourlyClaim: 0, last12hClaim: 0,` to the `prof` literal in `setup()`, and add:

```ts
describe('timed chests', () => {
  it('pay once per cooldown on the engine clock', () => {
    const { prof, eco, advance } = setup();
    expect(eco.claimTimedChest('hourly')).toEqual({ ok: true, coins: 100, gems: 0 });
    expect(prof.coins).toBe(100);
    expect(eco.claimTimedChest('hourly').ok).toBe(false);
    expect(eco.claimTimedChest('twelve')).toEqual({ ok: true, coins: 600, gems: 5 });
    advance(60 * 60 * 1000);
    expect(eco.claimTimedChest('hourly').ok).toBe(true);
  });
});
```

- [ ] **Step 2: Run it.** `npx vitest run src/economy/economy.test.ts` → FAIL (`claimTimedChest is not a function` / type error).

- [ ] **Step 3: Implement.** In `economy.ts`:
  - add `import { ECONOMY } from '../config';`
  - add to `EcoProfile`: `lastHourlyClaim: number;` and `last12hClaim: number;`
  - add to `MatchReward`: `/** Offline: the report is queued and pays on reconnect. */ queued?: boolean;`
  - add this method to `Economy` after `selectTour`:

```ts
  // ── timed chests (hourly / 12 h) ────────────────────────────────────────
  claimTimedChest(kind: 'hourly' | 'twelve'): Result<{ coins: number; gems: number }> {
    const p = this.prof;
    const now = this.now();
    const last = kind === 'hourly' ? p.lastHourlyClaim : p.last12hClaim;
    const cd = kind === 'hourly' ? ECONOMY.hourlyCooldownMs : ECONOMY.twelveCooldownMs;
    if (last + cd > now) return { ok: false, reason: 'Not ready yet' };
    const coins = kind === 'hourly' ? ECONOMY.hourlyCoins : ECONOMY.twelveCoins;
    const gems = kind === 'hourly' ? 0 : ECONOMY.twelveGems;
    p.coins += coins;
    p.gems += gems;
    if (kind === 'hourly') p.lastHourlyClaim = now;
    else p.last12hClaim = now;
    this.commit();
    return { ok: true, coins, gems };
  }
```

- [ ] **Step 4: Remove the old path.** In `save.ts`, delete `export function claimChest(...)` (keep `chestRemainingMs`, `canClaim`, `hasClaimableChest`). In `save.test.ts`, delete the `'chests pay out once per cooldown'` test and drop `claimChest`, `canClaim` and `ECONOMY` from its imports if unused. In `modals.ts`, remove `claimChest` from the `../state/save` import, add `import { economy } from '../economy';`, and replace `if (!claimChest(kind)) return;` with:

```ts
      if (!economy.claimTimedChest(kind).ok) return;
```

(Task 5 makes `economy` the facade; `Economy` already has the method, so this compiles now.)

- [ ] **Step 5: Verify.** `npm run typecheck && npm test` in `phaser-game/` → pass.

- [ ] **Step 6: Commit.**

```bash
git add phaser-game/src/economy/economy.ts phaser-game/src/economy/economy.test.ts phaser-game/src/state/save.ts phaser-game/src/state/save.test.ts phaser-game/src/ui/modals.ts
git commit -m "Move hourly and 12-hour chest claims into the economy engine

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Snapshot + pure server logic (`runAction`)

**Files:**
- Create: `phaser-game/src/economy/snapshot.ts`
- Create: `phaser-game/src/economy/protocol.ts`
- Create: `phaser-game/src/economy/protocol.test.ts`
- Modify: `phaser-game/src/state/save.ts` (`DEFAULT_PROFILE` coins/gems from `STARTING`)

**Interfaces:**
- Consumes: `Economy`, `defaultEco`, `migrateEco`, `EcoProfile`, `MatchEvent`, `Result` (economy.ts); `ARCHER_IDS`, `TOURS`, `CHEST_SLOTS` (data.ts); `levelFromTotalXp` is **not** used (level/xp travel in the snapshot).
- Produces:
  - `STARTING = { coins: 250, gems: 5 }`
  - `interface EcoSnapshot { coins; gems; level; xp; totalXp; wins; losses; character: ArcherId; rewardedMatchIds: string[]; lastHourlyClaim; last12hClaim; eco: EcoState; version: number }`
  - `freshSnapshot(): EcoSnapshot`
  - `snapshotOf(p: EcoProfile, version: number): EcoSnapshot`
  - `applySnapshot(p: EcoProfile, s: EcoSnapshot): void`
  - `type EcoAction = 'load' | 'selectArcher' | 'selectTour' | 'unlock' | 'upgrade' | 'claimTimedChest' | 'startChest' | 'buyCoinBundle' | 'buyPickCards' | 'buyGemCards' | 'refreshDeals' | 'claimChallenge' | 'claimAchievement' | 'reportMatch' | 'reportMatches' | 'openChest' | 'skipChest' | 'rerollChallenge'`
  - `interface EcoRequest { action: EcoAction; args?: unknown }`, `interface EcoResponse { result: unknown; state: EcoSnapshot }`
  - `RANDOM_ACTIONS: ReadonlySet<EcoAction>` = reportMatch, reportMatches, openChest, skipChest, rerollChallenge
  - `class ArgError extends Error`
  - `runAction(prev: EcoSnapshot | null, uid: string, req: EcoRequest, now: number, rng: () => number, linked: boolean): EcoResponse` — throws `ArgError` for an unknown action or bad args.

- [ ] **Step 1: Create `snapshot.ts`.**

```ts
import type { ArcherId } from './data';
import { defaultEco, EcoProfile, EcoState, migrateEco } from './economy';

/** New players start with these (same as the local save's defaults). */
export const STARTING = { coins: 250, gems: 5 } as const;

/** Everything the server owns for one player — `economy/{uid}` minus the timestamp. */
export interface EcoSnapshot {
  coins: number;
  gems: number;
  level: number;
  xp: number;
  totalXp: number;
  wins: number;
  losses: number;
  character: ArcherId;
  rewardedMatchIds: string[];
  lastHourlyClaim: number;
  last12hClaim: number;
  eco: EcoState;
  version: number;
}

export function freshSnapshot(): EcoSnapshot {
  return {
    coins: STARTING.coins, gems: STARTING.gems, level: 1, xp: 0, totalXp: 0, wins: 0, losses: 0,
    character: 'adventurer', rewardedMatchIds: [], lastHourlyClaim: 0, last12hClaim: 0, eco: defaultEco(), version: 0,
  };
}

export function snapshotOf(p: EcoProfile, version: number): EcoSnapshot {
  return {
    coins: p.coins, gems: p.gems, level: p.level, xp: p.xp, totalXp: p.totalXp, wins: p.wins, losses: p.losses,
    character: p.character, rewardedMatchIds: [...p.rewardedMatchIds], lastHourlyClaim: p.lastHourlyClaim,
    last12hClaim: p.last12hClaim, eco: structuredClone(p.eco), version,
  };
}

/** Overwrites the economy fields of a live profile with a server snapshot. */
export function applySnapshot(p: EcoProfile, s: EcoSnapshot) {
  p.coins = s.coins; p.gems = s.gems; p.level = s.level; p.xp = s.xp; p.totalXp = s.totalXp;
  p.wins = s.wins; p.losses = s.losses; p.character = s.character;
  p.rewardedMatchIds = [...s.rewardedMatchIds];
  p.lastHourlyClaim = s.lastHourlyClaim; p.last12hClaim = s.last12hClaim;
  p.eco = migrateEco(structuredClone(s.eco), false);
}
```

- [ ] **Step 2: Failing tests.** Create `protocol.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { makeRng } from '../util/math';
import { DAY_MS } from './economy';
import { ArgError, runAction } from './protocol';
import { freshSnapshot } from './snapshot';

const T = DAY_MS * 20_000 + 3_600_000;
const rng = () => makeRng(3);
const run = (prev: ReturnType<typeof freshSnapshot> | null, action: string, args?: unknown, now = T) =>
  runAction(prev, 'uid-1', { action: action as never, args }, now, rng(), false);

describe('runAction (server economy)', () => {
  it('load creates a fresh player', () => {
    const r = run(null, 'load');
    expect(r.state).toMatchObject({ coins: 250, gems: 5, level: 1, version: 1 });
    expect(r.state.eco.archers.adventurer.owned).toBe(true);
  });

  it('an upgrade spends coins and cards; a refusal changes nothing', () => {
    const s = run(null, 'load').state;
    s.eco.archers.adventurer.cards = 2;
    const ok = run(s, 'upgrade', { id: 'adventurer' });
    expect(ok.result).toMatchObject({ ok: true, level: 2 });
    expect(ok.state.coins).toBe(150);
    const no = run(ok.state, 'upgrade', { id: 'adventurer' });
    expect((no.result as { ok: boolean }).ok).toBe(false);
    expect(no.state.coins).toBe(150);
  });

  it('a match pays once per matchId', () => {
    const s = run(null, 'load').state;
    const ev = { mode: 'bot', won: true, matchId: 'm-1', scores: [5, 2], headshots: 1, birds: 0 };
    const a = run(s, 'reportMatch', ev);
    const b = run(a.state, 'reportMatch', ev);
    expect(a.state.coins).toBeGreaterThan(s.coins);
    expect(b.state.coins).toBe(a.state.coins);
  });

  it('reportMatches applies a queue in order and returns one reward each', () => {
    const s = run(null, 'load').state;
    const evs = [1, 2, 3].map((n) => ({ mode: 'cpu', won: true, matchId: `q-${n}`, scores: [5, 0], headshots: 0, birds: 0 }));
    const r = run(s, 'reportMatches', { events: evs });
    expect((r.result as unknown[]).length).toBe(3);
    expect(r.state.rewardedMatchIds).toEqual(['q-1', 'q-2', 'q-3']);
  });

  it('timed chests use the server clock', () => {
    const s = run(null, 'load').state;
    const a = run(s, 'claimTimedChest', { kind: 'hourly' });
    expect(a.state.lastHourlyClaim).toBe(T);
    expect((run(a.state, 'claimTimedChest', { kind: 'hourly' }, T + 1000).result as { ok: boolean }).ok).toBe(false);
  });

  it('rejects unknown actions and bad arguments', () => {
    const s = run(null, 'load').state;
    expect(() => run(s, 'giveMeGems')).toThrow(ArgError);
    expect(() => run(s, 'upgrade', { id: 'dragon' })).toThrow(ArgError);
    expect(() => run(s, 'startChest', { i: 9 })).toThrow(ArgError);
    expect(() => run(s, 'reportMatch', { mode: 'cpu', won: true, matchId: 'x', scores: [99, 0], headshots: 0, birds: 0 })).toThrow(ArgError);
    expect(() => run(s, 'reportMatch', { mode: 'cpu', won: true, scores: [5, 0], headshots: 0, birds: 0 })).toThrow(ArgError);
  });

  it('every write bumps the version', () => {
    const a = run(null, 'load').state;
    expect(run(a, 'selectTour', { i: 0 }).state.version).toBe(a.version + 1);
  });
});
```

- [ ] **Step 3: Run.** `npx vitest run src/economy/protocol.test.ts` → FAIL (module not found).

- [ ] **Step 4: Implement `protocol.ts`.**

```ts
import { ARCHER_IDS, ArcherId, CHEST_SLOTS, TOURS } from './data';
import { Economy, EcoProfile, MatchEvent } from './economy';
import { EcoSnapshot, applySnapshot, freshSnapshot, snapshotOf } from './snapshot';

export type EcoAction =
  | 'load' | 'selectArcher' | 'selectTour' | 'unlock' | 'upgrade' | 'claimTimedChest' | 'startChest'
  | 'buyCoinBundle' | 'buyPickCards' | 'buyGemCards' | 'refreshDeals' | 'claimChallenge' | 'claimAchievement'
  | 'reportMatch' | 'reportMatches' | 'openChest' | 'skipChest' | 'rerollChallenge';

export interface EcoRequest { action: EcoAction; args?: unknown }
export interface EcoResponse { result: unknown; state: EcoSnapshot }

/** Actions whose outcome depends on a roll — the device never predicts these. */
export const RANDOM_ACTIONS: ReadonlySet<EcoAction> = new Set(['reportMatch', 'reportMatches', 'openChest', 'skipChest', 'rerollChallenge']);

export class ArgError extends Error {}

const MAX_SCORE = 5;
const rec = (a: unknown) => (a && typeof a === 'object' ? (a as Record<string, unknown>) : {});
const int = (v: unknown, lo: number, hi: number, name: string) => {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < lo || v > hi) throw new ArgError(`bad ${name}`);
  return v;
};
const str = (v: unknown, max: number, name: string) => {
  if (typeof v !== 'string' || !v || v.length > max) throw new ArgError(`bad ${name}`);
  return v;
};
const archer = (v: unknown): ArcherId => {
  if (!ARCHER_IDS.includes(v as ArcherId)) throw new ArgError('bad archer');
  return v as ArcherId;
};

export function parseMatch(a: unknown): MatchEvent {
  const r = rec(a);
  if (r.mode !== 'online' && r.mode !== 'bot' && r.mode !== 'cpu') throw new ArgError('bad mode');
  if (typeof r.won !== 'boolean') throw new ArgError('bad won');
  const scores = Array.isArray(r.scores) ? r.scores : [];
  if (scores.length !== 2) throw new ArgError('bad scores');
  return {
    mode: r.mode,
    won: r.won,
    matchId: str(r.matchId, 64, 'matchId'),
    scores: [int(scores[0], 0, MAX_SCORE, 'score'), int(scores[1], 0, MAX_SCORE, 'score')],
    headshots: int(r.headshots, 0, 50, 'headshots'),
    birds: int(r.birds, 0, 50, 'birds'),
  };
}

/**
 * The server's whole economy logic, pure: previous snapshot (null = new player) + request →
 * new snapshot + the engine's result. functions/src/index.ts wraps it in a Firestore transaction.
 */
export function runAction(prev: EcoSnapshot | null, uid: string, req: EcoRequest, now: number, rng: () => number, linked: boolean): EcoResponse {
  const base = prev ?? freshSnapshot();
  const prof: EcoProfile = { ...freshSnapshot(), activeMatchId: null, localUid: uid } as EcoProfile;
  applySnapshot(prof, base);
  const eco = new Economy(() => prof, () => {}, () => now, rng);
  eco.ensureDaily();
  const a = rec(req.args);
  let result: unknown;
  switch (req.action) {
    case 'load': result = { ok: true }; break;
    case 'selectArcher': result = eco.selectArcher(archer(a.id)); break;
    case 'selectTour': result = eco.selectTour(int(a.i, 0, TOURS.length - 1, 'tour')); break;
    case 'unlock': {
      if (a.route !== 'coins' && a.route !== 'gems' && a.route !== 'cards') throw new ArgError('bad route');
      result = eco.unlock(archer(a.id), a.route);
      break;
    }
    case 'upgrade': result = eco.upgrade(archer(a.id)); break;
    case 'claimTimedChest': {
      if (a.kind !== 'hourly' && a.kind !== 'twelve') throw new ArgError('bad kind');
      result = eco.claimTimedChest(a.kind);
      break;
    }
    case 'startChest': result = eco.startChest(int(a.i, 0, CHEST_SLOTS - 1, 'slot')); break;
    case 'openChest': result = eco.openChest(int(a.i, 0, CHEST_SLOTS - 1, 'slot')); break;
    case 'skipChest': result = eco.skipChest(int(a.i, 0, CHEST_SLOTS - 1, 'slot')); break;
    case 'buyCoinBundle': result = eco.buyCoinBundle(); break;
    case 'buyPickCards': result = eco.buyPickCards(archer(a.id)); break;
    case 'buyGemCards': result = eco.buyGemCards(); break;
    case 'refreshDeals': result = eco.refreshDeals(); break;
    case 'claimChallenge': result = eco.claimChallenge(str(a.id, 40, 'challenge')); break;
    case 'rerollChallenge': result = eco.rerollChallenge(str(a.id, 40, 'challenge')); break;
    case 'claimAchievement': result = eco.claimAchievement(str(a.id, 40, 'achievement'), linked); break;
    case 'reportMatch': result = eco.reportMatch(parseMatch(a)); break;
    case 'reportMatches': {
      const evs = Array.isArray(a.events) ? a.events : null;
      if (!evs || evs.length > 20) throw new ArgError('bad events');
      result = evs.map((e) => eco.reportMatch(parseMatch(e)));
      break;
    }
    default:
      throw new ArgError(`unknown action ${String(req.action)}`);
  }
  return { result, state: snapshotOf(prof, base.version + 1) };
}
```

Check the method names against `economy.ts` before running (`claimChallenge(id)`, `rerollChallenge(id)`, `claimAchievement(id, linked)`, `buyPickCards(id)` take these arguments today). If `ensureDaily()` is already called inside an action, calling it first is harmless (it's idempotent per day).

- [ ] **Step 5: Use `STARTING` in the save.** In `save.ts`, `import { STARTING } from '../economy/snapshot';` and set `DEFAULT_PROFILE.coins: STARTING.coins, gems: STARTING.gems`.

- [ ] **Step 6: Verify.** `npx vitest run src/economy/protocol.test.ts` → PASS (7 tests); then `npm run typecheck && npm test` → pass.

- [ ] **Step 7: Commit.**

```bash
git add phaser-game/src/economy/snapshot.ts phaser-game/src/economy/protocol.ts phaser-game/src/economy/protocol.test.ts phaser-game/src/state/save.ts
git commit -m "Add the pure server economy entry point and snapshot type

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: `functions/` — the `eco` callable on the emulator

**Files:**
- Create: `firebase.json`, `.firebaserc` (repo root)
- Create: `functions/package.json`, `functions/tsconfig.json`, `functions/build.mjs`, `functions/vitest.config.ts`, `functions/.gitignore`
- Create: `functions/src/index.ts`
- Create: `functions/test/eco.emulator.test.ts`
- Modify: `phaser-game/firestore.rules`

**Interfaces:**
- Consumes: `runAction`, `ArgError`, `EcoRequest`, `EcoSnapshot` (Task 2).
- Produces: callable `eco`. Extra actions handled in `index.ts` only (Firestore-specific): `transferOut` → `{ ticket: string }`; `transferIn` with `{ ticket }` → moves `economy/{fromUid}` to `economy/{uid}`.

- [ ] **Step 1: Config files.**

`firebase.json`:

```json
{
  "functions": [{ "source": "functions", "codebase": "default", "predeploy": ["npm --prefix functions run build"] }],
  "firestore": { "rules": "phaser-game/firestore.rules" },
  "emulators": {
    "auth": { "port": 9099 },
    "firestore": { "port": 8080 },
    "functions": { "port": 5001 },
    "ui": { "enabled": false },
    "singleProjectMode": true
  }
}
```

`.firebaserc`: `{ "projects": { "default": "demo-stick-archer" } }`

`functions/.gitignore`: `node_modules/` and `lib/`.

`functions/package.json`:

```json
{
  "name": "stick-archer-functions",
  "private": true,
  "type": "module",
  "main": "lib/index.js",
  "engines": { "node": "22" },
  "scripts": {
    "build": "node build.mjs",
    "typecheck": "tsc --noEmit",
    "test:emulator": "npm run build && cd .. && firebase emulators:exec --only auth,firestore,functions --project demo-stick-archer \"npm --prefix functions exec vitest run\""
  },
  "dependencies": { "firebase-admin": "14.5.1", "firebase-functions": "7.4.0" },
  "devDependencies": { "esbuild": "0.28.2", "firebase": "11.0.2", "typescript": "5.6.3", "vitest": "2.1.8" }
}
```

(Use the `firebase` version already in `phaser-game/package.json` if it differs.)

`functions/build.mjs`:

```js
import { build } from 'esbuild';
await build({
  entryPoints: ['src/index.ts'],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  outfile: 'lib/index.js',
  external: ['firebase-admin', 'firebase-functions'],
  logLevel: 'info',
});
```

`functions/tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2022", "module": "ESNext", "moduleResolution": "Bundler", "strict": true,
    "noEmit": true, "skipLibCheck": true, "lib": ["ES2022"], "types": ["node"]
  },
  "include": ["src", "test", "../phaser-game/src/economy/*.ts", "../phaser-game/src/util/math.ts", "../phaser-game/src/config.ts"],
  "exclude": ["../phaser-game/src/economy/*.test.ts", "../phaser-game/src/economy/index.ts", "../phaser-game/src/economy/remote.ts"]
}
```

Add `"@types/node": "22.10.2"` to devDependencies if `types: ["node"]` can't resolve.

`functions/vitest.config.ts`:

```ts
import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['test/**/*.test.ts'], testTimeout: 20_000 } });
```

- [ ] **Step 2: Rules.** Replace `phaser-game/firestore.rules` with:

```
rules_version = '2';

// profiles/{uid}: preferences only (cloud save). economy/{uid}: written only by the `eco`
// Cloud Function (Admin SDK) — clients can read their own and never write it.
// Deploy: firebase deploy --only firestore:rules
service cloud.firestore {
  match /databases/{database}/documents {
    match /profiles/{uid} {
      allow read, delete: if request.auth != null && request.auth.uid == uid;
      allow create, update: if request.auth != null && request.auth.uid == uid && validPrefs(request.resource.data);
    }
    match /economy/{uid} {
      allow read: if request.auth != null && request.auth.uid == uid;
      allow write: if false;
    }
    match /transfers/{id} {
      allow read, write: if false;
    }

    function validPrefs(d) {
      return d.keys().hasOnly(['difficulty', 'displayName', 'prefsAt', 'updatedAt'])
        && d.difficulty in ['easy', 'normal', 'hard']
        && d.displayName is string && d.displayName.size() <= 24
        && d.prefsAt is number
        && d.updatedAt == request.time;
    }
  }
}
```

- [ ] **Step 3: The function.** `functions/src/index.ts`:

```ts
import { randomInt, randomUUID } from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { ArgError, EcoRequest, runAction } from '../../phaser-game/src/economy/protocol';
import type { EcoSnapshot } from '../../phaser-game/src/economy/snapshot';

initializeApp();
const db = getFirestore();
const rng = () => randomInt(0, 2 ** 32) / 2 ** 32;
const TICKET_MS = 5 * 60_000;

export const eco = onCall({ region: 'us-central1', enforceAppCheck: false }, async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in first');
  const linked = request.auth?.token.firebase?.sign_in_provider === 'google.com';
  const req = (request.data ?? {}) as EcoRequest & { action: string };
  const ref = db.doc(`economy/${uid}`);

  if (req.action === 'transferOut') {
    const ticket = randomUUID();
    await db.doc(`transfers/${ticket}`).set({ from: uid, expiresAt: Date.now() + TICKET_MS });
    return { result: { ok: true, ticket }, state: null };
  }
  if (req.action === 'transferIn') {
    const ticket = typeof (req.args as { ticket?: unknown })?.ticket === 'string' ? (req.args as { ticket: string }).ticket : '';
    if (!ticket) throw new HttpsError('invalid-argument', 'bad ticket');
    return db.runTransaction(async (tx) => {
      const tRef = db.doc(`transfers/${ticket}`);
      const t = await tx.get(tRef);
      if (!t.exists || (t.get('expiresAt') as number) < Date.now()) throw new HttpsError('failed-precondition', 'Ticket expired');
      const from = t.get('from') as string;
      const src = await tx.get(db.doc(`economy/${from}`));
      const state = (src.exists ? src.data() : null) as EcoSnapshot | null;
      if (state) {
        tx.set(ref, { ...state, updatedAt: FieldValue.serverTimestamp() });
        tx.delete(src.ref);
      }
      tx.delete(tRef);
      return { result: { ok: true }, state: state ?? runAction(null, uid, { action: 'load' }, Date.now(), rng, linked).state };
    });
  }

  try {
    return await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const prev = snap.exists ? (snap.data() as EcoSnapshot) : null;
      const out = runAction(prev, uid, req, Date.now(), rng, linked);
      tx.set(ref, { ...out.state, updatedAt: FieldValue.serverTimestamp() });
      return out;
    });
  } catch (e) {
    if (e instanceof ArgError) throw new HttpsError('invalid-argument', e.message);
    throw e;
  }
});
```

The `updatedAt` Timestamp must not leak into the client's `EcoSnapshot`: `out.state` is returned (built by `snapshotOf`), not the stored doc, so it doesn't. When reading `prev`, `runAction` → `applySnapshot` only copies known fields, so the extra `updatedAt` is ignored.

- [ ] **Step 4: Install and build.**

```bash
cd functions && npm install && npm run typecheck && npm run build
```

Expected: no type errors; `lib/index.js` written. If esbuild reports a DOM or Phaser import, the shared files grew a browser dependency. Fix the import, don't add externals.

- [ ] **Step 5: Emulator test.** `functions/test/eco.emulator.test.ts`:

```ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteApp, initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { connectFirestoreEmulator, doc, getFirestore, setDoc } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';

const app = initializeApp({ apiKey: 'demo-key', projectId: 'demo-stick-archer', appId: 'demo-app', authDomain: 'demo-stick-archer.firebaseapp.com' });
const auth = getAuth(app);
const fns = getFunctions(app, 'us-central1');
const db = getFirestore(app);
connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
connectFunctionsEmulator(fns, '127.0.0.1', 5001);
connectFirestoreEmulator(db, '127.0.0.1', 8080);
const eco = httpsCallable(fns, 'eco');
const call = async (action: string, args?: unknown) => (await eco({ action, args })).data as { result: any; state: any };

describe('eco callable (emulator)', () => {
  beforeAll(async () => {
    await signInAnonymously(auth);
  });
  afterAll(async () => {
    await deleteApp(app);
  });

  it('load creates a fresh player', async () => {
    const r = await call('load');
    expect(r.state).toMatchObject({ coins: 250, gems: 5, level: 1 });
  });

  it('a match pays once per matchId', async () => {
    const ev = { mode: 'bot', won: true, matchId: 'emu-1', scores: [5, 1], headshots: 0, birds: 0 };
    const a = await call('reportMatch', ev);
    const b = await call('reportMatch', ev);
    expect(a.state.coins).toBeGreaterThan(250);
    expect(b.state.coins).toBe(a.state.coins);
  });

  it('a refused action leaves the balance as it was', async () => {
    const before = (await call('load')).state.coins;
    const r = await call('upgrade', { id: 'phoenix' }); // not owned
    expect(r.result.ok).toBe(false);
    expect(r.state.coins).toBe(before);
  });

  it('rejects bad arguments and unknown actions', async () => {
    await expect(call('upgrade', { id: 'dragon' })).rejects.toMatchObject({ code: 'functions/invalid-argument' });
    await expect(call('giveMeGems')).rejects.toMatchObject({ code: 'functions/invalid-argument' });
  });

  it('clients cannot write their economy document', async () => {
    await expect(setDoc(doc(db, 'economy', auth.currentUser!.uid), { coins: 999999 })).rejects.toMatchObject({ code: 'permission-denied' });
  });

  it('a transfer ticket moves progress to a new account', async () => {
    const mine = (await call('load')).state.coins;
    const { result } = await call('transferOut');
    await auth.signOut();
    await signInAnonymously(auth); // a different uid
    const r = await call('transferIn', { ticket: result.ticket });
    expect(r.state.coins).toBe(mine);
  });
});
```

- [ ] **Step 6: Run on the emulator.** From the repo root: `npm --prefix functions run test:emulator`. Expected: emulators start, 6 tests PASS, emulators stop. Java 17 is installed; if the CLI asks to download emulator jars, allow it (one-time, from Google).

- [ ] **Step 7: Commit.**

```bash
git add firebase.json .firebaserc functions/package.json functions/package-lock.json functions/tsconfig.json functions/build.mjs functions/vitest.config.ts functions/.gitignore functions/src functions/test phaser-game/firestore.rules
git commit -m "Add the eco Cloud Function with emulator tests

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: `EconomyFacade` (device side)

**Files:**
- Create: `phaser-game/src/economy/remote.ts`
- Create: `phaser-game/src/economy/remote.test.ts`
- Modify: `phaser-game/src/economy/index.ts`
- Modify: `phaser-game/src/state/save.ts` (`pendingMatches` field)

**Interfaces:**
- Consumes: `Economy`, `EcoProfile`, `MatchEvent`, `MatchReward`, `ChestContents`, `Result`, `ChallengeState` (economy.ts); `applySnapshot`, `EcoSnapshot` (snapshot.ts); `EcoRequest`, `EcoResponse` (protocol.ts).
- Produces:
  - `interface EcoTransport { call(req: EcoRequest): Promise<EcoResponse> }`
  - `class EconomyFacade` with:
    - constructor `(profile: () => EcoProfile & { pendingMatches: MatchEvent[] }, commit: () => void, now: () => number)`
    - remote control: `setRemote(t: EcoTransport | null, uid: string | null)`, `load(): Promise<void>`, `flushQueue(): Promise<void>`, `onNotice(fn: (msg: string) => void): () => void`, `get serverMode(): boolean`
    - reads: `archer`, `nextCardGoal`, `upgradeCost`, `canUpgrade`, `unlockedTours`, `tourIndex`, `tour`, `chestRemainingMs`, `chestState`, `skipCost`, `ensureDaily`, `gemDeal`, `challengeDef`, `achievementValue`, `pendingCounts`
    - deterministic actions (sync, return `Result`): `selectArcher`, `selectTour`, `unlock`, `upgrade`, `claimTimedChest`, `startChest`, `buyCoinBundle`, `buyPickCards`, `buyGemCards`, `refreshDeals`, `claimChallenge`, `claimAchievement`
    - random actions (async): `reportMatch(ev): Promise<MatchReward>`, `openChest(i): Promise<Result<{ contents: ChestContents }>>`, `skipChest(i)`, `rerollChallenge(id): Promise<Result>`
  - `const OFFLINE = 'No connection'`

- [ ] **Step 1: `pendingMatches` in the save.** In `save.ts`, add `/** Offline match reports waiting for the server (max 20). */ pendingMatches: MatchEvent[];` to `Profile` (import type `MatchEvent` from `../economy/economy`), and `pendingMatches: []` to `DEFAULT_PROFILE`, `resetProgress` and `resetToFreshGuest`.

- [ ] **Step 2: Failing tests.** `remote.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { makeRng } from '../util/math';
import { DAY_MS, defaultEco, EcoProfile, MatchEvent } from './economy';
import { OFFLINE, EconomyFacade, EcoTransport } from './remote';
import { runAction, EcoRequest } from './protocol';
import { EcoSnapshot } from './snapshot';

const T = DAY_MS * 20_000 + 3_600_000;

function setup() {
  const prof = {
    coins: 250, gems: 5, level: 1, xp: 0, totalXp: 0, wins: 0, losses: 0, character: 'adventurer',
    rewardedMatchIds: [], activeMatchId: null, localUid: 'local', eco: defaultEco(),
    lastHourlyClaim: 0, last12hClaim: 0, pendingMatches: [] as MatchEvent[],
  } as EcoProfile & { pendingMatches: MatchEvent[] };
  const facade = new EconomyFacade(() => prof, () => {}, () => T);
  /** A server that runs the real logic on its own copy. */
  let server: EcoSnapshot | null = null;
  const transport = {
    offline: false,
    calls: [] as EcoRequest[],
    async call(req: EcoRequest) {
      this.calls.push(req);
      if (this.offline) throw new Error('unavailable');
      const out = runAction(server, 'uid-1', req, T, makeRng(1), false);
      server = out.state;
      return out;
    },
  };
  return { prof, facade, transport, server: () => server! };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('EconomyFacade', () => {
  it('without a remote it is the local economy', async () => {
    const { prof, facade } = setup();
    expect(facade.claimTimedChest('hourly').ok).toBe(true);
    expect(prof.coins).toBe(350);
    expect(facade.serverMode).toBe(false);
  });

  it('load replaces local progress with the server (fresh start)', async () => {
    const { prof, facade, transport } = setup();
    prof.coins = 99999;
    facade.setRemote(transport as EcoTransport, 'uid-1');
    await facade.load();
    expect(prof.coins).toBe(250);
  });

  it('deterministic actions apply instantly and are confirmed by the server', async () => {
    const { prof, facade, transport, server } = setup();
    facade.setRemote(transport as EcoTransport, 'uid-1');
    await facade.load();
    expect(facade.claimTimedChest('hourly').ok).toBe(true);
    expect(prof.coins).toBe(350); // predicted
    await tick();
    expect(server().coins).toBe(350); // confirmed
  });

  it('a server refusal rolls back and raises a notice', async () => {
    const { prof, facade, transport } = setup();
    facade.setRemote(transport as EcoTransport, 'uid-1');
    await facade.load();
    const notes: string[] = [];
    facade.onNotice((m) => notes.push(m));
    prof.lastHourlyClaim = -1e12; // tampered cache: device thinks the chest is ready
    prof.coins = 250;
    transport.call = async function (req) { // the server already paid it
      return { result: { ok: false, reason: 'Not ready yet' }, state: { ...runAction(null, 'uid-1', { action: 'load' }, T, makeRng(1), false).state, coins: 250 } };
    };
    facade.claimTimedChest('hourly');
    await tick();
    expect(prof.coins).toBe(250);
    expect(notes).toEqual(['Not ready yet']);
  });

  it('random actions wait for the server', async () => {
    const { facade, transport } = setup();
    facade.setRemote(transport as EcoTransport, 'uid-1');
    await facade.load();
    const r = await facade.reportMatch({ mode: 'bot', won: true, matchId: 'm1', scores: [5, 0], headshots: 0, birds: 0 });
    expect(r.coins).toBeGreaterThan(0);
    expect(transport.calls.at(-1)?.action).toBe('reportMatch');
  });

  it('offline: matches queue, spending is refused, the queue flushes on reconnect', async () => {
    const { prof, facade, transport } = setup();
    facade.setRemote(transport as EcoTransport, 'uid-1');
    await facade.load();
    transport.offline = true;
    const r = await facade.reportMatch({ mode: 'cpu', won: true, matchId: 'q1', scores: [5, 0], headshots: 0, birds: 0 });
    expect(r.queued).toBe(true);
    expect(prof.pendingMatches.length).toBe(1);
    const before = prof.coins;
    expect(facade.claimTimedChest('hourly')).toEqual({ ok: false, reason: OFFLINE });
    expect(prof.coins).toBe(before);
    transport.offline = false;
    await facade.flushQueue();
    expect(prof.pendingMatches.length).toBe(0);
    expect(prof.rewardedMatchIds).toContain('q1');
  });
});
```

- [ ] **Step 3: Run.** `npx vitest run src/economy/remote.test.ts` → FAIL (module not found).

- [ ] **Step 4: Implement `remote.ts`.**

```ts
import { ChestContents, Economy, EcoProfile, MatchEvent, MatchReward, Result } from './economy';
import type { ArcherId } from './data';
import type { EcoRequest, EcoResponse } from './protocol';
import { applySnapshot } from './snapshot';

export const OFFLINE = 'No connection';
const TIMEOUT_MS = 8_000;
const MAX_QUEUE = 20;

export interface EcoTransport {
  call(req: EcoRequest): Promise<EcoResponse>;
}

type Prof = EcoProfile & { pendingMatches: MatchEvent[] };
const NO_REWARD: MatchReward = { coins: 0, xp: 0, gems: 0, levelsGained: 0, levelUpCoins: 0, chest: null, chestSlotsFull: false, capped: false, completed: [], newTour: null };

/**
 * The game's economy API (docs/superpowers/specs/2026-11-28-server-economy-design.md §4).
 * No remote → the local engine, exactly as before. With a remote → deterministic actions are
 * predicted locally and confirmed by the server; random ones wait for it; offline matches queue.
 */
export class EconomyFacade {
  private remote: EcoTransport | null = null;
  private uid: string | null = null;
  private down = false;
  private notices = new Set<(msg: string) => void>();
  private readonly engine: Economy;

  constructor(private readonly p: () => Prof, private readonly commit: () => void, now: () => number) {
    // Daily rotations are seeded by player id: use the server uid when signed in so both sides agree.
    const view = () => (this.uid ? new Proxy(this.p(), { get: (t, k) => (k === 'localUid' ? this.uid : Reflect.get(t, k)) }) : this.p());
    this.engine = new Economy(view as () => EcoProfile, commit, now);
  }

  get serverMode() {
    return this.remote !== null;
  }

  setRemote(t: EcoTransport | null, uid: string | null) {
    this.remote = t;
    this.uid = t ? uid : null;
    this.down = false;
  }

  onNotice(fn: (msg: string) => void) {
    this.notices.add(fn);
    return () => this.notices.delete(fn);
  }

  async load() {
    if (!this.remote) return;
    const r = await this.send({ action: 'load' });
    if (r) await this.flushQueue();
  }

  async flushQueue() {
    const q = this.p().pendingMatches;
    if (!this.remote || !q.length) return;
    const r = await this.send({ action: 'reportMatches', args: { events: q.slice(0, MAX_QUEUE) } });
    if (r) {
      this.p().pendingMatches = q.slice(MAX_QUEUE);
      this.commit();
    }
  }

  // ── reads ───────────────────────────────────────────────────────────────
  archer(id: ArcherId) { return this.engine.archer(id); }
  nextCardGoal(id: ArcherId) { return this.engine.nextCardGoal(id); }
  upgradeCost(id: ArcherId) { return this.engine.upgradeCost(id); }
  canUpgrade(id: ArcherId) { return this.engine.canUpgrade(id); }
  unlockedTours(level?: number) { return this.engine.unlockedTours(level); }
  get tourIndex() { return this.engine.tourIndex; }
  get tour() { return this.engine.tour; }
  chestRemainingMs(i: number) { return this.engine.chestRemainingMs(i); }
  chestState(i: number) { return this.engine.chestState(i); }
  skipCost(i: number) { return this.engine.skipCost(i); }
  ensureDaily() { this.engine.ensureDaily(); }
  gemDeal() { return this.engine.gemDeal(); }
  challengeDef(id: string) { return this.engine.challengeDef(id); }
  achievementValue(...a: Parameters<Economy['achievementValue']>) { return this.engine.achievementValue(...a); }
  pendingCounts(linked?: boolean) { return this.engine.pendingCounts(linked); }

  // ── deterministic actions: predict, then confirm ────────────────────────
  selectArcher(id: ArcherId) { return this.det(() => this.engine.selectArcher(id), { action: 'selectArcher', args: { id } }); }
  selectTour(i: number) { return this.det(() => this.engine.selectTour(i), { action: 'selectTour', args: { i } }); }
  unlock(id: ArcherId, route: 'coins' | 'gems' | 'cards') { return this.det(() => this.engine.unlock(id, route), { action: 'unlock', args: { id, route } }); }
  upgrade(id: ArcherId) { return this.det(() => this.engine.upgrade(id), { action: 'upgrade', args: { id } }); }
  claimTimedChest(kind: 'hourly' | 'twelve') { return this.det(() => this.engine.claimTimedChest(kind), { action: 'claimTimedChest', args: { kind } }); }
  startChest(i: number) { return this.det(() => this.engine.startChest(i), { action: 'startChest', args: { i } }); }
  buyCoinBundle() { return this.det(() => this.engine.buyCoinBundle(), { action: 'buyCoinBundle' }); }
  buyPickCards(id: ArcherId) { return this.det(() => this.engine.buyPickCards(id), { action: 'buyPickCards', args: { id } }); }
  buyGemCards() { return this.det(() => this.engine.buyGemCards(), { action: 'buyGemCards' }); }
  refreshDeals() { return this.det(() => this.engine.refreshDeals(), { action: 'refreshDeals' }); }
  claimChallenge(id: string) { return this.det(() => this.engine.claimChallenge(id), { action: 'claimChallenge', args: { id } }); }
  claimAchievement(id: string, linked = false) { return this.det(() => this.engine.claimAchievement(id, linked), { action: 'claimAchievement', args: { id } }); }

  // ── random actions: the server decides ──────────────────────────────────
  async reportMatch(ev: MatchEvent): Promise<MatchReward> {
    if (!this.remote) return this.engine.reportMatch(ev);
    const r = await this.send({ action: 'reportMatch', args: ev });
    if (r) return r as MatchReward;
    const p = this.p();
    if (ev.matchId && !p.pendingMatches.some((m) => m.matchId === ev.matchId)) {
      p.pendingMatches = [...p.pendingMatches, ev].slice(-MAX_QUEUE);
      this.commit();
    }
    return { ...NO_REWARD, queued: true };
  }
  openChest(i: number) { return this.rnd(() => this.engine.openChest(i), { action: 'openChest', args: { i } }); }
  skipChest(i: number) { return this.rnd(() => this.engine.skipChest(i), { action: 'skipChest', args: { i } }); }
  rerollChallenge(id: string) { return this.rnd(() => this.engine.rerollChallenge(id), { action: 'rerollChallenge', args: { id } }); }

  // ── internals ───────────────────────────────────────────────────────────
  private det<T extends Result>(local: () => T, req: EcoRequest): T {
    if (!this.remote) return local();
    if (this.down) return { ok: false, reason: OFFLINE } as T;
    const predicted = local();
    if (predicted.ok) {
      void this.send(req).then((r) => {
        const res = r as Result | null;
        if (res && !res.ok) this.notify(res.reason);
      });
    }
    return predicted;
  }

  private async rnd<T extends Result>(local: () => T, req: EcoRequest): Promise<T> {
    if (!this.remote) return local();
    if (this.down) return { ok: false, reason: OFFLINE } as T;
    const r = await this.send(req);
    return (r ?? { ok: false, reason: OFFLINE }) as T;
  }

  /** Calls the server and applies its state. null = no connection (state untouched). */
  private async send(req: EcoRequest): Promise<unknown | null> {
    const t = this.remote;
    if (!t) return null;
    try {
      const res = await Promise.race([
        t.call(req),
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), TIMEOUT_MS)),
      ]);
      if (this.remote !== t) return null; // signed out meanwhile
      this.down = false;
      applySnapshot(this.p(), res.state);
      this.commit();
      return res.result;
    } catch {
      this.down = true;
      return null;
    }
  }

  private notify(msg: string) {
    this.notices.forEach((fn) => fn(msg));
  }
}
```

Notes for the implementer:
- `this.down` is set by a failed call and cleared by the next success. `load()` and `flushQueue()` always try, so they're the reconnect path (Task 6 calls them on the browser's `online` event).
- In the refusal test, the server answer restores coins to 250 through `applySnapshot`; the notice carries the server's reason.

- [ ] **Step 5: Swap the export.** `src/economy/index.ts`:

```ts
import { commitProfile, nowMs, profile } from '../state/save';
import type { EcoProfile, MatchEvent } from './economy';
import { EconomyFacade } from './remote';

/** The game's economy: local, or server-backed once signed in (account.ts calls setRemote). */
export const economy = new EconomyFacade(() => profile as unknown as EcoProfile & { pendingMatches: MatchEvent[] }, commitProfile, nowMs);
export type { ChestContents, MatchEvent, MatchReward } from './economy';
```

- [ ] **Step 6: Verify.** `npx vitest run src/economy/remote.test.ts` → PASS (6). `npm run typecheck` will now fail at the four async call sites (`reportMatch`, `openChest`, `skipChest`, `rerollChallenge` return promises). That's expected and fixed in Task 5. Commit Tasks 4 and 5 together.

---

### Task 5: Async call sites, notices, match IDs

**Files:**
- Modify: `phaser-game/src/scenes/ResultScene.ts` (`settle`, `create`, `rewardsStrip`)
- Modify: `phaser-game/src/ui/chests.ts` (`onChestSlot`, `chestInfo` skip)
- Modify: `phaser-game/src/scenes/GoalsScene.ts` (SWAP)
- Modify: `phaser-game/src/ui/shell.ts` (notice → toast)
- Modify: `phaser-game/src/scenes/GameScene.ts` (`finishMatch` match id)

**Interfaces:**
- Consumes: `economy.reportMatch/openChest/skipChest/rerollChallenge` (Promise), `economy.onNotice`, `MatchReward.queued`.

- [ ] **Step 1: Match IDs.** In `GameScene.finishMatch`, change `matchId: r.matchId,` in the `result` literal to:

```ts
      matchId: r.matchId ?? (this.mode === 'online' ? undefined : crypto.randomUUID()),
```

- [ ] **Step 2: Result screen.** In `ResultScene`:
  - `settle` returns `Promise<MatchReward | null>`: `return economy.reportMatch({...})` stays as is (now a promise); the abandon branch returns `Promise.resolve(null)`.
  - In `create`, replace `const rewards = this.settle(r);` and the later `this.rewardsStrip(rewards);` with:

```ts
    const strip = this.add.text(GAME_W / 2, 680, '…', gameLabel(48, CSS.tertiary)).setOrigin(0.5);
    void this.settle(r).then((rewards) => {
      if (!this.sys.isActive()) return;
      strip.destroy();
      this.rewardsStrip(rewards);
    });
```

  - In `rewardsStrip`, change the no-rewards text to:

```ts
      strip.add(this.add.text(0, -2, rewards?.queued ? "Rewards when you're back online" : 'No rewards', gameLabel(rewards?.queued ? 32 : 40, CSS.tertiary)).setOrigin(0.5));
```

    and the condition `if (!rewards)` to `if (!rewards || rewards.queued)`.
  - Search `ResultScene.ts` for other uses of the `rewards` variable from `create` (e.g. the economy notes or the rematch gating) and move them inside the `.then` callback.

- [ ] **Step 3: Chests.** In `ui/chests.ts` `onChestSlot`, replace the `ready` branch body with:

```ts
    const tier = profile.eco.chests[i]!.tier; // read before opening empties the slot
    void economy.openChest(i).then((r) => {
      if (r.ok) showChestReveal(scene, tier, r.contents, refresh);
      else toast(scene, r.reason, CSS.danger);
    });
    return;
```

In `chestInfo`, replace the OPEN NOW callback body with:

```ts
      void economy.skipChest(i).then((r) => {
        if (!r.ok) return toast(scene, r.reason, CSS.danger);
        revealing = true;
        m.close();
        showChestReveal(scene, slot.tier, r.contents, refresh);
      });
```

Add `CSS` to the theme import if it's missing.

- [ ] **Step 4: Goals SWAP.** In `GoalsScene.challengeRow`, replace the SWAP callback body with:

```ts
        void economy.rerollChallenge(c.id).then((r) => {
          if (!r.ok) return toast(this, r.reason, CSS.danger);
          Sfx.click();
          this.scene.restart({ tab: 0 });
        });
```

- [ ] **Step 5: Notices.** In `ui/shell.ts` `buildShell`, after `showQueuedToast(scene);`:

```ts
  const offNotice = economy.onNotice((msg) => toast(scene, msg, CSS.danger));
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, offNotice);
```

Import `toast` from `./widgets` (it's already importing from there).

- [ ] **Step 6: Verify.** `npm run typecheck && npm test` → pass. Browser (no Firebase config, the default): play a practice match on `?profile=srv-local`. The result strip shows "…" for a moment, then the reward. Open a chest and swap a challenge; both still work. This confirms local mode is unchanged.

- [ ] **Step 7: Commit (Tasks 4 + 5).**

```bash
git add phaser-game/src/economy/remote.ts phaser-game/src/economy/remote.test.ts phaser-game/src/economy/index.ts phaser-game/src/state/save.ts phaser-game/src/scenes/ResultScene.ts phaser-game/src/ui/chests.ts phaser-game/src/scenes/GoalsScene.ts phaser-game/src/ui/shell.ts phaser-game/src/scenes/GameScene.ts
git commit -m "Route the economy through a facade that can be server-backed

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Account wiring — preferences-only cloud save, transport, transfer

**Files:**
- Modify: `phaser-game/src/account/merge.ts`, `merge.test.ts`
- Modify: `phaser-game/src/account/backend.ts`, `firebaseBackend.ts`, `account.ts`, `account.test.ts`
- Create: `phaser-game/.env.emulator`
- Modify: `phaser-game/.env.example` (document `VITE_FIREBASE_EMULATOR`)

**Interfaces:**
- Consumes: `economy.setRemote`, `economy.load`, `economy.flushQueue` (Task 4), `EcoTransport`.
- Produces:
  - `CloudProfile = { difficulty: Difficulty; displayName: string; prefsAt: number }`
  - `AccountBackend.ecoTransport(): EcoTransport`
  - `Account` attaches the economy on sign-in and detaches it on sign-out. On a conflict with keep = 'device', it moves the guest's economy with a transfer ticket.

- [ ] **Step 1: Merge = preferences only.** Rewrite `merge.ts` exports:

```ts
export interface CloudProfile {
  difficulty: Difficulty;
  displayName: string;
  /** Local clock of the last preference change, for last-writer-wins. */
  prefsAt: number;
}

export function toCloud(p: Profile, prefsAt: number): CloudProfile {
  return { difficulty: p.difficulty, displayName: p.displayName, prefsAt };
}

export function applyCloud(p: Profile, c: CloudProfile) {
  p.difficulty = c.difficulty;
  p.displayName = c.displayName || p.displayName;
}

/** No cloud → upload; no base → the account wins (A1); else the newer preferences win. */
export function merge3(cloud: CloudProfile | null, local: CloudProfile, base: CloudProfile | null): CloudProfile {
  if (!cloud) return { ...local };
  if (!base) return { ...cloud };
  return local.prefsAt > cloud.prefsAt ? { ...local } : { ...cloud };
}

export function isPlausible(c: CloudProfile): boolean {
  return ['easy', 'normal', 'hard'].includes(c.difficulty) && c.displayName.length <= 24 && Number.isFinite(c.prefsAt);
}
```

Remove the now-unused imports (`CharacterId`, `levelFromTotalXp`). In `account.ts` `prefs()`, drop `profile.character` (the selected archer is server state now): `return \`${profile.difficulty}|${profile.displayName}\`;`.

Replace `merge.test.ts`'s `cloud save merge` block (keep the `level from lifetime XP` block) with:

```ts
const base: CloudProfile = { difficulty: 'normal', displayName: 'Archer1', prefsAt: 10 };

describe('cloud save merge (preferences only)', () => {
  it('first sync uploads this device', () => {
    expect(merge3(null, base, null)).toEqual(base);
  });
  it('an account this device never synced with wins (A1 default)', () => {
    expect(merge3({ ...base, displayName: 'Acct' }, { ...base, displayName: 'Dev', prefsAt: 99 }, null).displayName).toBe('Acct');
  });
  it('the newer preference change wins', () => {
    const device = { ...base, difficulty: 'hard' as const, prefsAt: 50 };
    expect(merge3({ ...base, prefsAt: 40 }, device, base).difficulty).toBe('hard');
    expect(merge3({ ...base, prefsAt: 60 }, device, base).difficulty).toBe('normal');
  });
});
```

- [ ] **Step 2: Backend transport + emulator.** In `backend.ts`, add `import type { EcoTransport } from '../economy/remote';` and to `AccountBackend`:

```ts
  /** Calls the `eco` Cloud Function as the signed-in user. */
  ecoTransport(): EcoTransport;
```

In `firebaseBackend.ts`:

```ts
import { connectAuthEmulator } from 'firebase/auth';
import { connectFirestoreEmulator } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import type { EcoRequest, EcoResponse } from '../economy/protocol';
```

After `const google = new GoogleAuthProvider();`:

```ts
  const functions = getFunctions(app, 'us-central1');
  if (cfg.emulator) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
    connectFunctionsEmulator(functions, '127.0.0.1', 5001);
  }
  const ecoFn = httpsCallable<EcoRequest, EcoResponse>(functions, 'eco', { timeout: 8_000 });
```

Add `emulator?: boolean` to `FirebaseWebConfig`, and to the returned object:

```ts
    ecoTransport() {
      return { call: async (req) => (await ecoFn(req)).data };
    },
```

In `account.ts` `firebaseConfig()`, return `emulator: env.VITE_FIREBASE_EMULATOR === '1'` too.

- [ ] **Step 3: Attach the economy.** In `account.ts`:
  - `import { economy } from '../economy';`
  - in `onUser(u)`: when `u` is null call `economy.setRemote(null, null)`; otherwise, before `void this.sync();`:

```ts
    economy.setRemote(this.backend!.ecoTransport(), u.uid);
    void economy.load();
```

  - in `attach`, extend the `online` listener: `window.addEventListener('online', () => { void economy.load(); if (this.state.pending) this.schedule(0); });`
  - `resolveConflict(pending, keep)`: when `keep === 'device'`, before `signInPending`, get a ticket; after the uid switch, redeem it:

```ts
  async resolveConflict(pending: unknown, keep: 'account' | 'device') {
    if (!this.backend) return;
    const local = toCloud(profile, this.prefsAt);
    let ticket: string | null = null;
    if (keep === 'device') {
      const r = await this.backend.ecoTransport().call({ action: 'transferOut' as never });
      ticket = (r.result as { ticket?: string }).ticket ?? null;
    }
    await this.backend.signInPending(pending);
    const uid = await this.waitForUid((u) => u !== null);
    if (keep === 'device') {
      if (ticket) await this.backend.ecoTransport().call({ action: 'transferIn' as never, args: { ticket } });
      await economy.load();
      const r = await this.backend.transact(uid, () => local);
      this.adopt(uid, r.data, r.serverTime);
    } else {
      removeBase(uid);
      await this.sync();
    }
  }
```

Widen `EcoAction` in `protocol.ts` with `'transferOut' | 'transferIn'`, so the `as never` casts can be removed. Make `runAction`'s `default` branch still throw `ArgError` for them: they're handled in `functions/src/index.ts` before `runAction` is called. Update the `unknown action` test only if it now fails to compile.

- [ ] **Step 4: Update `account.test.ts`.**
  - `FakeBackend` gains a fake server:

```ts
  econ = new Map<string, EcoSnapshot>();
  tickets = new Map<string, string>();
  ecoTransport() {
    return {
      call: async (req: EcoRequest): Promise<EcoResponse> => {
        if (this.offline) throw new Error('offline');
        const uid = this.user!.uid;
        if (req.action === 'transferOut') { const t = `t-${++this.seq}`; this.tickets.set(t, uid); return { result: { ok: true, ticket: t }, state: this.econ.get(uid) ?? runAction(null, uid, { action: 'load' }, Date.now(), Math.random, false).state }; }
        if (req.action === 'transferIn') { const from = this.tickets.get((req.args as { ticket: string }).ticket)!; this.econ.set(uid, this.econ.get(from)!); this.econ.delete(from); return { result: { ok: true }, state: this.econ.get(uid)! }; }
        const out = runAction(this.econ.get(uid) ?? null, uid, req, Date.now(), Math.random, false);
        this.econ.set(uid, out.state);
        return out;
      },
    };
  }
```

    (imports: `runAction`, `EcoRequest`, `EcoResponse` from `../economy/protocol`, `EcoSnapshot` from `../economy/snapshot`).
  - Replace coin-based cloud assertions with preference/economy ones:
    - **first launch:** `expect(fake.cloud.get(uid)?.displayName).toBe('Tester')` and `expect(fake.econ.get(uid)?.coins).toBe(250)`.
    - **local changes reach the cloud:** change `profile.difficulty = 'hard'` instead of coins; expect `fake.cloud.get(uid)?.difficulty === 'hard'`.
    - **offline retry:** same, with `difficulty`.
    - **linking Google keeps the same id and progress:** expect `fake.econ.get(uid)?.coins` is 250.
    - **conflict, keep account:** seed `fake.econ.set('old-account', { ...freshSnapshot(), coins: 9000 })` and `fake.cloud.set('old-account', { difficulty: 'hard', displayName: 'Veteran', prefsAt: 5 })`; after resolve, `profile.coins === 9000`.
    - **conflict, keep device:** seed the same; give the guest 400 coins on the fake server first (`fake.econ.set(guestUid, { ...fake.econ.get(guestUid)!, coins: 400 })`); after resolve, `fake.econ.get('old-account')?.coins === 400` and `profile.coins === 400`.
    - **sign out / delete:** unchanged expectations except `profile.coins` after sign-out comes from a fresh server load: 250.
  - `flush()` may need more microtask turns because of `economy.load()`. Raise the loop to 30 if a test sees stale values.

- [ ] **Step 5: Emulator env.** `phaser-game/.env.emulator`, committed (demo values only, no secrets):

```
VITE_FIREBASE_API_KEY=demo-key
VITE_FIREBASE_AUTH_DOMAIN=demo-stick-archer.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=demo-stick-archer
VITE_FIREBASE_APP_ID=demo-app
VITE_FIREBASE_EMULATOR=1
```

Add `"dev:emulator": "vite --mode emulator"` to `phaser-game/package.json` scripts. In `.env.example`, add the commented line `# VITE_FIREBASE_EMULATOR=1  # only for npm run dev:emulator`. Check the pre-commit hook allows `.env.emulator`. It blocks `.env.local`; if it also blocks `.env.*`, add an exception for `.env.emulator` in `.githooks/pre-commit`.

- [ ] **Step 6: Verify.** `npm run typecheck && npm test` in `phaser-game/` → pass. `npm --prefix functions run typecheck` → pass. `npm --prefix functions run test:emulator` → pass.

- [ ] **Step 7: Commit.**

```bash
git add phaser-game/src/account phaser-game/src/economy/protocol.ts phaser-game/.env.emulator phaser-game/.env.example phaser-game/package.json functions/src
git commit -m "Wire accounts to the server economy; cloud save keeps preferences only

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: End-to-end browser check on the emulator + docs

**Files:**
- Modify: `.claude/launch.json` (add the `emulators` and `phaser-game-emulator` entries)
- Modify: `phaser-game/docs/ECONOMY.md` §13.2, §14.1
- Modify: `phaser-game/docs/ONLINE_AND_ACCOUNTS.md` (cloud save section)
- Modify: `Documentation/DECISIONS.md` (new top entry)
- Modify: `phaser-game/README.md` (layout, commands, test count)
- Modify: `Documentation/PROJECT_DOCUMENTATION.md` §3 (economy row, accounts row, tests row)

- [ ] **Step 1: Launch configs.** Add to `.claude/launch.json` `configurations`:

```json
    { "name": "emulators", "runtimeExecutable": "firebase", "runtimeArgs": ["emulators:start", "--only", "auth,firestore,functions", "--project", "demo-stick-archer"], "port": 5001 },
    { "name": "phaser-game-emulator", "runtimeExecutable": "npm", "runtimeArgs": ["--prefix", "phaser-game", "run", "dev:emulator", "--", "--port", "5174"], "port": 5174 }
```

Build the functions first: `npm --prefix functions run build`.

- [ ] **Step 2: Browser run.** Start `emulators`, then `phaser-game-emulator`, and open `http://localhost:5174/?profile=e2e`. Check, with screenshots:
  1. Home shows 250 coins and 5 gems from the server. In the page, `JSON.parse(localStorage['stickarcher.profile.v1.e2e']).coins` is 250.
  2. Claim the hourly chest → 350 → reload → still 350 (server-backed).
  3. Set `localStorage` coins to 999999 → reload → back to the server value.
  4. Play an EASY practice match (fast-forward per the memory note) → the reward strip shows "…" then the reward.
  5. Offline: stop the `emulators` server (preview_stop). Play a match → "Rewards when you're back online"; an upgrade → "No connection". Start `emulators` again, then run `window.dispatchEvent(new Event('online'))` in the page → the queued reward arrives.

  Note: restarting the emulators wipes their data (no `--import`). For check 5, expect a fresh player after the restart: the queued match should be paid on that fresh state.

- [ ] **Step 3: Docs.**
  - **ECONOMY.md §13.2:** add under the table: "**Built (2026-11-28):** one callable `eco` with an `action` name instead of one function per row. The action list and argument checks are in `src/economy/protocol.ts`; social, ads, purchases and loadouts are not built." **§14.1:** first row becomes `economy/{uid}` → "coins, gems, level, xp, totalXp, wins, losses, selected archer, paid match ids, timed-chest claims, eco state, version"; `profiles/{uid}` → "difficulty, displayName, prefsAt".
  - **ONLINE_AND_ACCOUNTS.md:** in the cloud save section, state that cloud save now holds preferences only; the economy lives in `economy/{uid}` and is written by the `eco` function. Keeping this device's progress in the Google-conflict dialog moves the guest's economy with a one-time ticket (`transferOut` / `transferIn`).
  - **DECISIONS.md:** top entry "Server-authoritative economy (2026-11-28)": the server owns balances (`eco` callable + `economy/{uid}`); one callable, not 15; the device predicts deterministic actions and the server confirms; random actions wait; offline matches queue and spending is blocked; existing local progress is not uploaded (start fresh, owner decision); without Firebase config the economy stays local.
  - **README.md:** add `functions/` to the layout (one line), the commands `npm --prefix functions run test:emulator` and `npm run dev:emulator`, and the new test count.
  - **PROJECT_DOCUMENTATION.md §3:**
    - Economy row: replace "Runs on the device save only — not server-authoritative…" with "Server-authoritative through the `eco` Cloud Function, verified on the Firebase emulator (unit + emulator tests, browser run); **not deployed** to a real project yet (needs the owner's Firebase project on the Blaze plan)". Status stays 🟡.
    - Accounts row: add "cloud save now holds preferences only".
    - Tests row: the new counts.

- [ ] **Step 4: Verify and commit.** `npm run typecheck && npm test` in `phaser-game/` and `npm --prefix functions run test:emulator` → pass.

```bash
git add .claude/launch.json phaser-game/docs/ECONOMY.md phaser-game/docs/ONLINE_AND_ACCOUNTS.md Documentation/DECISIONS.md phaser-game/README.md Documentation/PROJECT_DOCUMENTATION.md
git commit -m "Document the server-authoritative economy

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
