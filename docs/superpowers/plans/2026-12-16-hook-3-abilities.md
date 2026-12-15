# Hook 3 of 3 — Archer signature abilities Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give archers something to want beyond bigger numbers: each archer has a signature ability, charged by dealing damage, armed with a button, and spent on the next shot — so collecting a Legendary changes *how* you play, not just how hard you hit.

**Architecture:** Four abilities, one per rarity, in a pure module `src/game/abilities.ts` that both referees call: **Steady Aim** (Common: the bow almost stops swaying while armed), **Hawk Eye** (Rare: the next draw shows the whole flight, wind included), **Heavy Arrow** (Epic: ignores wind, body/leg hits ×1.3), **Split Shot** (Legendary: three arrows in a 5° fan). A meter (0–100) fills with damage dealt (+25 when you die) and carries across rounds. The local referee (`GameScene.ts`) and the online referee (`net/match.ts`, host) both use the same pure functions for meter, damage, wind and split arrows. Online, `fire` carries the ability, the host validates the meter and archer, and `hit`/`meter` messages carry the meters; protocol becomes `sa-4`.

**Tech Stack:** TypeScript, Phaser 3.90, Vitest.

## Global Constraints

- **Headshots always kill**, with or without an ability (DECISIONS "strong upgrade power"). Heavy Arrow's ×1.3 applies to body and leg hits only.
- Rules change in **both** referees in the same change (CLAUDE.md §2): `GameScene.ts` (practice, bot matches) and `net/match.ts` (online host).
- `PROTOCOL_VERSION` becomes `'sa-4'`. Players on `sa-3` builds stop being matched with `sa-4` builds (edge case M4) — the report must say so; the owner should ship the Android build promptly.
- Ability = archer rarity (no per-archer data change): `src/economy/data.ts` is **not** modified, so the `eco` Cloud Function does not need a redeploy (functions bundle `src/economy/*`, not `src/game/*` or `src/net/*`).
- The computer arms only Heavy Arrow and Split Shot. Steady Aim would break the human-style shot planner (`src/game/playStyle.ts`), which predicts the normal sway; Hawk Eye does nothing for a computer.
- Bot calibration (`src/game/duelSim.ts`, PROJECT_DOCUMENTATION §3 "bots that shoot like people") does not model abilities; the report notes the calibration figures predate abilities.
- All tunables live in `src/game/abilities.ts` constants so they can be tuned after play-testing.
- Run commands from `phaser-game/`. Branch: `hook-abilities`.

## File map

| File | Change |
|---|---|
| `src/game/abilities.ts` | **Create.** Ability defs, rarity → ability, meter, damage, wind, split arrows, id helpers. |
| `src/game/abilities.test.ts` | **Create.** |
| `src/net/protocol.ts` | `sa-4`; `fire.ability?`; `hit.meters`; new `meter` message; `RoomMatchState.meters`. |
| `src/net/match.ts` | Host validates and spends abilities, registers split arrows, applies Heavy damage, keeps and sends meters; `localFire(…, ability?)`; `meters` getter; `MatchView.meters?`. |
| `src/net/match.test.ts` | New tests; `setup()` takes archer ids; `FakeView.meters`. |
| `src/game/archer.ts` | `ability`, `armed`, Steady sway, `shotWindMul`. |
| `src/game/ai.ts` | Solve with `shotWindMul`. |
| `src/scenes/GameScene.ts` | Meters, arm button (+ key E), firing abilities, Hawk Eye preview, local damage, AI arming. |
| `src/scenes/ArchersScene.ts` | Ability name and line on the archer detail. |
| Docs | PROJECT_DOCUMENTATION §3/§4/§5, ONLINE_AND_ACCOUNTS §2, ECONOMY §4, QA_TEST_PLAN §5/§7/§11/§18, DECISIONS. |

---

### Task 1: Ability rules (pure)

**Files:**
- Create: `src/game/abilities.ts`
- Test: `src/game/abilities.test.ts`

**Interfaces:**
- Consumes: `ARCHERS`, `ArcherId`, `Rarity` from `src/economy/data.ts`; `Vec`, `DEG`, `clamp` from `src/util/math.ts`.
- Produces (exact names used by Tasks 2–5):
  - `type AbilityId = 'steady' | 'hawkeye' | 'heavy' | 'split'`
  - `ABILITY_IDS: AbilityId[]`, `isAbilityId(x: unknown): x is AbilityId`
  - `ABILITIES: Record<AbilityId, { name: string; short: string; blurb: string }>`
  - `abilityOf(id: ArcherId): AbilityId`
  - `METER = { full: 100, onDeath: 25 }`
  - `meterAfterHit(meters: [number, number], shooter: 0 | 1, victim: 0 | 1, dealt: number, killed: boolean): [number, number]`
  - `STEADY = { swayMul: 0.15 }`, `HAWKEYE = { previewSeconds: 3 }`, `HEAVY = { dmgMul: 1.3 }`, `SPLIT = { spreadDeg: 5 }`
  - `shotWindMul(base: number, ability?: AbilityId): number`
  - `limbDamage(base: number, ability?: AbilityId): number` — body/leg damage after the ability
  - `shotsFor(shotId: string, vel: Vec, ability?: AbilityId): { shotId: string; vel: Vec }[]`
  - `AI_ARMS: AbilityId[]` (`['heavy', 'split']`)

- [ ] **Step 1: Write the failing tests**

