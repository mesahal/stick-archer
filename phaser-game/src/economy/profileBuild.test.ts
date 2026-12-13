import { describe, expect, it } from 'vitest';
import { BOT_COUNT, makeBot } from './bots';
import { ARCHER_IDS, MAX_ARCHER_LEVEL } from './data';
import { DAY_MS } from './economy';
import { PlayerProfile } from './profile';
import { profileOfBot, profileOfPlayer } from './profileBuild';
import { freshSnapshot } from './snapshot';

const T = DAY_MS * 20_000 + 12 * 3_600_000;

/** The type tree of a value: same keys, same primitive types, arrays by element type. */
function shape(v: unknown): unknown {
  if (Array.isArray(v)) return v.length ? [shape(v[0])] : ['empty'];
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, shape((v as Record<string, unknown>)[k])]));
  return v === null ? 'null' : typeof v;
}

function playerLike(): PlayerProfile {
  const s = freshSnapshot();
  s.level = 12; s.wins = 40; s.losses = 30; s.character = 'ranger';
  s.eco.archers.ranger = { owned: true, level: 4, cards: 0 };
  s.eco.totals.headshots = 90;
  s.recent = [{ opponent: 'Zed', scores: [5, 3], won: true, at: T - 1000 }];
  return profileOfPlayer('u'.repeat(28), s, { name: 'Alex', photo: null, country: 'BD', joinedAt: T - 30 * DAY_MS, weekRank: null, presence: { state: 'online', lastSeen: T }, linked: false });
}
function botLike(n = 3): PlayerProfile {
  const b = makeBot(n, T);
  return profileOfBot(b.id, b.doc, { now: T, weekRank: null });
}

describe('profile contract', () => {
  it('a bot and a player produce the same fields and types', () => {
    expect(shape(botLike())).toEqual(shape(playerLike()));
  });

  it('has no bot flag anywhere', () => {
    const text = JSON.stringify(botLike()).toLowerCase();
    expect(text).not.toContain('"isbot"');
    expect(Object.keys(botLike())).not.toContain('bot');
  });

  it('every bot profile stays inside the ranges real players produce', () => {
    for (let n = 0; n < BOT_COUNT; n++) {
      const p = botLike(n);
      expect(p.uid).toMatch(/^[A-Za-z0-9]{28}$/);
      expect(p.power).toBeGreaterThanOrEqual(100);
      expect(p.archerLevel).toBeGreaterThanOrEqual(1);
      expect(p.archerLevel).toBeLessThanOrEqual(MAX_ARCHER_LEVEL);
      expect(p.collection.archers.every((a) => ARCHER_IDS.includes(a.id))).toBe(true);
      expect(p.collection.bows).toContain('training');
      expect(p.collection.arrows).toContain('wooden');
      expect(p.recent.length).toBeLessThanOrEqual(10);
      expect(p.photo).toBeNull();
      expect(p.joinedAt).toBeLessThan(T);
      expect(['online', 'match', 'offline']).toContain(p.presence.state);
    }
  });

  it('a player profile carries only what is public', () => {
    const text = JSON.stringify(playerLike());
    for (const secret of ['coins', 'gems', 'email', 'rewardedMatchIds', 'tickets']) expect(text).not.toContain(`"${secret}"`);
  });

  it('presence: a lapsed or sleeping bot is offline with its real last-seen time', () => {
    const lapsed = makeBot(0, T).doc;
    const p = profileOfBot('x'.repeat(28), { ...lapsed, lapsed: true, lastSeen: T - 5 * DAY_MS }, { now: T, weekRank: null });
    expect(p.presence).toEqual({ state: 'offline', lastSeen: T - 5 * DAY_MS });
  });
});
