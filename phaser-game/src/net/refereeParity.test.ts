import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DAMAGE } from '../config';
import type { ZoneName } from '../game/ballistics';
import { HEAVY, hitDamage } from '../game/abilities';
import { OnlineMatch, MatchView } from './match';
import { PLAYER_TTL_MS, PROTOCOL_VERSION, ROUND_LEAD_MS } from './protocol';
import { makeNet } from './testkit';

/**
 * O3: the local referee (GameScene) and the online host (net/match.ts) must agree on what a hit
 * does. Both call `hitDamage`; this checks that the online host's HIT matches the rules written
 * out here from ECONOMY.md §4.2, and that the scene still goes through the same function.
 */
const ZONES: ZoneName[] = ['head', 'body', 'legs'];
const ABILITIES = [undefined, 'steady', 'hawkeye', 'heavy', 'split'] as const;
const BOWS = { 0: { x: -5, y: 0 }, 1: { x: 5, y: 0 } } as const;

/** The rule, spelled out with no shared code. */
function spec(zone: ZoneName, dmgMul: number, hp: number, ability?: string) {
  if (zone === 'head') return hp;
  const base = Math.round((zone === 'body' ? 30 : 15) * dmgMul);
  return ability === 'heavy' ? Math.round(base * 1.3) : base;
}

describe('hitDamage (the one formula)', () => {
  it('matches the written rule for every zone, ability and archer strength', () => {
    expect(DAMAGE).toEqual({ head: 100, body: 30, limb: 15 });
    expect(HEAVY.dmgMul).toBe(1.3);
    for (const zone of ZONES)
      for (const ability of ABILITIES)
        for (const mul of [1, 1.09, 1.3, 1.53])
          for (const hp of [100, 145, 193, 12])
            expect(hitDamage(zone, mul, hp, ability), `${zone} ${ability} x${mul} hp${hp}`).toBe(spec(zone, mul, hp, ability));
  });
});

describe('online host damage equals the rule', () => {
  const view = (hits: { dmg: number }[]): MatchView => new Proxy({ hit: (m: { dmg: number }) => hits.push(m) } as unknown as MatchView, { get: (t, k) => (k in t ? (t as any)[k] : () => {}) });

  for (const [shooterChar, victimChar] of [['adventurer', 'adventurer'], ['phoenix', 'adventurer']] as const)
    it(`${shooterChar} shooting ${victimChar}: every zone`, async () => {
      for (const zone of ZONES) {
        {
          const net = makeNet();
          const a = net.client();
          const b = net.client();
          await Promise.all([a.connect('host'), b.connect('guest'), net.step(100)]);
          const prof = (uid: string, character: any) => ({ uid, name: uid, level: 10, character, archerLevel: 10 });
          const ja = a.joinRandomOrCreate({ version: PROTOCOL_VERSION, ttlMs: PLAYER_TTL_MS, props: { ...prof('host', shooterChar) } });
          await net.step(100);
          const jb = b.joinRandomOrCreate({ version: PROTOCOL_VERSION, ttlMs: PLAYER_TTL_MS, props: { ...prof('guest', victimChar) } });
          await net.step(100);
          await ja;
          await jb;
          const hits: { dmg: number }[] = [];
          const host = new OnlineMatch(a, prof('host', shooterChar), view(hits), (s) => BOWS[s]);
          const guest = new OnlineMatch(b, prof('guest', victimChar), view([]), (s) => BOWS[s]);
          host.begin();
          for (let e = 0; e < ROUND_LEAD_MS + 200; e += 50) { await net.step(50); host.update(0); guest.update(0); }
          // Arm the ability only when the meter allows; otherwise fire plain and compare to the plain rule.
          const id = host.localFire(BOWS[0], { x: 15, y: 2 }, undefined)!;
          await net.step(150);
          host.reportHit(id, 1, zone);
          await net.step(100);
          const victimHp = host.statsOf(1).maxHp;
          expect(hits.at(-1)?.dmg, `${zone}`).toBe(spec(zone, host.statsOf(0).dmg, victimHp));
        }
      }
    });
});

describe('the local referee uses the same function', () => {
  it('GameScene resolves damage through hitDamage and does not carry its own copy of the numbers', () => {
    const src = readFileSync(new URL('../scenes/GameScene.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/hitDamage\(zone, shooter\.stats\.dmg, victim\.hp, a\.ability\)/);
    expect(src).not.toMatch(/DAMAGE\.(body|limb)/);
    const net = readFileSync(new URL('./match.ts', import.meta.url), 'utf8');
    expect(net).toMatch(/hitDamage\(zone, this\.statsOf\(shot\.seat\)\.dmg, this\.state\.hp\[victim\], shot\.ability\)/);
    expect(net).not.toMatch(/DAMAGE\.(body|limb)/);
  });
});