```ts
// src/game/abilities.test.ts
import { describe, expect, it } from 'vitest';
import { ARCHER_IDS, ARCHERS } from '../economy/data';
import { ABILITIES, ABILITY_IDS, abilityOf, AI_ARMS, HEAVY, isAbilityId, limbDamage, METER, meterAfterHit, shotsFor, shotWindMul, SPLIT } from './abilities';

describe('which archer has which ability', () => {
  it('follows rarity', () => {
    expect(abilityOf('adventurer')).toBe('steady'); // common
    expect(abilityOf('ranger')).toBe('hawkeye'); // rare
    expect(abilityOf('shadow')).toBe('heavy'); // epic
    expect(abilityOf('phoenix')).toBe('split'); // legendary
  });
  it('every archer has one with a name and a line of text', () => {
    for (const id of ARCHER_IDS) {
      const a = ABILITIES[abilityOf(id)];
      expect(a.name.length).toBeGreaterThan(0);
      expect(a.blurb.length).toBeGreaterThan(0);
    }
    expect(ARCHERS.phoenix.rarity).toBe('legendary');
  });
  it('isAbilityId accepts only the four ids', () => {
    for (const id of ABILITY_IDS) expect(isAbilityId(id)).toBe(true);
    expect(isAbilityId('nuke')).toBe(false);
    expect(isAbilityId(undefined)).toBe(false);
  });
});

describe('meter', () => {
  it('fills with damage dealt, capped at full', () => {
    expect(meterAfterHit([0, 0], 0, 1, 30, false)).toEqual([30, 0]);
    expect(meterAfterHit([90, 0], 0, 1, 30, false)).toEqual([METER.full, 0]);
  });
  it('a death gives the victim a comeback bonus', () => {
    expect(meterAfterHit([0, 10], 0, 1, 40, true)).toEqual([40, 10 + METER.onDeath]);
  });
  it('hitting yourself fills nothing', () => {
    expect(meterAfterHit([0, 0], 0, 0, 30, false)).toEqual([0, 0]);
  });
  it('does not change its input', () => {
    const m: [number, number] = [5, 5];
    meterAfterHit(m, 0, 1, 30, true);
    expect(m).toEqual([5, 5]);
  });
});

describe('effects', () => {
  it('Heavy Arrow ignores wind and hits harder; others change nothing', () => {
    expect(shotWindMul(0.8, 'heavy')).toBe(0);
    expect(shotWindMul(0.8, 'split')).toBe(0.8);
    expect(shotWindMul(0.8)).toBe(0.8);
    expect(limbDamage(30, 'heavy')).toBe(Math.round(30 * HEAVY.dmgMul));
    expect(limbDamage(30, 'split')).toBe(30);
    expect(limbDamage(30)).toBe(30);
  });

  it('Split Shot makes three arrows: the base id plus b and c, fanned by the spread, same speed', () => {
    const vel = { x: 12, y: 3 };
    const shots = shotsFor('1-2-3', vel, 'split');
    expect(shots.map((s) => s.shotId)).toEqual(['1-2-3', '1-2-3b', '1-2-3c']);
    const ang = (v: { x: number; y: number }) => (Math.atan2(v.y, v.x) * 180) / Math.PI;
    expect(ang(shots[0].vel)).toBeCloseTo(ang(vel));
    expect(ang(shots[1].vel) - ang(vel)).toBeCloseTo(SPLIT.spreadDeg);
    expect(ang(shots[2].vel) - ang(vel)).toBeCloseTo(-SPLIT.spreadDeg);
    for (const s of shots) expect(Math.hypot(s.vel.x, s.vel.y)).toBeCloseTo(Math.hypot(vel.x, vel.y));
  });

  it('every other shot is one arrow with the same id', () => {
    expect(shotsFor('0-1-1', { x: 1, y: 1 })).toEqual([{ shotId: '0-1-1', vel: { x: 1, y: 1 } }]);
    expect(shotsFor('0-1-1', { x: 1, y: 1 }, 'heavy')).toHaveLength(1);
  });

  it('the computer arms only Heavy and Split', () => expect(AI_ARMS).toEqual(['heavy', 'split']));
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run src/game/abilities.test.ts`
Expected: FAIL — cannot resolve `./abilities`.

- [ ] **Step 3: Implement**

```ts
// src/game/abilities.ts
import { ARCHERS, ArcherId, Rarity } from '../economy/data';
import { clamp, DEG, Vec } from '../util/math';

/**
 * Archer signature abilities (PROJECT_DOCUMENTATION §4). One per rarity. Charged by damage dealt,
 * armed by the player, spent on the next shot. Shared by both referees: GameScene (local) and
 * net/match.ts (online host). Headshots still always kill — no ability changes that.
 */
export type AbilityId = 'steady' | 'hawkeye' | 'heavy' | 'split';
export const ABILITY_IDS: AbilityId[] = ['steady', 'hawkeye', 'heavy', 'split'];
export const isAbilityId = (x: unknown): x is AbilityId => typeof x === 'string' && (ABILITY_IDS as string[]).includes(x);

export const ABILITIES: Record<AbilityId, { name: string; short: string; blurb: string }> = {
  steady: { name: 'STEADY AIM', short: 'STEADY', blurb: 'Your bow almost stops swaying until you shoot.' },
  hawkeye: { name: 'HAWK EYE', short: 'HAWK', blurb: 'Shows the whole flight of your next shot, wind included.' },
  heavy: { name: 'HEAVY ARROW', short: 'HEAVY', blurb: 'Your next arrow ignores the wind and hits 30% harder.' },
  split: { name: 'SPLIT SHOT', short: 'SPLIT', blurb: 'Your next shot fires three arrows in a fan.' },
};

const BY_RARITY: Record<Rarity, AbilityId> = { common: 'steady', rare: 'hawkeye', epic: 'heavy', legendary: 'split' };
export const abilityOf = (id: ArcherId): AbilityId => BY_RARITY[ARCHERS[id].rarity];

export const METER = { full: 100, onDeath: 25 } as const;

/** New meters after a hit: the shooter gains the HP it took, a killed victim gains the comeback bonus. */
export function meterAfterHit(meters: [number, number], shooter: 0 | 1, victim: 0 | 1, dealt: number, killed: boolean): [number, number] {
  const m: [number, number] = [meters[0], meters[1]];
  if (shooter !== victim) m[shooter] = clamp(m[shooter] + dealt, 0, METER.full);
  if (killed) m[victim] = clamp(m[victim] + METER.onDeath, 0, METER.full);
  return m;
}

export const STEADY = { swayMul: 0.15 } as const;
export const HAWKEYE = { previewSeconds: 3 } as const;
export const HEAVY = { dmgMul: 1.3 } as const;
export const SPLIT = { spreadDeg: 5 } as const;

export const shotWindMul = (base: number, ability?: AbilityId) => (ability === 'heavy' ? 0 : base);
export const limbDamage = (base: number, ability?: AbilityId) => (ability === 'heavy' ? Math.round(base * HEAVY.dmgMul) : base);

const rotate = (v: Vec, deg: number): Vec => {
  const c = Math.cos(deg * DEG);
  const s = Math.sin(deg * DEG);
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c };
};

/** The arrows one release makes. Split: the base id plus `b` (+spread) and `c` (−spread). */
export function shotsFor(shotId: string, vel: Vec, ability?: AbilityId): { shotId: string; vel: Vec }[] {
  if (ability !== 'split') return [{ shotId, vel: { ...vel } }];
  return [
    { shotId, vel: { ...vel } },
    { shotId: `${shotId}b`, vel: rotate(vel, SPLIT.spreadDeg) },
    { shotId: `${shotId}c`, vel: rotate(vel, -SPLIT.spreadDeg) },
  ];
}

/** Abilities the computer uses (DECISIONS "Archer abilities"). */
export const AI_ARMS: AbilityId[] = ['heavy', 'split'];
```

- [ ] **Step 4: Run to verify pass**

Run: `npx vitest run src/game/abilities.test.ts`
Expected: PASS (11 tests).

- [ ] **Step 5: Commit**

```bash
git add src/game/abilities.ts src/game/abilities.test.ts
git commit -m "Archer abilities: rules shared by both referees (pure, tested)"
```

---

### Task 2: Online referee and protocol (`sa-4`)

**Files:**
- Modify: `src/net/protocol.ts` (version line 12; `NetMsg` lines 53–64; `RoomMatchState` lines 69–80)
- Modify: `src/net/match.ts`
- Modify: `src/net/match.test.ts` (helpers lines 9–79; new `describe`)

**Interfaces:**
- Consumes: Task 1 (`AbilityId`, `isAbilityId`, `abilityOf`, `METER`, `meterAfterHit`, `limbDamage`, `shotsFor`).
- Produces:
  - `NetMsg` fire: `ability?: AbilityId`; hit: `meters: [number, number]`; new `{ t: 'meter'; meters: [number, number]; round: number }`.
  - `RoomMatchState.meters: [number, number]`.
  - `OnlineMatch.localFire(origin: Vec, vel: Vec, ability?: AbilityId): string | null`
  - `OnlineMatch.meters: [number, number]` (getter)
  - `MatchView.meters?(m: [number, number]): void` (optional — only `GameScene` and the test view implement it)

- [ ] **Step 1: Write the failing tests**

In `src/net/match.test.ts`:

1. Change the imports to add:

```ts
import type { CharacterId } from '../config';
import { HEAVY, METER } from '../game/abilities';
import { statsFor } from '../economy/stats';
import { DAMAGE } from '../config';
```

(merge `DAMAGE`, `CharacterId` into the existing `../config` import.)

2. Add to `FakeView`:

```ts
  meterLog: [number, number][] = [];
  meters(m: [number, number]) {
    this.meterLog.push(m);
  }
```

3. Make the profile and `setup()` take archers:

```ts
const profile = (uid: string, character: CharacterId = 'adventurer'): PeerProfile => ({ uid, name: uid.toUpperCase(), level: 3, character });

async function setup(chars: [CharacterId, CharacterId] = ['adventurer', 'adventurer']) {
```

and inside `setup()` replace `profile('host')` with `profile('host', chars[0])` and `profile('guest')` with `profile('guest', chars[1])` (all four places).

4. Add a helper and the tests at the end of the file:

```ts
/** Guest/host body-hits the other until the host's meter for `shooter` is full; kills roll into new rounds. */
async function fillMeter(env: Awaited<ReturnType<typeof setup>>, shooter: Seat) {
  const m = shooter === 0 ? env.host : env.guest;
  const victim = (1 - shooter) as Seat;
  for (let guard = 0; env.host.meters[shooter] < METER.full && guard < 20; guard++) {
    const id = m.localFire(BOWS[shooter], { x: shooter === 0 ? 12 : -12, y: 3 })!;
    await env.step(300);
    env.host.reportHit(id, victim, 'body');
    await env.step(100);
    if (env.host.phase === 'ending') await env.step(DRAW_WINDOW_MS + MATCH.respawnDelay * 1000 + ROUND_LEAD_MS + 300);
  }
  expect(env.host.meters[shooter]).toBe(METER.full);
}

describe('online match: abilities (sa-4)', () => {
  it('hits fill the shooter’s meter and both phones agree', async () => {
    const env = await setup();
    const id = env.guest.localFire(BOWS[1], { x: -12, y: 3 })!;
    await env.step(300);
    env.host.reportHit(id, 0, 'body');
    await env.step(100);
    expect(env.host.meters).toEqual([0, 30]);
    expect(env.guest.meters).toEqual([0, 30]);
    expect(env.vb.hits.at(-1)).toMatchObject({ meters: [0, 30] });
  });

  it('a kill gives the victim the comeback bonus', async () => {
    const env = await setup();
    await kill(env, 1, 0);
    expect(env.host.meters[0]).toBe(METER.onDeath);
    expect(env.guest.meters[0]).toBe(METER.onDeath);
  });

  it('an ability shot with an empty meter is rejected: no fire shown, no hit counted', async () => {
    const env = await setup(['adventurer', 'phoenix']);
    const id = env.guest.localFire(BOWS[1], { x: -12, y: 3 }, 'split')!;
    await env.step(300);
    expect(env.va.fires).not.toContain(id);
    env.host.reportHit(id, 0, 'head');
    await env.step(100);
    expect(env.vb.hits).toEqual([]);
  });

  it("an ability that isn't the archer's is rejected even with a full meter", async () => {
    const env = await setup(); // adventurer = Steady Aim
    await fillMeter(env, 1);
    const id = env.guest.localFire(BOWS[1], { x: -12, y: 3 }, 'split')!;
    await env.step(300);
    expect(env.va.fires).not.toContain(id);
    expect(env.host.meters[1]).toBe(METER.full);
  });

  it('Split Shot from a full meter: three arrows, each can hit, meter back to 0 on both phones', async () => {
    const env = await setup(['adventurer', 'phoenix']);
    await fillMeter(env, 1);
    const id = env.guest.localFire(BOWS[1], { x: -12, y: 3 }, 'split')!;
    await env.step(300);
    expect(env.va.fires).toContain(id);
    expect(env.host.meters[1]).toBe(0);
    expect(env.guest.meters[1]).toBe(0);
    expect(env.vb.meterLog.at(-1)?.[1]).toBe(0);
    env.host.reportHit(`${id}b`, 0, 'legs');
    await env.step(100);
    expect(env.vb.hits.at(-1)).toMatchObject({ shotId: `${id}b`, victim: 0, zone: 'legs' });
  });

  it('Heavy Arrow hits the body 30% harder; a headshot still just kills', async () => {
    const env = await setup(['adventurer', 'shadow']);
    await fillMeter(env, 1);
    const hpBefore = env.host.currentRound.hp[0];
    const id = env.guest.localFire(BOWS[1], { x: -12, y: 3 }, 'heavy')!;
    await env.step(300);
    env.host.reportHit(id, 0, 'body');
    await env.step(100);
    const base = Math.round(DAMAGE.body * statsFor('shadow', 1).dmg);
    const expected = Math.min(hpBefore, Math.round(base * HEAVY.dmgMul));
    expect(hpBefore - env.host.currentRound.hp[0]).toBe(expected);
  });

  it('a rematch starts with empty meters', async () => {
    const env = await setup();
    const id = env.guest.localFire(BOWS[1], { x: -12, y: 3 })!;
    await env.step(300);
    env.host.reportHit(id, 0, 'body');
    await env.step(100);
    for (let i = 0; i < MATCH.scoreToWin; i++) {
      await kill(env, 0, 1);
      await env.step(DRAW_WINDOW_MS + MATCH.respawnDelay * 1000 + ROUND_LEAD_MS + 300);
    }
    await env.step(6000); // past the end-ack wait
    env.host.requestRematch();
    env.guest.requestRematch();
    await env.step(ROUND_LEAD_MS + 300);
    expect(env.host.meters).toEqual([0, 0]);
    expect(env.guest.meters).toEqual([0, 0]);
  });
});
```

Note on `statsFor('shadow', 1)`: the host computes stats from the profile's `archerLevel`, which `profile()` leaves undefined → level 1 (see `statsOf` in match.ts). If the Heavy test is off by the archer's level, check `statsOf` rather than changing the expectation.

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run src/net/match.test.ts`
Expected: FAIL — type errors / `meters` undefined / `localFire` ignores the third argument.

- [ ] **Step 3: Protocol**

In `src/net/protocol.ts`:

```ts
import type { AbilityId } from '../game/abilities';
// sa-4 (<date>): archer abilities — fire carries `ability`, hit carries `meters`, new `meter` message.
export const PROTOCOL_VERSION = 'sa-4';
```

In `NetMsg` change the `fire` and `hit` members and add `meter`:

```ts
  | { t: 'fire'; seat: Seat; shotId: string; origin: Vec; vel: Vec; firedAt: number; round: number; ability?: AbilityId }
  | { t: 'hit'; shotId: string; victim: Seat; zone: ZoneName; dmg: number; hp: [number, number]; killed: boolean; round: number; meters: [number, number] }
  /** Host: an ability was spent (or meters otherwise changed outside a hit). */
  | { t: 'meter'; meters: [number, number]; round: number }
```

In `RoomMatchState` add:

```ts
  /** Ability meters per seat (0–100); carry across rounds, reset on rematch. */
  meters: [number, number];
```

- [ ] **Step 4: Referee**

In `src/net/match.ts`:

Imports:

```ts
import { AbilityId, abilityOf, isAbilityId, limbDamage, METER, meterAfterHit, shotsFor } from '../game/abilities';
```

`MatchView` — add:

```ts
  /** Ability meters changed (spent, or a rejoin). Hits carry them too. Optional. */
  meters?(m: [number, number]): void;
```

`ShotRecord` — add `ability?: AbilityId;`.

Constructor initial state — add `meters: [0, 0],` after `hp: [100, 100],`.

Getter next to `scores`:

```ts
  get meters(): [number, number] {
    return [...(this.state.meters ?? [0, 0])] as [number, number];
  }
```

`localFire`:

```ts
  localFire(origin: Vec, vel: Vec, ability?: AbilityId): string | null {
    if (this.state.phase !== 'live' && this.state.phase !== 'ending') return null;
    const shotId = `${this.mySeat}-${this.state.round}-${++this.shotSeq}`;
    const msg: FireMsg = { t: 'fire', seat: this.mySeat, shotId, origin, vel, firedAt: this.net.serverTime(), round: this.state.round, ...(ability ? { ability } : {}) };
    this.net.send(msg);
    if (this.isHost) this.registerShot(msg);
    return shotId;
  }
```

`reportHit` — replace the damage/hp/msg lines with:

```ts
    // Headshots always kill; body/leg damage scales with the shooter's archer (ECONOMY.md §4.2), then its ability.
    const base = Math.round((zone === 'body' ? DAMAGE.body : DAMAGE.limb) * this.statsOf(shot.seat).dmg);
    const dmg = zone === 'head' ? this.state.hp[victim] : limbDamage(base, shot.ability);
    const hp: [number, number] = [...this.state.hp] as [number, number];
    const before = hp[victim];
    hp[victim] = Math.max(0, hp[victim] - dmg);
    const killed = hp[victim] === 0;
    this.state.hp = hp;
    this.state.meters = meterAfterHit(this.meters, shot.seat, victim, before - hp[victim], killed);
    const msg: HitMsg = { t: 'hit', shotId, victim, zone, dmg, hp, killed, round: this.state.round, meters: this.meters };
```

`registerShot` — replace with:

```ts
  private registerShot(msg: FireMsg): boolean {
    const reason = validateFire(msg, this.bowOf(msg.seat), this.lastShotAt[msg.seat], this.state.round, this.statsOf(msg.seat).speedMul);
    if (reason) return false;
    let ability: AbilityId | undefined;
    if (msg.ability !== undefined) {
      const own = abilityOf(archerOrUnknown(this.profileOf(msg.seat)?.character ?? 'adventurer'));
      if (!isAbilityId(msg.ability) || msg.ability !== own || this.meters[msg.seat] < METER.full) return false;
      ability = msg.ability;
      const m = this.meters;
      m[msg.seat] = 0;
      this.state.meters = m;
      this.net.send({ t: 'meter', meters: m, round: this.state.round });
      this.view.meters?.(m);
      this.publish();
    }
    this.lastShotAt[msg.seat] = msg.firedAt;
    for (const s of shotsFor(msg.shotId, msg.vel, ability)) {
      this.shots.set(s.shotId, { seat: msg.seat, round: msg.round, firedAt: msg.firedAt, resolved: false, ability });
    }
    return true;
  }
```

`onMessage` — in `case 'hit'` after `this.state.hp = msg.hp;` add `this.state.meters = msg.meters;`. Add a case:

```ts
      case 'meter':
        if (msg.round !== this.state.round || this.isHost) return;
        this.state.meters = msg.meters;
        this.view.meters?.(msg.meters);
        return;
```

`maybeStartRematch` — add `meters: [0, 0]` to the state spread: `this.state = { ...this.state, matchId: newId(), scores: [0, 0], winner: null, reason: null, round: 0, meters: [0, 0] };`. The guest side resets in `case 'roundStart'`: when `msg.round === 1`, set `this.state.meters = [0, 0]` (add before `this.view.roundStart(...)`: `if (msg.round === 1) this.state.meters = [0, 0];`).

In `resync()`, after `this.state = { ...s };` add `this.view.meters?.(this.meters);`.

Also update `src/net/chaos.test.ts`'s `View` only if typecheck complains (it shouldn't: `meters?` is optional).

- [ ] **Step 5: Run to verify pass**

Run: `npx vitest run src/net && npm run typecheck`
Expected: all `src/net` tests pass, including the 7 new ones. Typecheck will flag `GameScene.ts` only if it builds a `hit` message itself (it doesn't) — fix anything it reports by adding `meters`.

- [ ] **Step 6: Commit**

```bash
git add src/net/protocol.ts src/net/match.ts src/net/match.test.ts
git commit -m "Online referee: abilities and meters, protocol sa-4"
```

---

### Task 3: Archer and AI support

**Files:**
- Modify: `src/game/archer.ts` (fields ~line 60–75; `update()` line 205; new getter)
- Modify: `src/game/ai.ts:87` and `:100`

**Interfaces:**
- Consumes: Task 1 (`AbilityId`, `abilityOf`, `STEADY`, `shotWindMul`).
- Produces on `Archer`: `readonly ability: AbilityId`, `armed: boolean`, `get shotWindMul(): number`.

- [ ] **Step 1: Archer**

Import: `import { AbilityId, abilityOf, shotWindMul, STEADY } from './abilities';`

Fields (after `score = 0;`):

```ts
  /** Signature ability (by rarity, src/game/abilities.ts). */
  readonly ability: AbilityId;
  /** Armed: the next release uses the ability (Steady Aim also slows the sway while armed). */
  armed = false;
```

In the constructor after `this.stats = …`: `this.ability = abilityOf(character);`

In `update()` replace the phase line with:

```ts
    const steady = this.armed && this.ability === 'steady' ? STEADY.swayMul : 1;
    this.phase += dt * SWAY.hz * Math.PI * 2 * steady;
```

Getter:

```ts
  /** Wind factor of the next arrow (Heavy Arrow ignores wind). */
  get shotWindMul() {
    return this.armed ? shotWindMul(this.stats.windMul, this.ability) : this.stats.windMul;
  }
```

In `respawn()` add `this.armed = false;`.

- [ ] **Step 2: AI solves with the next arrow's wind**

In `src/game/ai.ts` lines 87 and 100 replace `this.me.stats.windMul` with `this.me.shotWindMul`.

- [ ] **Step 3: Typecheck and tests**

Run: `npm run typecheck && npm test`
Expected: pass (`aiController.test.ts` uses unarmed archers, so `shotWindMul` equals `stats.windMul`).

- [ ] **Step 4: Commit**

```bash
git add src/game/archer.ts src/game/ai.ts
git commit -m "Archer: ability, arming, Steady Aim sway; AI aims with the armed arrow's wind"
```

---

### Task 4: Local referee, HUD button, Hawk Eye, AI arming (GameScene)

**Files:**
- Modify: `src/scenes/GameScene.ts` — imports; `ArrowState` (97–109); fields; `init()`; `create()` (online meters, `aiSeat`); `setupRound()`; `bindInput()`; `fire()` (457–475); `arrowEnv()` (478); `spawnArrow()` (482); `remoteFire()` (501); `hit()` (507); `onArcherHit()` (689); `simulate()` (594); `drawPreview()` (815); `buildHud()`; `update()`.

**Interfaces:**
- Consumes: Task 1, Task 2 (`localFire(…, ability)`, `match.meters`, `MatchView.meters`, `HitMsg.meters`, `FireMsg.ability`), Task 3 (`Archer.ability/armed/shotWindMul`).

- [ ] **Step 1: Imports, arrow state, fields**

```ts
import { ABILITIES, AbilityId, AI_ARMS, HAWKEYE, limbDamage, METER, meterAfterHit, shotsFor, shotWindMul } from '../game/abilities';
```

`ArrowState` — add:

```ts
  ability?: AbilityId;
  /** Wind factor this arrow feels (its shooter's arrow, or 0 for Heavy Arrow). */
  windMul: number;
```

Fields:

```ts
  private abilityMeters: [number, number] = [0, 0];
  /** The seat the computer plays (practice/bot: 1; ?autoplay online: mine); null = none. */
  private aiSeat: Seat | null = null;
  private abilityBtn!: Phaser.GameObjects.Container;
  private abilityRing!: Phaser.GameObjects.Graphics;
  private abilityLabel!: Phaser.GameObjects.Text;
```

`init()`: `this.abilityMeters = [0, 0]; this.aiSeat = null;` (the field is not called `meters`: that name is the `MatchView.meters()` method below)

`create()`: where `this.ai` is made for `?autoplay`, add `this.aiSeat = this.mySeat;`; in the `else` branch add `this.aiSeat = 1;`. In the `if (this.match)` block at the end add `this.abilityMeters = this.match.meters;`.

`setupRound()`: after the `respawn` loop (which disarms via Task 3) nothing else — meters carry over.

- [ ] **Step 2: Firing with an ability**

Replace `fire(seat)`:

```ts
  private fire(seat: Seat) {
    const archer = this.archers[seat];
    const ability = archer.armed ? archer.ability : undefined;
    const windMul = archer.shotWindMul; // read before release disarms
    const shot = archer.release();
    if (!shot) return;
    archer.armed = false;
    let shotId = `${seat}-${this.round}-${++this.shotSeq}`;
    if (this.match && seat === this.mySeat) {
      const id = this.match.localFire(shot.origin, shot.vel, ability);
      if (!id) return;
      shotId = id;
    }
    // Spend now: the local referee owns it; online the host confirms with a `meter` message.
    if (ability) this.abilityMeters[seat] = 0;
    if (seat === this.mySeat) {
      this.stats.shots++;
      this.timingPop(seat, timingLabel(shot.power, shot.heldAtFull));
      Sfx.release(shot.power);
      Sfx.vibrate(15);
    } else {
      Sfx.release(shot.power * 0.7);
    }
    for (const s of shotsFor(shotId, shot.vel, ability)) this.spawnArrow(seat, s.shotId, shot.origin, s.vel, this.nowMs(), 0, ability, windMul);
  }
```

`arrowEnv`:

```ts
  private arrowEnv(a: ArrowState): Env {
    return envForArrow(this.env, a.windMul);
  }
```

`spawnArrow` — new signature and state:

```ts
  private spawnArrow(seat: Seat, shotId: string, origin: Vec, vel: Vec, firedAt: number, fastForwardMs: number, ability?: AbilityId, windMul = this.archers[seat].stats.windMul) {
```

and in the `ArrowState` literal add `ability, windMul`.

`remoteFire`:

```ts
  remoteFire(msg: FireMsg, ageMs: number) {
    this.archers[msg.seat].playRelease();
    Sfx.release(0.7);
    const windMul = shotWindMul(this.archers[msg.seat].stats.windMul, msg.ability);
    for (const s of shotsFor(msg.shotId, msg.vel, msg.ability)) this.spawnArrow(msg.seat, s.shotId, msg.origin, s.vel, msg.firedAt, ageMs, msg.ability, windMul);
  }
```

(The shooter seat is still parsed from the id's first part, `split('-')[0]`; the `b`/`c` suffix is on the last part, so this keeps working.)

MatchView method:

```ts
  meters(m: [number, number]) {
    this.abilityMeters = [...m] as [number, number];
  }
```

In `hit(msg)` add at the top: `this.abilityMeters = [...msg.meters] as [number, number];`.

- [ ] **Step 3: Local damage and meter**

In `onArcherHit()`, local-referee part, replace the `const dmg = …` line with:

```ts
    const base = Math.round((zone === 'body' ? DAMAGE.body : DAMAGE.limb) * shooter.stats.dmg);
    const dmg = zone === 'head' ? victim.hp : limbDamage(base, a.ability);
    const hpBefore = victim.hp;
```

and right after `const killed = victim.takeDamage(dmg);` add:

```ts
    this.abilityMeters = meterAfterHit(this.abilityMeters, a.seat, victimSeat, hpBefore - victim.hp, killed);
```

(The `const shooter = this.archers[a.seat];` line must stay above the new `base` line.)

- [ ] **Step 4: The computer arms Heavy and Split**

In `simulate()`, after the `this.ai.update(dt)` line:

```ts
    // The computer arms its ability as soon as it can — Heavy and Split only (DECISIONS "Archer abilities").
    if (this.aiSeat !== null && this.roundLive && !this.ending) {
      const a = this.archers[this.aiSeat];
      if (!a.armed && !a.charging && !a.dead && this.abilityMeters[this.aiSeat] >= METER.full && AI_ARMS.includes(a.ability)) a.armed = true;
    }
```

(Arming before the AI starts a draw means its next solve uses `shotWindMul` from Task 3.)

- [ ] **Step 5: Player arming: button and key**

In `buildHud()`, after the fire button block:

```ts
    // Ability button above the fire button: ring = meter, glows when full, gold when armed.
    this.abilityBtn = this.add.container(edge.right - 150, GAME_H - 370).setDepth(depth);
    const abDisc = this.add.circle(0, 0, 58, COLORS.ink, 0.85).setStrokeStyle(4, COLORS.gold, 0.4);
    this.abilityRing = this.add.graphics();
    this.abilityLabel = this.add.text(0, 0, ABILITIES[this.me.ability].short, gameLabel(22)).setOrigin(0.5);
    this.abilityBtn.add([abDisc, this.abilityRing, this.abilityLabel]);
    abDisc.setInteractive();
    abDisc.on('pointerdown', () => this.toggleArm());
    pinToEdge(this, 'right', this.abilityBtn);
    pinToEdge(this, 'bottom', this.abilityBtn);
```

In `bindInput()`: `this.input.keyboard?.on('keydown-E', () => this.toggleArm());`

Methods:

```ts
  private toggleArm() {
    const me = this.me;
    if (me.armed) {
      me.armed = false;
      return;
    }
    if (!this.canAct() || me.dead || this.abilityMeters[this.mySeat] < METER.full) return;
    me.armed = true;
    Sfx.click();
    Sfx.vibrate(20);
  }

  private updateAbilityHud() {
    const m = this.abilityMeters[this.mySeat] / METER.full;
    const g = this.abilityRing;
    g.clear();
    g.lineStyle(8, 0x0f1421, 1).beginPath().arc(0, 0, 66, 0, Math.PI * 2).strokePath();
    if (m > 0) g.lineStyle(8, m >= 1 ? COLORS.gold : COLORS.gem, 1).beginPath().arc(0, 0, 66, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * m).strokePath();
    if (this.me.armed) g.fillStyle(COLORS.gold, 0.35).fillCircle(0, 0, 58);
    const ready = m >= 1 && !this.me.armed;
    this.abilityBtn.setScale(ready ? 1 + 0.05 * Math.sin(this.time.now / 150) : 1);
    this.abilityLabel.setColor(this.me.armed ? CSS.gold : CSS.white);
  }
```

In `update()` add `this.updateAbilityHud();` after `this.updateChargeHud();`.

- [ ] **Step 6: Hawk Eye preview and the armed arrow's wind in the preview**

Replace `drawPreview()`'s guard and trace lines:

```ts
    const hawk = me.armed && me.ability === 'hawkeye';
    if ((!settings.aimAssist && !hawk) || !me.charging || me.dead) return;
    const vel = velocityFor(me.aimDeg, me.facing, speedForCharge(me.charge01, me.stats.speedMul));
    const pts = tracePath(me.bowPoint(), vel, envForArrow(this.env, me.shotWindMul), this.layout.solids, hawk ? HAWKEYE.previewSeconds : 0.9, 5);
```

- [ ] **Step 7: Typecheck and tests**

Run: `npm run typecheck && npm test`
Expected: pass.

- [ ] **Step 8: Commit**

```bash
git add src/scenes/GameScene.ts
git commit -m "Duel: ability button, meters, Steady/Hawk Eye/Heavy/Split in the local referee, computer arms Heavy and Split"
```

---

### Task 5: Show the ability on the archer card

**Files:**
- Modify: `src/scenes/ArchersScene.ts:205` (the `detail()` popup, under "Headshots always kill.")

- [ ] **Step 1: Implement**

Import `import { ABILITIES, abilityOf } from '../game/abilities';` and after line 205 add:

```ts
    const ab = ABILITIES[abilityOf(id)];
    c.add(this.add.text(x0 + 600, -22, ab.name, gameLabel(24, CSS.gold)).setOrigin(0, 0.5));
    c.add(this.add.text(x0 + 600, 8, ab.blurb, { ...bodyText(18, CSS.secondary, 700), wordWrap: { width: 380 } }).setOrigin(0, 0));
```

- [ ] **Step 2: Typecheck, then commit**

Run: `npm run typecheck` — expected clean.

```bash
git add src/scenes/ArchersScene.ts
git commit -m "Archers: show each archer's ability on its card"
```

---

### Task 6: Play it, docs, ship

- [ ] **Step 1: Browser checks** (`?profile=ab`; give yourself archers with the dev tools the README lists, or the admin grant on the emulator)
  1. Practice as ADVENTURER: body hits fill the ring; at full it pulses; tap (or E) arms it; the sway slows almost to a stop; the shot fires normally; the ring empties.
  2. As a Rare (RANGER): armed draw shows the long dotted path even with Aim assist off.
  3. As an Epic (SHADOW): the armed arrow flies straight through wind; body damage number is ~30% bigger; a headshot still just kills.
  4. As a Legendary (PHOENIX): three arrows fan out; each can hit; ghosts/pins (if hooks 1–2 are in) behave.
  5. The computer with an Epic/Legendary archer arms and uses its ability once its meter fills.
  6. Dying gives a quarter ring; the meter carries into the next round; a new match starts empty.
  7. Archer detail popup shows the ability name and line.
  8. Two tabs (local hub): a Split Shot and a Heavy Arrow from the guest land the same on both screens; HP and rings match on both; a tab on the old build (`sa-3`) is not matched with `sa-4`.

- [ ] **Step 2: Docs (same change)**
  - `PROJECT_DOCUMENTATION.md` §3 new row: `| Archer abilities (Steady Aim / Hawk Eye / Heavy Arrow / Split Shot by rarity), meter, arm button ([plan](../docs/superpowers/plans/2026-12-16-hook-3-abilities.md)) | 🟡 | Built <date>; protocol sa-4. Unit + online-referee tests; browser: <what you saw>. Bot calibration (duelSim) predates abilities. Not played on a phone |`
  - §4 Combat: a new **Abilities** paragraph — one per rarity (the four, with their effects), meter fills with HP taken (+25 on death), carries across rounds, empty at match start, arm then shoot, headshots still always kill, the computer arms Heavy and Split only.
  - §5 Formulas: `meter += hp taken (shooter), +25 (victim on death), cap 100 · Heavy: wind ×0, body/leg ×1.3 · Split: 3 arrows at 0°, +5°, −5° · Steady: sway ×0.15 while armed · Hawk Eye: preview 3 s`.
  - `ONLINE_AND_ACCOUNTS.md` §2: protocol `sa-4` — `fire.ability`, `hit.meters`, `meter` message, `RoomMatchState.meters`; the host rejects an ability shot whose meter isn't full or whose ability isn't the archer's; split arrows are `<id>`, `<id>b`, `<id>c`.
  - `ECONOMY.md` §4: one line — "Each rarity brings an ability (PROJECT_DOCUMENTATION §4): Common Steady Aim, Rare Hawk Eye, Epic Heavy Arrow, Legendary Split Shot."
  - `QA_TEST_PLAN.md`: §5 cases 1–6, §7 case 8, §11 case 7 (P1); run log §18.
  - `DECISIONS.md` new entry **"Archer abilities"**: one per rarity (no data change, no function redeploy); headshot-kills rule kept as the counterweight; the computer arms Heavy/Split only (Steady breaks the human-style planner, Hawk Eye is useless to it — a disguised bot with a Common never uses its ability, a known tell); protocol bump splits old and new builds; tunables in `abilities.ts`, to be tuned after play-testing.

- [ ] **Step 3: Gate**

Run: `npm run typecheck && npm test` — pass.

```bash
git add ../Documentation ../phaser-game/docs
git commit -m "Abilities: rules, formulas, protocol sa-4, QA cases and run, DECISIONS entry"
```

- [ ] **Step 4: Ship (CLAUDE.md §5)**

Merge `hook-abilities` into `main`, re-run the gate on the merged result, delete the branch, secret scan, `git push origin main`. **Nothing to deploy** (`functions/` and `src/economy/` untouched). The report must say: protocol `sa-4` means phones on the current Play build won't be matched with the new build until the owner ships it.
