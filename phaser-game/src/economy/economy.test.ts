import { beforeEach, describe, expect, it } from 'vitest';
import { makeRng } from '../util/math';
import { ARCHERS, CHALLENGES, CHESTS, DEALS, TOURS, matchCoins, SMASH, MAX_ARCHER_LEVEL, upgradeBarDef, upgradeCards, upgradeCoins, WILD_RARITIES } from './data';
import { DAY_MS, defaultEco, Economy, EcoProfile, migrateEco, xpToAdvance } from './economy';
import { LEAGUE_PRIZES, leaguePrize, weekIndex } from './league';
import { STARTER } from './purchases';
import { archerPoints, loadoutNearPower, powerOf, skillOf, statsFor } from './stats';

function setup(seed = 7) {
  let t = DAY_MS * 20_000 + 3_600_000; // a fixed UTC day
  const prof: EcoProfile = {
    coins: 0, gems: 0, level: 1, xp: 0, totalXp: 0, wins: 0, losses: 0, character: 'adventurer',
    rewardedMatchIds: [], activeMatchId: null, localUid: 'u1', eco: defaultEco(),
    lastHourlyClaim: 0, last12hClaim: 0,
  };
  const eco = new Economy(() => prof, () => {}, () => t, makeRng(seed));
  return { prof, eco, advance: (ms: number) => (t += ms) };
}

const win = (extra = {}) => ({ mode: 'online' as const, won: true, scores: [5, 2] as [number, number], headshots: 0, birds: 0, ...extra });

describe('stats and power (ECONOMY.md §4)', () => {
  it('matches the design tables', () => {
    expect(powerOf('adventurer', 1)).toBe(100);
    expect(powerOf('adventurer', 2)).toBe(103);
    expect(powerOf('adventurer', 10)).toBe(127);
    expect(powerOf('phoenix', 10)).toBe(150);
    expect(statsFor('adventurer', 10)).toEqual({ speedMul: expect.closeTo(1.09, 5), windMul: 1, maxHp: 145, dmg: expect.closeTo(1.3, 5), drawTime: 1.5 });
    expect(archerPoints('adventurer', 1)).toEqual({ health: 100, damage: 30, speed: 100 });
    expect(archerPoints('adventurer', 10)).toEqual({ health: 145, damage: 39, speed: 109 });
    expect(archerPoints('phoenix', 10)).toEqual({ health: 193, damage: 46, speed: 115 });
  });

  it('bots are built within ±2% of the target power', () => {
    const r = makeRng(3);
    for (const target of [100, 115, 130, 145]) {
      const l = loadoutNearPower(target, r);
      expect(Math.abs(powerOf(l.id, l.level) - target) / target).toBeLessThanOrEqual(0.02);
    }
  });
});

describe('win streaks', () => {
  it('count wins in a row, a loss resets the current one and keeps the best, practice is ignored', () => {
    const { prof, eco } = setup();
    eco.reportMatch(win());
    eco.reportMatch(win());
    eco.reportMatch(win({ mode: 'cpu' }));
    expect(prof.eco.totals).toMatchObject({ winStreak: 2, bestStreak: 2 });
    eco.reportMatch(win({ won: false, scores: [1, 5] }));
    expect(prof.eco.totals).toMatchObject({ winStreak: 0, bestStreak: 2 });
    eco.reportMatch(win());
    expect(prof.eco.totals).toMatchObject({ winStreak: 1, bestStreak: 2 });
  });
});

describe('current-week stats', () => {
  it('count this week only and reset on Monday', () => {
    const { prof, eco, advance } = setup();
    eco.reportMatch(win({ headshots: 2, scores: [5, 0] }));
    eco.reportMatch(win({ won: false, scores: [1, 5] }));
    expect(prof.eco.weekStats).toEqual({ matches: 2, wins: 1, headshots: 2, flawless: 1, bestStreak: 1 });
    advance(8 * DAY_MS);
    eco.ensureDaily();
    expect(prof.eco.weekStats).toEqual({ matches: 0, wins: 0, headshots: 0, flawless: 0, bestStreak: 0 });
    expect(prof.eco.totals.wins).toBe(1); // all-time stays
  });
});

describe('match rewards', () => {
  it('a win pays 50 coins at tour 1 (100 x its 0.5 multiplier), 100 XP and a chest', () => {
    const { prof, eco } = setup();
    const r = eco.reportMatch(win());
    expect(r).toMatchObject({ coins: 50, xp: 100, chestSlotsFull: false });
    expect(r.chest).not.toBeNull();
    expect(prof.eco.chests.filter(Boolean)).toHaveLength(1);
  });

  it('an XP-only payout keeps XP, record and challenges but pays no coins or chest', () => {
    const { prof, eco } = setup();
    eco.ensureDaily();
    prof.eco.daily.challenges = [{ id: 'win2', progress: 0, claimed: false }];
    const coins = prof.coins;
    const r = eco.reportMatch(win(), { xpOnly: 'pair' });
    expect(r).toMatchObject({ coins: 0, xp: 100, chest: null, limited: 'pair' });
    expect(prof.coins).toBe(coins + r.levelUpCoins); // no match coins; a level-up from the XP still pays its bonus
    expect(prof.wins).toBe(1);
    expect(prof.eco.chests.filter(Boolean)).toHaveLength(0);
    expect(prof.eco.daily.challenges[0].progress).toBe(1);
  });

  it('practice is training only: no coins, XP or chest, and it leaves the record alone', () => {
    const { prof, eco } = setup();
    const before = { coins: prof.coins, xp: prof.xp, wins: prof.wins, losses: prof.losses };
    expect(eco.reportMatch({ ...win(), mode: 'cpu' })).toMatchObject({ coins: 0, xp: 0, chest: null, levelsGained: 0 });
    eco.reportMatch({ ...win(), mode: 'cpu', won: false, scores: [0, 5], matchId: 'p-loss' });
    expect({ coins: prof.coins, xp: prof.xp, wins: prof.wins, losses: prof.losses }).toEqual(before);
    expect(prof.eco.chests.filter(Boolean)).toHaveLength(0);
  });

  it('pays each match id once', () => {
    const { eco } = setup();
    eco.reportMatch(win({ matchId: 'm1' }));
    expect(eco.reportMatch(win({ matchId: 'm1' })).coins).toBe(0);
  });

  it('full chest slots mean no chest', () => {
    const { eco } = setup();
    for (let i = 0; i < 4; i++) eco.reportMatch(win());
    expect(eco.reportMatch(win()).chestSlotsFull).toBe(true);
  });

  it('after 40 rewarded matches a day, matches pay XP only', () => {
    const { eco } = setup();
    for (let i = 0; i < 40; i++) eco.reportMatch({ ...win(), won: false });
    expect(eco.reportMatch(win())).toMatchObject({ coins: 0, capped: true, chest: null });
  });

  it('levels pay 500 × level and every 5th level 10 gems, except level 2 (CL: 20 gems, no coins); level 100 is the cap', () => {
    const { prof, eco } = setup();
    const r = eco.addXp(136 + 240 + 344 + 449); // → level 5
    expect(prof.level).toBe(5);
    expect(r).toMatchObject({ levels: 4, coins: 500 * (3 + 4 + 5), gems: 20 + 10 }); // level 2 pays 20 gems and no coins; level 5 is a milestone
    eco.addXp(10_000_000);
    expect(prof.level).toBe(100);
    expect(prof.xp).toBe(0);
  });

  it('tour multipliers apply once the tour is selected', () => {
    const { prof, eco } = setup();
    prof.level = 10;
    expect(eco.selectTour(3).ok).toBe(true);
    expect(eco.reportMatch(win()).coins).toBe(500); // tour 4 pays 500 on the owner ladder
    prof.level = 2;
    expect(eco.selectTour(1).ok).toBe(false);
  });
});

describe('archers', () => {
  it('unlock by coins or gems only; upgrade needs both cards and coins', () => {
    const { prof, eco } = setup();
    expect(eco.unlock('soldier', 'coins')).toEqual({ ok: false, reason: 'Not enough coins' });
    prof.coins = 5000;
    expect(eco.unlock('soldier', 'coins').ok).toBe(true);
    expect(prof.coins).toBe(0);
    prof.eco.archers.ranger.cards = 999;
    expect(eco.unlock('ranger', 'cards' as never)).toEqual({ ok: false, reason: 'Bad route' }); // cards never unlock
    expect(prof.eco.archers.ranger.owned).toBe(false);
    prof.gems = 1000;
    expect(eco.unlock('shadow', 'gems').ok).toBe(true);
    expect(eco.unlock('knight', 'gems').ok).toBe(false); // rares aren't sold for gems

    const a = prof.eco.archers.adventurer;
    a.cards = upgradeCards('common', 1);
    expect(eco.upgrade('adventurer')).toEqual({ ok: false, reason: 'Not enough coins' });
    prof.coins = upgradeCoins('common', 1);
    expect(eco.upgrade('adventurer')).toEqual({ ok: true, level: 2, points: 10, bonus: { coins: 0, gems: 0 } });
    expect(prof.coins).toBe(0);
  });

  it('cards for a maxed archer turn into coins', () => {
    const { prof, eco } = setup();
    prof.eco.archers.adventurer.level = MAX_ARCHER_LEVEL;
    prof.eco.chests[0] = { tier: 'basic', startedAt: 1, mult: 1 };
    const r = eco.openChest(0);
    expect(r.ok).toBe(true);
    if (r.ok) {
      const advCards = r.contents.cards.adventurer ?? 0;
      expect(r.contents.overflowCoins).toBe(advCards * 50);
    }
    expect(prof.eco.archers.adventurer.cards).toBe(0);
  });

  it("can't select an archer you don't own", () => {
    const { eco } = setup();
    expect(eco.selectArcher('phoenix').ok).toBe(false);
  });
});

describe('chests', () => {
  it('one unlocks at a time, opens when the timer ends, or skips for gems', () => {
    const { prof, eco, advance } = setup();
    eco.reportMatch(win());
    eco.reportMatch(win());
    expect(eco.startChest(0).ok).toBe(true);
    expect(eco.startChest(1)).toEqual({ ok: false, reason: 'Another chest is unlocking' });
    const tier = prof.eco.chests[0]!.tier;
    expect(eco.openChest(0).ok).toBe(false);
    advance(CHESTS[tier].minutes * 60_000);
    const opened = eco.openChest(0);
    expect(opened.ok).toBe(true);
    if (opened.ok) {
      const cardCount = Object.values(opened.contents.cards).reduce((a, b) => a + (b ?? 0), 0);
      expect(cardCount).toBe(CHESTS[tier].cards);
    }
    // Gems can't skip a chest's timer (halal rule 2): the only ways in are waiting or, later, an ad.
    expect((eco as unknown as Record<string, unknown>).skipChest).toBeUndefined();
    expect((eco as unknown as Record<string, unknown>).skipCost).toBeUndefined();
  });

  it('a chest keeps the unlock time it started with; one started before the CL resize keeps its old, shorter timer', () => {
    const { prof, eco, advance } = setup();
    prof.eco.chests[0] = { tier: 'basic', startedAt: 0, mult: 1 };
    expect(eco.chestRemainingMs(0)).toBe(CHESTS.basic.minutes * 60_000); // waiting: today's table (3 h)
    eco.startChest(0);
    expect(prof.eco.chests[0]!.ms).toBe(CHESTS.basic.minutes * 60_000);
    // A save from before parity slice (c): started 20 minutes ago, no `ms`; the old Silver time was 15 minutes.
    prof.eco.chests[1] = { tier: 'basic', startedAt: 0, mult: 1 };
    prof.eco.chests[0] = null;
    prof.eco.chests[1] = { tier: 'basic', startedAt: eco['now']() - 20 * 60_000, mult: 1 };
    expect(eco.chestState(1)).toBe('ready');
    advance(1);
  });

  const rarityCounts = (c: ReturnType<typeof eco0.rollChest>) => {
    const out: Record<string, number> = {};
    for (const [id, n] of Object.entries(c.cards)) out[ARCHERS[id as keyof typeof ARCHERS].rarity] = (out[ARCHERS[id as keyof typeof ARCHERS].rarity] ?? 0) + n!;
    return out;
  };
  const eco0 = setup(5).eco;

  it('the card total is always the chest size, whatever the rarity rolls', () => {
    for (const tier of Object.keys(CHESTS) as (keyof typeof CHESTS)[]) {
      for (let i = 0; i < 200; i++) {
        const c = eco0.rollChest(tier, 1);
        expect(Object.values(c.cards).reduce((a, b) => a + b!, 0)).toBe(CHESTS[tier].cards);
      }
    }
  });

  it('a Basic chest is Common cards, with a per-pack chance (17% Rare, 1% Epic) of one better card', () => {
    const N = 4000;
    let rare = 0, epic = 0;
    for (let i = 0; i < N; i++) {
      const r = rarityCounts(eco0.rollChest('basic', 1));
      expect(r.legendary ?? 0).toBe(0);
      expect(r.rare ?? 0).toBeLessThanOrEqual(1);
      expect(r.epic ?? 0).toBeLessThanOrEqual(1);
      if (r.rare) rare++;
      if (r.epic) epic++;
    }
    expect(rare / N).toBeGreaterThan(0.14);
    expect(rare / N).toBeLessThan(0.20);
    expect(epic / N).toBeLessThan(0.025);
  });

  it('a Gold (Deluxe) chest has a Rare 70% of the time; a Platinum (Elite) chest always has one', () => {
    const N = 3000;
    let goldRare = 0;
    for (let i = 0; i < N; i++) {
      if (rarityCounts(eco0.rollChest('silver', 1)).rare) goldRare++;
      expect(rarityCounts(eco0.rollChest('gold', 1)).rare).toBeGreaterThanOrEqual(1);
    }
    expect(goldRare / N).toBeGreaterThan(0.66);
    expect(goldRare / N).toBeLessThan(0.74);
  });

  it('gems fall inside each chest\'s range', () => {
    for (const tier of Object.keys(CHESTS) as (keyof typeof CHESTS)[]) {
      const seen = new Set<number>();
      for (let i = 0; i < 200; i++) {
        const g = eco0.rollChest(tier, 1).gems;
        expect(g).toBeGreaterThanOrEqual(CHESTS[tier].gems);
        expect(g).toBeLessThanOrEqual(CHESTS[tier].gemsMax ?? CHESTS[tier].gems);
        seen.add(g);
      }
      if (CHESTS[tier].gemsMax) expect(seen.size).toBeGreaterThan(1);
    }
  });

  it('each deal can be bought once a day; a refresh costs 20 gems once', () => {
    const { prof, eco, advance } = setup();
    prof.coins = 50_000;
    expect(eco.buyPickCards('ranger')).toEqual({ ok: true, cards: 6 });
    expect(eco.buyPickCards('ranger').ok).toBe(false);
    prof.gems = 20;
    expect(eco.refreshDeals().ok).toBe(true);
    expect(eco.buyPickCards('ranger').ok).toBe(true);
    expect(eco.refreshDeals().ok).toBe(false);
    advance(DAY_MS);
    expect(eco.buyPickCards('ranger').ok).toBe(true);
  });

  it('daily challenges progress from matches and pay once', () => {
    const { prof, eco } = setup();
    eco.ensureDaily();
    prof.eco.daily.challenges = [{ id: 'win2', progress: 0, claimed: false }, { id: 'hs5', progress: 0, claimed: false }, { id: 'play5', progress: 0, claimed: false }];
    eco.reportMatch(win({ headshots: 3 }));
    eco.reportMatch({ ...win(), mode: 'cpu', headshots: 9 }); // practice counts for nothing
    expect(eco.claimChallenge('win2').ok).toBe(false);
    eco.reportMatch(win({ headshots: 2 }));
    const coins = prof.coins;
    expect(eco.claimChallenge('win2')).toMatchObject({ ok: true, coins: 500 });
    expect(eco.claimChallenge('hs5')).toMatchObject({ ok: true, coins: 700 });
    expect(eco.claimChallenge('win2').ok).toBe(false);
    expect(prof.coins).toBe(coins + 1200);
    expect(prof.eco.daily.challenges[2].progress).toBe(2); // practice isn't a "play" either
  });

  it('challenge defs carry points and a description', () => {
    const { eco } = setup();
    expect(eco.challengeDef('win2')).toMatchObject({ points: CHALLENGES.dailyPoints });
    expect(eco.challengeDef('win2').desc.length).toBeGreaterThan(5);
    expect(eco.challengeDef('w_win15').points).toBe(CHALLENGES.weeklyPoints);
  });

  it('a fresh eco starts with no points, no packs and no swaps used', () => {
    const e = defaultEco();
    expect(e).toMatchObject({ points: 0, packsReady: 0 });
    expect(e.daily.swaps).toBe(0);
  });

  it('migrates the old once-a-day flag: rerolled true means one swap used', () => {
    const old = { daily: { challenges: [], rerolled: true, matches: 0, practice: 0, spun: false, smash: null } } as never;
    expect(migrateEco(old, false).daily.swaps).toBe(1);
    expect(migrateEco({ daily: { rerolled: false } } as never, false).daily.swaps).toBe(0);
    expect('rerolled' in migrateEco(old, false).daily).toBe(false);
    expect(migrateEco({ points: 120.7, packsReady: 2 } as never, false)).toMatchObject({ points: 120, packsReady: 2 });
  });

  it('points and packs survive the day roll; swaps reset', () => {
    const { prof, eco, advance } = setup();
    eco.ensureDaily();
    prof.eco.points = 130;
    prof.eco.packsReady = 1;
    prof.eco.daily.swaps = 2;
    advance(DAY_MS);
    eco.ensureDaily();
    expect(prof.eco).toMatchObject({ points: 130, packsReady: 1 });
    expect(prof.eco.daily.swaps).toBe(0);
  });

  it('the free swap is used once; a second plain swap is refused', () => {
    const { prof, eco } = setup();
    eco.ensureDaily();
    const first = prof.eco.daily.challenges[0].id;
    expect(eco.rerollChallenge(first).ok).toBe(true);
    expect(prof.eco.daily.challenges[0].id).not.toBe(first);
    expect(prof.eco.daily.challenges[0].progress).toBe(0);
    expect(prof.eco.daily.swaps).toBe(1);
    expect(eco.rerollChallenge(prof.eco.daily.challenges[1].id)).toMatchObject({ ok: false, reason: 'Watch an ad to swap again' });
  });

  it('a finished, a claimed or the weekly challenge cannot be swapped', () => {
    const { prof, eco } = setup();
    eco.ensureDaily();
    prof.eco.daily.challenges = [
      { id: 'win2', progress: 2, claimed: false },
      { id: 'hs5', progress: 5, claimed: true },
      { id: 'play5', progress: 1, claimed: false },
    ];
    expect(eco.rerollChallenge('win2').ok).toBe(false);
    expect(eco.rerollChallenge('hs5').ok).toBe(false);
    expect(eco.rerollChallenge(prof.eco.weekly.id).ok).toBe(false);
    expect(prof.eco.daily.swaps).toBe(0);
    expect(eco.rerollChallenge('play5').ok).toBe(true);
  });

  it('claiming adds points; the bar turns 500 points into a pack and keeps the overflow', () => {
    const { prof, eco } = setup();
    eco.ensureDaily();
    prof.eco.points = 490;
    prof.eco.daily.challenges = [{ id: 'win2', progress: 2, claimed: false }, { id: 'hs5', progress: 0, claimed: false }, { id: 'play5', progress: 0, claimed: false }];
    expect(eco.claimChallenge('win2')).toMatchObject({ ok: true, points: CHALLENGES.dailyPoints });
    expect(prof.eco).toMatchObject({ points: 5, packsReady: 1 });
  });

  it('a weekly claim adds 40 points', () => {
    const { prof, eco } = setup();
    eco.ensureDaily();
    prof.eco.weekly.progress = eco.challengeDef(prof.eco.weekly.id).target;
    eco.claimChallenge(prof.eco.weekly.id);
    expect(prof.eco.points).toBe(CHALLENGES.weeklyPoints);
  });

  it('opening a challenge pack pays Epic-table contents once and uses up the pack', () => {
    const { prof, eco } = setup();
    expect(eco.openChallengePack()).toMatchObject({ ok: false, reason: 'No pack to open' });
    prof.eco.packsReady = 2;
    const r = eco.openChallengePack();
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.contents.coins).toBeGreaterThan(0);
    expect(Object.values(r.contents.cards).reduce((s, n) => s + (n ?? 0), 0)).toBe(CHESTS.epic.cards);
    expect(prof.eco.packsReady).toBe(1);
    expect(prof.coins).toBe(r.contents.coins);
    expect(prof.eco.totals.chestsOpened).toBe(0); // a pack is not a slot chest
  });

  it('achievements pay once when reached', () => {
    const { prof, eco } = setup();
    expect(eco.claimAchievement('win1').ok).toBe(false);
    eco.reportMatch(win());
    expect(eco.claimAchievement('win1')).toMatchObject({ ok: true, gems: 5 });
    expect(eco.claimAchievement('win1').ok).toBe(false);
    expect(prof.gems).toBe(5);
  });
});

describe('timed chests', () => {
  it('the hourly reward pays once per cooldown on the engine clock', () => {
    const { prof, eco, advance } = setup();
    expect(eco.claimTimedChest('hourly')).toEqual({ ok: true, coins: 100, gems: 0 });
    expect(prof.coins).toBe(100);
    expect(eco.claimTimedChest('hourly').ok).toBe(false);
    advance(60 * 60 * 1000);
    expect(eco.claimTimedChest('hourly').ok).toBe(true);
  });

  it('the 12-hour chest is gone', () => {
    const { eco } = setup();
    expect(eco.claimTimedChest('twelve' as never)).toMatchObject({ ok: false });
  });
});

describe('friendly duels and friend goals', () => {
  it('pay XP only and progress only friend goals', () => {
    const { prof, eco } = setup();
    const r = eco.reportMatch({ mode: 'friend', won: true, scores: [5, 0], headshots: 3, birds: 1 });
    expect(r).toMatchObject({ coins: 0, xp: 100, chest: null });
    expect(prof.eco.totals).toMatchObject({ friendWins: 1, wins: 0, headshots: 0 });
  });

  it('friend challenges are rolled only with social features on', () => {
    const { eco, prof } = setup();
    for (let d = 0; d < 60; d++) {
      prof.eco.day = 0;
      eco.ensureDaily();
      expect(prof.eco.daily.challenges.some((c) => ['friend1', 'gift3'].includes(c.id))).toBe(false);
    }
  });
});

describe('friend challenges need a friend (QA B5)', () => {
  const FRIEND_GOALS = ['friend1', 'gift3'];
  const socialSetup = () => {
    let t = DAY_MS * 20_000 + 3_600_000;
    const prof: EcoProfile = {
      coins: 0, gems: 0, level: 1, xp: 0, totalXp: 0, wins: 0, losses: 0, character: 'adventurer',
      rewardedMatchIds: [], activeMatchId: null, localUid: 'u1', eco: defaultEco(),
      lastHourlyClaim: 0, last12hClaim: 0,
    };
    const eco = new Economy(() => prof, () => {}, () => t, makeRng(3), () => true);
    return { prof, eco, nextDay: () => (t += DAY_MS) };
  };
  const rolledOver60Days = (friends: number) => {
    const { prof, eco, nextDay } = socialSetup();
    prof.eco.totals.friends = friends;
    const seen = new Set<string>();
    for (let d = 0; d < 60; d++) {
      nextDay();
      eco.ensureDaily();
      prof.eco.daily.challenges.forEach((c) => seen.add(c.id));
      eco.rerollChallenge(prof.eco.daily.challenges[0].id); // the free swap draws from the same pool
      prof.eco.daily.challenges.forEach((c) => seen.add(c.id));
    }
    return seen;
  };

  it('signed in with no friends: never rolled, not even by the free swap', () => {
    const seen = rolledOver60Days(0);
    expect(FRIEND_GOALS.some((id) => seen.has(id))).toBe(false);
  });

  it('with a friend: they can be rolled', () => {
    const seen = rolledOver60Days(1);
    expect(FRIEND_GOALS.some((id) => seen.has(id))).toBe(true);
  });
});

describe('matchCoins (shown on the tour cards)', () => {
  it('pays 0 per match + 100 per win, times the multiplier, rounded', () => {
    expect(matchCoins(1, true)).toBe(100);
    expect(matchCoins(1, false)).toBe(0);
    expect(matchCoins(2.5, true)).toBe(250);
    expect(matchCoins(30, true)).toBe(3000);
    expect(matchCoins(950, true)).toBe(95000);
  });
});

describe('bows and arrows (ECONOMY.md §4.6)', () => {
  it('gear multiplies the archer stats and counts toward Power', () => {
    const s = statsFor('adventurer', 1, { bow: 'dragonbone', arrow: 'starfire' });
    expect(s.drawTime).toBe(1.5);
    expect(s.maxHp).toBe(112);
    expect(s.dmg).toBeCloseTo(1.15, 5);
    expect(s.speedMul).toBe(1.08);
    expect(s.windMul).toBe(0.6);
    // 112 HP, ×1.15 damage, ×1.08 speed and a wind value of 1.1 → 100 × ∛(1.12 × 1.15 × 1.08 × 1.1) ≈ 115
    expect(powerOf('adventurer', 1, { bow: 'dragonbone', arrow: 'starfire' })).toBe(115);
    expect(powerOf('adventurer', 1, { bow: 'training', arrow: 'wooden' })).toBe(100);
  });

  it('the Legendary pair stays under the archer level-10 bonuses', () => {
    const top = statsFor('adventurer', 1, { bow: 'dragonbone', arrow: 'starfire' });
    const lvl10 = statsFor('adventurer', 10);
    expect(top.dmg).toBeLessThan(lvl10.dmg);
    expect(top.speedMul).toBeLessThan(lvl10.speedMul);
  });

  it('equip needs a use left; Starter is always available', () => {
    const { prof, eco } = setup();
    expect(eco.equipBow('falcon').ok).toBe(false);
    expect(eco.equipArrow('wooden').ok).toBe(true);
    eco.addGear({ kind: 'bow', id: 'falcon', n: 2 });
    expect(eco.equipBow('falcon').ok).toBe(true);
    expect(prof.eco.gear.bow).toBe('falcon');
    expect(eco.gear).toEqual({ bow: 'falcon', arrow: 'wooden' });
  });

  it('each match uses 1; at 0 the slot falls back to Starter', () => {
    const { prof, eco } = setup();
    eco.addGear({ kind: 'bow', id: 'falcon', n: 2 });
    eco.addGear({ kind: 'arrow', id: 'steel', n: 1 });
    eco.equipBow('falcon');
    eco.equipArrow('steel');
    expect(eco.useGear()).toEqual({ bow: 'falcon', arrow: 'steel' });
    expect(eco.bowCount('falcon')).toBe(1);
    expect(eco.arrowCount('steel')).toBe(0);
    expect(prof.eco.gear.arrow).toBe('wooden');
    expect(eco.useGear()).toEqual({ bow: 'falcon', arrow: 'wooden' });
    expect(eco.gear).toEqual({ bow: 'training', arrow: 'wooden' });
    expect(eco.useGear()).toEqual({ bow: 'training', arrow: 'wooden' });
    expect(eco.bowCount('training')).toBe(Infinity);
  });

  it('chests hold the gear of their tier: none in Basic, arrows in Gold, a bow and arrows in Platinum (gear first, the rest in extraGear)', () => {
    const { eco } = setup(11);
    expect(eco.rollChest('basic', 1).gear).toBeUndefined();
    for (let i = 0; i < 100; i++) {
      const gold = eco.rollChest('silver', 1);
      expect(gold.gear?.kind).toBe('arrow');
      expect(gold.extraGear).toBeUndefined();
      expect(gold.gear!.n % 5).toBe(0);
      expect(gold.gear!.n).toBeGreaterThanOrEqual(5);
      expect(gold.gear!.n).toBeLessThanOrEqual(15);
      const plat = eco.rollChest('gold', 1);
      const all = [plat.gear!, ...(plat.extraGear ?? [])];
      expect(all[0].kind).toBe('bow');
      expect(all[1]).toMatchObject({ kind: 'arrow', n: 15 });
      for (const g of all) expect(g.kind === 'bow' ? ['oak', 'ashwood'] : ['iron', 'flint']).toContain(g.id); // Common gear only
    }
  });

  it('opening a chest adds every gear grant to the inventory', () => {
    const { prof, eco } = setup(12);
    prof.eco.chests[0] = { tier: 'gold', startedAt: eco['now']() - 600 * 60_000, mult: 1 };
    const r = eco.openChest(0);
    if (!r.ok) throw new Error(r.reason);
    const grants = [r.contents.gear!, ...(r.contents.extraGear ?? [])];
    const bows = grants.filter((g) => g.kind === 'bow').reduce((a, g) => a + g.n, 0);
    const arrows = grants.filter((g) => g.kind === 'arrow').reduce((a, g) => a + g.n, 0);
    expect(Object.values(prof.eco.gear.bows).reduce((a, b) => a + (b ?? 0), 0)).toBe(bows);
    expect(Object.values(prof.eco.gear.arrows).reduce((a, b) => a + (b ?? 0), 0)).toBe(arrows);
  });

  it('chest gear is picked among every bow and arrow of its rarity', () => {
    const { eco } = setup(12);
    const seen = new Set<string>();
    for (let i = 0; i < 300; i++) for (const g of eco.rollGear('gold')) seen.add(g.id);
    expect([...seen].sort()).toEqual(['ashwood', 'flint', 'iron', 'oak']);
  });

  it('old saves get Starter gear', () => {
    const { prof } = setup();
    expect(prof.eco.gear).toEqual({ bows: {}, arrows: {}, bow: 'training', arrow: 'wooden' });
  });
});

describe('gear deal (ECONOMY.md §9.2 slot 4)', () => {
  it('sells the day\'s bow or arrow uses for coins, once a day', () => {
    const { prof, eco } = setup();
    const d = eco.gearDeal();
    prof.coins = d.coins - 1;
    expect(eco.buyGearDeal().ok).toBe(false);
    prof.coins = d.coins;
    expect(eco.buyGearDeal()).toEqual({ ok: true, uses: d.uses });
    expect(prof.coins).toBe(0);
    expect(d.kind === 'bow' ? eco.bowCount(d.id) : eco.arrowCount(d.id)).toBe(d.uses);
    prof.coins = 1e6;
    expect(eco.buyGearDeal().ok).toBe(false);
  });

  it('an old save with three deal slots and no gear gets a fourth slot and Starter gear', () => {
    const old = { ...defaultEco(), deals: { sold: [true, false, true], refreshes: 0, gemArcher: 'ranger' } } as unknown as Parameters<typeof migrateEco>[0];
    delete (old as { gear?: unknown }).gear;
    const e = migrateEco(old, false);
    expect(e.deals.sold).toEqual([true, false, true, false]);
    expect(e.deals.gear.kind).toBe('bow');
    expect(e.gear).toEqual({ bows: {}, arrows: {}, bow: 'training', arrow: 'wooden' });
  });
});

describe('Spin & Win (ECONOMY.md §9.6)', () => {
  it('one free spin per UTC day; the prize is paid', () => {
    const { prof, eco, advance } = setup(5);
    const before = { coins: prof.coins, gems: prof.gems };
    const r = eco.spin();
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const paid = prof.coins - before.coins + prof.gems - before.gems + Object.values(r.contents.cards).reduce((s, n) => s + n!, 0) + (r.contents.gear?.n ?? 0) + (r.chest ? 1 : 0);
    expect(paid).toBeGreaterThan(0);
    expect(eco.spin().ok).toBe(false);
    expect(eco.spinReady).toBe(false);
    advance(DAY_MS);
    expect(eco.spinReady).toBe(true);
  });

  it('lands on every slice about as often as its odds say', () => {
    const counts = Array(9).fill(0);
    for (let s = 1; s <= 4000; s++) {
      const { eco } = setup(s);
      const r = eco.spin();
      if (r.ok) counts[r.slice]++;
    }
    expect(counts[0] / 4000).toBeCloseTo(0.18, 1);
    expect(counts[1] / 4000).toBeCloseTo(0.22, 1);
    expect(counts[8]).toBeGreaterThan(0);
  });

  it('a chest prize goes into a free slot as the wedge\'s own tier', () => {
    for (let s = 1; s < 800; s++) {
      const t = setup(s);
      const r = t.eco.spin();
      if (r.ok && r.slice === 6) {
        expect(r.chest).toBe('silver'); // the wedge's tier (shown as Gold)
        expect(t.prof.eco.chests.find(Boolean)).toMatchObject({ tier: 'silver', startedAt: 0 });
        return;
      }
    }
    throw new Error('no Gold-chest wedge in 800 seeds');
  });

  it('a chest prize with no free slot pays its contents at once', () => {
    const { prof, eco } = setup();
    prof.eco.chests = prof.eco.chests.map(() => ({ tier: 'basic' as const, startedAt: 0, mult: 1 }));
    for (let s = 1; s < 500; s++) {
      const t = setup(s);
      t.prof.eco.chests = t.prof.eco.chests.map(() => ({ tier: 'basic' as const, startedAt: 0, mult: 1 }));
      const r = t.eco.spin();
      if (r.ok && r.slice === 2) {
        expect(r.chest).toBeNull();
        expect(r.contents.coins).toBe(CHESTS.basic.coins);
        return;
      }
    }
    void eco;
    throw new Error('no chest slice in 500 seeds');
  });
});

describe('Daily Target Smash (ECONOMY.md §9.7)', () => {
  const snap = (prof: EcoProfile & { coins: number; gems: number }) => JSON.stringify([prof.coins, prof.gems, prof.eco.gear, prof.eco.archers]);
  /** Hits one bird a second until the run ends; returns what each hit was. */
  const play = (eco: Economy, advance: (ms: number) => void, stopAfter = Infinity) => {
    const seen: string[] = [];
    for (let i = 0; i < stopAfter; i++) {
      advance(1_000);
      const r = eco.smashHit();
      if (!r.ok) break;
      seen.push(r.outcome);
      if (r.outcome === 'cross' || r.paid) break;
    }
    return seen;
  };

  it('is once a day; a cash-out pays what was won, then the run is done', () => {
    for (let seed = 1; seed < 60; seed++) {
      const { prof, eco, advance } = setup(seed);
      expect(eco.startSmash().ok).toBe(true);
      expect(eco.startSmash().ok).toBe(false);
      expect(eco.smashState).toBe('started');
      if (play(eco, advance, 1)[0] !== 'prize') continue;
      const before = snap(prof);
      const r = eco.claimSmash();
      expect(r.ok && r.contents).toHaveLength(1);
      expect(snap(prof)).not.toBe(before);
      expect(eco.claimSmash().ok).toBe(false);
      expect(eco.smashHit().ok).toBe(false);
      expect(eco.smashState).toBe('done');
      advance(DAY_MS);
      expect(eco.smashState).toBe('ready');
      return;
    }
    throw new Error('no first prize in 60 seeds');
  });

  it('a cross wipes everything won and ends the day; nothing is paid', () => {
    for (let seed = 1; seed < 400; seed++) {
      const { prof, eco, advance } = setup(seed);
      eco.startSmash();
      const before = snap(prof);
      const seen = play(eco, advance);
      if (seen.at(-1) !== 'cross' || seen.length < 2) continue;
      expect(snap(prof)).toBe(before);
      expect(eco.smashState).toBe('done');
      expect(eco.claimSmash().ok).toBe(false);
      return;
    }
    throw new Error('no cross after a prize in 400 seeds');
  });

  it('hides one cross among the first 6 hits: never more than 5 prizes, and it can land on any hit', () => {
    const landedOn = new Set<number>();
    for (let seed = 1; seed < 600; seed++) {
      const { eco, advance } = setup(seed);
      eco.startSmash();
      const seen = play(eco, advance);
      expect(seen.length).toBeLessThanOrEqual(SMASH.birds - 1 + (seen.at(-1) === 'cross' ? 1 : 0));
      if (seen.at(-1) === 'cross') landedOn.add(seen.length);
    }
    // Hits 1–5 can be the cross; surviving all five pays out, so the 6th is never shot.
    expect([...landedOn].sort()).toEqual([1, 2, 3, 4, 5]);
  });

  it('refuses hits faster than arrows can fly; surviving every bird cashes out by itself', () => {
    const { eco } = setup(9);
    eco.startSmash();
    expect(eco.smashHit().ok).toBe(false);
    for (let seed = 1; seed < 4000; seed++) {
      const t = setup(seed);
      t.eco.startSmash();
      const seen = play(t.eco, t.advance);
      if (seen.length === SMASH.birds - 1 && seen.every((o) => o === 'prize')) {
        expect(t.eco.smashState).toBe('done');
        return;
      }
    }
    throw new Error('no clean run in 4000 seeds');
  });
});

describe('shop storefront purchases (all known contents)', () => {
  it('a wild card gives its fixed cards to an archer of that rarity, once a day per rarity', () => {
    const { prof, eco, advance } = setup();
    prof.gems = 599;
    expect(eco.buyWildCard('rare', 'ranger').ok).toBe(false); // 600 gems (CL: 4 Rare cards)
    prof.gems = 2600;
    expect(eco.buyWildCard('rare', 'ranger')).toEqual({ ok: true, cards: 4 });
    expect(prof.gems).toBe(2000);
    expect(prof.eco.archers.ranger.cards).toBe(4);
    expect(eco.buyWildCard('rare', 'hunter').ok).toBe(false); // already bought Rare today
    expect(eco.buyWildCard('epic', 'shadow')).toEqual({ ok: true, cards: 4 }); // 2,000 gems
    expect(prof.gems).toBe(0);
    advance(DAY_MS);
    prof.gems = 600;
    expect(eco.buyWildCard('rare', 'hunter').ok).toBe(true);
  });

  it('a wild card only fits an archer of its own rarity', () => {
    const { prof, eco } = setup();
    prof.gems = 500;
    expect(eco.buyWildCard('epic', 'ranger').ok).toBe(false);
    expect(eco.buyWildCard('common', 'phoenix').ok).toBe(false);
    expect(prof.gems).toBe(500);
  });

  it('a paid refresh keeps the wild-card limits', () => {
    const { prof, eco } = setup();
    prof.gems = 500;
    eco.buyWildCard('rare', 'ranger');
    expect(eco.refreshDeals().ok).toBe(true);
    expect(eco.buyWildCard('rare', 'ranger').ok).toBe(false);
  });

  it('every wild rarity has an archer to receive it', () => {
    for (const r of WILD_RARITIES) expect(Object.values(ARCHERS).some((a) => a.rarity === r)).toBe(true);
  });

  it('coin packs sell fixed coins for gems at a flat rate, no daily limit', () => {
    const { prof, eco } = setup();
    expect(DEALS.coinPacks.map((p) => p.coins / p.gems)).toEqual([50, 50, 50]);
    prof.gems = 99;
    expect(eco.buyCoinPack(0).ok).toBe(false);
    prof.gems = 100 + 500 + 1500;
    expect(eco.buyCoinPack(0)).toEqual({ ok: true, coins: 5000 });
    expect(eco.buyCoinPack(1)).toEqual({ ok: true, coins: 25_000 });
    expect(eco.buyCoinPack(2)).toEqual({ ok: true, coins: 75_000 });
    expect(eco.buyCoinPack(2).ok).toBe(false); // out of gems, not out of stock
    expect(prof.gems).toBe(0);
    expect(prof.coins).toBe(105_000);
    expect(eco.buyCoinPack(3).ok).toBe(false);
    expect(prof.eco.deals.sold[0]).toBe(false); // the daily slot-1 deal is untouched
  });

  it('gear packs sell a chosen bow or arrow for gems in three stacks, no daily limit, never the Starter gear', () => {
    const { prof, eco } = setup();
    prof.gems = 21;
    expect(eco.buyGearPack('bow', 'oak').ok).toBe(false); // Common bow: 5 uses for 22 gems
    prof.gems = 22 + 28;
    expect(eco.buyGearPack('bow', 'oak')).toEqual({ ok: true, uses: 5 });
    expect(eco.bowCount('oak')).toBe(5);
    expect(eco.buyGearPack('arrow', 'steel')).toEqual({ ok: true, uses: 10 }); // Rare arrow: 10 uses for 28 gems
    expect(eco.arrowCount('steel')).toBe(10);
    expect(prof.gems).toBe(0);
    prof.gems = 1000;
    expect(eco.buyGearPack('bow', 'oak', 2)).toEqual({ ok: true, uses: 35 }); // the 35-bat stack, 100 gems
    expect(prof.gems).toBe(900);
    expect(eco.buyGearPack('bow', 'oak', 3).ok).toBe(false);
    prof.coins = 1e6;
    expect(eco.buyGearPack('bow', 'training').ok).toBe(false);
    expect(eco.buyGearPack('arrow', 'wooden').ok).toBe(false);
    expect(eco.buyGearPack('bow', 'oak').ok).toBe(true); // no daily cap
  });

  it('an old save without wild-card flags gets all three unset', () => {
    const old = { ...defaultEco(), deals: { sold: [true, false, true, false], refreshes: 0, gemArcher: 'ranger', gear: { kind: 'bow', id: 'oak' } } } as unknown as Parameters<typeof migrateEco>[0];
    expect(migrateEco(old, false).deals.wild).toEqual([false, false, false]);
  });
});

describe('purchases credited by the engine (ECONOMY.md §11.2)', () => {
  let played = 0;
  const play = (eco: Economy, n: number) => {
    for (let i = 0; i < n; i++, played++) eco.recordResult(`starter-${played}`, played % 2 === 0);
  };
  beforeEach(() => {
    played = 0;
  });

  it('a gem pack adds its gems', () => {
    const { prof, eco } = setup();
    expect(eco.grantPurchase('gems_1400')).toMatchObject({ ok: true, grant: { gems: 1400, coins: 0, cards: 0 }, archerId: null });
    expect(prof.gems).toBe(1400);
  });

  it('the Starter Bundle opens after the 3rd match and not before', () => {
    const { prof, eco } = setup();
    expect(eco.starterOffer()).toEqual({ open: false, bought: false, endsAt: null });
    expect(eco.grantPurchase('starter_bundle').ok).toBe(false);
    play(eco, 2);
    expect(eco.starterOffer().open).toBe(false);
    play(eco, 1);
    const o = eco.starterOffer();
    expect(o.open).toBe(true);
    expect(o.endsAt).toBe(prof.eco.starter.offeredAt! + STARTER.windowMs);
  });

  it('the Starter Bundle is sold once, to the chosen Rare archer, inside its 72 hours', () => {
    const { prof, eco } = setup();
    play(eco, 3);
    const gems = prof.gems;
    const coins = prof.coins;
    expect(eco.grantPurchase('starter_bundle', 'hunter')).toMatchObject({ ok: true, archerId: 'hunter', grant: { gems: 720, coins: 50_000, cards: 50 } });
    expect(prof.gems).toBe(gems + 720);
    expect(prof.coins).toBe(coins + 50_000);
    expect(prof.eco.archers.hunter.cards).toBe(50);
    expect(eco.starterOffer()).toEqual({ open: false, bought: true, endsAt: null });
    expect(eco.grantPurchase('starter_bundle').ok).toBe(false);
  });

  it('a non-Rare or missing archer choice falls back to the first Rare archer not owned', () => {
    const { prof, eco } = setup();
    play(eco, 3);
    expect(eco.grantPurchase('starter_bundle', 'phoenix')).toMatchObject({ ok: true, archerId: 'ranger' });
    expect(prof.eco.archers.ranger.cards).toBe(50);
  });

  it('the Starter Bundle expires 72 hours after the 3rd match', () => {
    const { eco, advance } = setup();
    play(eco, 3);
    advance(STARTER.windowMs - 1);
    expect(eco.starterOffer().open).toBe(true);
    advance(2);
    expect(eco.starterOffer().open).toBe(false);
    expect(eco.grantPurchase('starter_bundle').ok).toBe(false);
  });

  it('an unknown product is refused', () => {
    const { eco } = setup();
    expect(eco.grantPurchase('remove_ads' as never).ok).toBe(false);
  });

  it('a refund notice is cleared by ackRefund; old saves start with none', () => {
    const { prof, eco } = setup();
    prof.eco.refunds.gems = 80;
    expect(eco.ackRefund().ok).toBe(true);
    expect(prof.eco.refunds.gems).toBe(0);
    const old = { ...defaultEco() } as unknown as Parameters<typeof migrateEco>[0];
    delete (old as { starter?: unknown }).starter;
    delete (old as { refunds?: unknown }).refunds;
    const e = migrateEco(old, false);
    expect(e.starter).toEqual({ offeredAt: null, bought: false });
    expect(e.refunds).toEqual({ gems: 0 });
  });
});

describe('Cricket League upgrade steps and skill (parity slice d)', () => {
  it('the upgrade tables carry the steps seen in Cricket League', () => {
    expect([1, 2, 4, 8].map((l) => upgradeCards('common', l))).toEqual([4, 6, 20, 200]); // Lv1→2, 2→3, 4→5, 8→9
    expect(upgradeCoins('common', 8)).toBe(150_000);
    // CL 1.38.0's shipped upgradeTemplates (2026-12-26): card steps, and Common coins from CL's cheapest table.
    // (The 3,000 at Lv2→3 seen earlier was a card on CL's mid Common table.)
    const steps = (r: 'common' | 'rare' | 'epic', f: typeof upgradeCards) => Array.from({ length: 9 }, (_, i) => f(r, i + 1));
    expect(steps('common', upgradeCards)).toEqual([4, 6, 10, 20, 50, 100, 150, 200, 250]);
    expect(steps('rare', upgradeCards)).toEqual([4, 6, 10, 15, 25, 40, 60, 80, 100]);
    expect(steps('epic', upgradeCards)).toEqual([3, 4, 6, 10, 14, 20, 25, 30, 50]);
    expect(steps('common', upgradeCoins)).toEqual([500, 1000, 3000, 8000, 20_000, 40_000, 80_000, 150_000, 220_000]);
    expect(upgradeCards('rare', 1)).toBe(4);
    expect(upgradeCoins('rare', 1)).toBe(50_000);
    expect(upgradeCards('epic', 2)).toBe(4);
    expect(upgradeCoins('epic', 2)).toBe(150_000);
  });

  it('chest timers are Cricket League\'s 3 h / 8 h / 12 h boxes, Epic 12 h', () => {
    expect([CHESTS.basic.minutes, CHESTS.silver.minutes, CHESTS.gold.minutes, CHESTS.epic.minutes]).toEqual([180, 480, 720, 720]);
  });

  it('every table has 9 steps and never gets cheaper going up', () => {
    for (const r of ['common', 'rare', 'epic', 'legendary'] as const) {
      for (let l = 1; l < MAX_ARCHER_LEVEL; l++) expect(upgradeCards(r, l)).toBeGreaterThan(0);
      for (let l = 2; l < MAX_ARCHER_LEVEL; l++) {
        expect(upgradeCards(r, l)).toBeGreaterThanOrEqual(upgradeCards(r, l - 1));
        expect(upgradeCoins(r, l)).toBeGreaterThanOrEqual(upgradeCoins(r, l - 1)); // CL's Epic Lv1→2 and Lv2→3 are both 150,000
      }
      // A rarer archer costs more coins at every level.
    }
    for (const [lo, hi] of [['common', 'rare'], ['rare', 'epic'], ['epic', 'legendary']] as const) {
      for (let l = 1; l < MAX_ARCHER_LEVEL; l++) expect(upgradeCoins(hi, l)).toBeGreaterThan(upgradeCoins(lo, l));
    }
  });

  it('Skill reads on the Cricket League scale: Common 1 → 45, Rare 10 → 68, Epic 20 → 99', () => {
    expect([skillOf('adventurer', 1), skillOf('adventurer', MAX_ARCHER_LEVEL)]).toEqual([1, 45]);
    expect([skillOf('ranger', 1), skillOf('ranger', MAX_ARCHER_LEVEL)]).toEqual([10, 68]);
    expect([skillOf('shadow', 1), skillOf('shadow', MAX_ARCHER_LEVEL)]).toEqual([20, 99]);
    expect([skillOf('phoenix', 1), skillOf('phoenix', MAX_ARCHER_LEVEL)]).toEqual([30, 120]);
    for (let l = 2; l <= MAX_ARCHER_LEVEL; l++) expect(skillOf('ranger', l)).toBeGreaterThan(skillOf('ranger', l - 1));
  });

  it('Skill counts the gear a little, and matchmaking still uses the real strength', () => {
    const gear = { bow: 'dragonbone', arrow: 'starfire' } as const;
    expect(skillOf('adventurer', 1, gear)).toBeGreaterThan(skillOf('adventurer', 1));
    // Both scales put a Common level 10 above a Rare level 1; matching stays on the real strength (`powerOf`).
    expect(powerOf('adventurer', MAX_ARCHER_LEVEL)).toBeGreaterThan(powerOf('ranger', 1));
    expect(skillOf('adventurer', MAX_ARCHER_LEVEL)).toBeGreaterThan(skillOf('ranger', 1));
  });

  it('unlock prices are Cricket League sized (coins), and the gem route is 1,000 / 2,500', () => {
    expect([ARCHERS.soldier, ARCHERS.ranger, ARCHERS.hunter, ARCHERS.knight].map((a) => a.unlockCoins)).toEqual([5000, 50_000, 50_000, 50_000]);
    expect([ARCHERS.shadow.unlockCoins, ARCHERS.phoenix.unlockCoins]).toEqual([150_000, 400_000]);
    expect([ARCHERS.shadow.unlockGems, ARCHERS.phoenix.unlockGems]).toEqual([1000, 2500]);
  });
});

describe('upgrade points bar (parity slice d)', () => {
  const upgradeTimes = (prof: EcoProfile, eco: Economy, id: 'adventurer' | 'ranger', n: number) => {
    const out: ReturnType<Economy['upgrade']>[] = [];
    for (let i = 0; i < n; i++) {
      prof.coins += 1e9;
      prof.eco.archers[id].cards += 1000;
      out.push(eco.upgrade(id));
    }
    return out;
  };

  it('starts empty and shows the first bar', () => {
    const { eco } = setup();
    expect(eco.upgradeBar()).toEqual({ points: 0, target: 30, coins: 0, gems: 5 });
  });

  it('three Common upgrades fill the 30-point bar and pay its listed 5 gems once', () => {
    const { prof, eco } = setup();
    const gems = prof.gems;
    const r = upgradeTimes(prof, eco, 'adventurer', 3);
    expect(r.map((x) => (x.ok ? x.points : 0))).toEqual([10, 10, 10]);
    expect(r.map((x) => (x.ok ? x.bonus.gems : -1))).toEqual([0, 0, 5]);
    expect(prof.gems).toBe(gems + 5);
    expect(eco.upgradeBar()).toMatchObject({ points: 0, target: 150, coins: 2500, gems: 0 });
  });

  it('a Rare upgrade is worth 50 points: it fills the first bar and carries the rest', () => {
    const { prof, eco } = setup();
    prof.eco.archers.ranger.owned = true;
    const [r] = upgradeTimes(prof, eco, 'ranger', 1);
    expect(r).toMatchObject({ ok: true, points: 50, bonus: { coins: 0, gems: 5 } });
    expect(eco.upgradeBar()).toMatchObject({ points: 20, target: 150 });
  });

  it('the later bars pay their listed coins and gems, and the last bar repeats', () => {
    expect(upgradeBarDef(1)).toMatchObject({ points: 150, coins: 2500 });
    expect(upgradeBarDef(2)).toMatchObject({ points: 300, gems: 10 });
    expect(upgradeBarDef(99)).toEqual(upgradeBarDef(4));
    expect(upgradeBarDef(-3)).toEqual(upgradeBarDef(0));
  });

  it('a refused upgrade adds no points; an old save loads with an empty bar', () => {
    const { prof, eco } = setup();
    expect(eco.upgrade('adventurer').ok).toBe(false);
    expect(eco.upgradeBar().points).toBe(0);
    const old = defaultEco() as Partial<ReturnType<typeof defaultEco>>;
    delete old.upgrade;
    expect(migrateEco(old, false).upgrade).toEqual({ points: 0, bar: 0 });
    expect(migrateEco({ upgrade: { points: -4, bar: 2.9 } } as never, false).upgrade).toEqual({ points: 0, bar: 2 });
    void prof;
  });
});

describe('account XP curve and level cap (parity slice e)', () => {
  it('goes 136, 240, 344… and is about 10,000 at level 85 (Cricket League)', () => {
    expect([1, 2, 3].map(xpToAdvance)).toEqual([136, 240, 344]);
    expect(Math.abs(xpToAdvance(85) - 10_000)).toBeLessThan(100);
    for (let l = 2; l <= 100; l++) expect(xpToAdvance(l)).toBeGreaterThan(xpToAdvance(l - 1));
  });

  it('no level costs less than before, so a saved level and its XP stay valid and nobody loses a level', () => {
    for (let l = 1; l < 100; l++) expect(xpToAdvance(l)).toBeGreaterThanOrEqual(100 + (l - 1) * 50);
  });

  it('a player at the old cap (level 50, nothing banked) keeps climbing to the new one', () => {
    const { prof, eco } = setup();
    prof.level = 50;
    prof.xp = 0;
    eco.addXp(xpToAdvance(50));
    expect(prof.level).toBe(51);
    expect(prof.xp).toBe(0);
  });

  it('past level 100, each XP pays 10 coins and the level stays', () => {
    const { prof, eco } = setup();
    prof.level = 100;
    const coins = prof.coins;
    const r = eco.addXp(250);
    expect(prof.level).toBe(100);
    expect(r).toMatchObject({ levels: 0, coins: 2500 });
    expect(prof.coins).toBe(coins + 2500);
    expect(prof.xp).toBe(0);
  });

  it('level 45 takes about twice the XP of the pre-parity curve (53,900)', () => {
    let total = 0;
    for (let l = 1; l < 45; l++) total += xpToAdvance(l);
    expect(total).toBe(108_654);
  });
});

describe('weekly league prizes (parity slice g)', () => {
  it('pays Cricket League\'s League-tab coins for the places on the board', () => {
    expect([1, 2, 3, 6, 7, 20].map(leaguePrize)).toEqual([5000, 2500, 1000, 1000, 250, 250]);
    expect([0, 21, 99, -1, NaN].map(leaguePrize)).toEqual([0, 0, 0, 0, 0]);
    expect(LEAGUE_PRIZES.at(-1)!.upTo).toBe(20); // the board shows 20 rows
  });

  it('pays last week\'s place once, and nothing for an open, old or unpaid week', () => {
    const { prof, eco } = setup();
    const week = weekIndex(DAY_MS * 20_000 + 3_600_000) - 1; // the test clock's last week
    const coins = prof.coins;
    expect(eco.leagueClaimable()).toBe(true);
    expect(eco.claimLeaguePrize(week + 1, 1, 9)).toMatchObject({ ok: false }); // this week is still open
    expect(eco.claimLeaguePrize(week - 1, 1, 9)).toMatchObject({ ok: false }); // too old
    expect(eco.claimLeaguePrize(week, 1, 2)).toMatchObject({ ok: false }); // under 3 wins
    expect(eco.claimLeaguePrize(week, 21, 9)).toMatchObject({ ok: false, reason: 'No prize for that place' });
    expect(prof.coins).toBe(coins);
    expect(eco.claimLeaguePrize(week, 2, 9)).toEqual({ ok: true, coins: 2500, rank: 2 });
    expect(prof.coins).toBe(coins + 2500);
    expect(eco.claimLeaguePrize(week, 1, 9)).toMatchObject({ ok: false, reason: 'Already collected' });
    expect(eco.leagueClaimable()).toBe(false);
  });

  it('an old save loads with nothing collected', () => {
    const old = defaultEco() as Partial<ReturnType<typeof defaultEco>>;
    delete old.league;
    expect(migrateEco(old, false).league).toEqual({ claimedWeek: -1 });
    expect(migrateEco({ league: { claimedWeek: 2920.7 } } as never, false).league).toEqual({ claimedWeek: 2920 });
    expect(migrateEco({ league: { claimedWeek: 'x' } } as never, false).league).toEqual({ claimedWeek: -1 });
  });
});

describe('numbers seen in a live Cricket League first session (parity slice h)', () => {
  it('a loss pays 50 XP and a win 100 (the loss was seen; the win is an estimate)', () => {
    const { prof, eco } = setup();
    expect(eco.reportMatch({ ...win(), won: false, scores: [2, 5] }).xp).toBe(50);
    expect(prof.xp).toBe(50);
    expect(eco.reportMatch(win()).xp).toBe(100);
  });

  it('three losses take a new account to level 2 with 14 XP banked, 20 gems and no level-up coins, as in CL', () => {
    const { prof, eco } = setup();
    const gems = prof.gems;
    const coins = prof.coins;
    for (let i = 0; i < 3; i++) eco.reportMatch({ ...win(), won: false, scores: [2, 5], matchId: `m${i}` });
    expect(prof.level).toBe(2);
    expect(prof.xp).toBe(14); // the bar read 14/240
    expect(prof.gems).toBe(gems + 20);
    expect(prof.coins).toBe(coins); // a loss pays no coins and level 2 pays none
  });

  it('the tours unlock at levels 1 / 3 / 5 / 8 / 10 / 12 / 14 / 16, as in CL', () => {
    expect(TOURS.map((t) => t.level)).toEqual([1, 3, 5, 8, 10, 12, 14, 16]);
    const { prof, eco } = setup();
    prof.level = 4;
    expect(eco.unlockedTours()).toBe(2);
    prof.level = 5;
    expect(eco.unlockedTours()).toBe(3);
    prof.level = 8;
    expect(eco.unlockedTours()).toBe(4);
    prof.level = 16;
    expect(eco.unlockedTours()).toBe(8);
  });

  it('a level-2 reward is the only seen one; the next levels keep 500 × level coins', () => {
    const { prof, eco } = setup();
    prof.level = 2;
    prof.xp = 0;
    const coins = prof.coins;
    const r = eco.addXp(xpToAdvance(2));
    expect(prof.level).toBe(3);
    expect(r).toMatchObject({ coins: 1500, gems: 0 });
    expect(prof.coins).toBe(coins + 1500);
  });
});

describe('tour prize ladder (owner, 2026-12-14) and tours 5-8 (phase A)', () => {
  const win = (t: { matchMult: number }) => matchCoins(t.matchMult, true);

  it('has eight tours that unlock at CL levels and pay 50 / 100 / 200 / 500 / 1,000 / 2,000 / 5,000 / 10,000 coins a win', () => {
    expect(TOURS).toHaveLength(8);
    expect(TOURS.map((t) => t.level)).toEqual([1, 3, 5, 8, 10, 12, 14, 16]);
    expect(TOURS.map(win)).toEqual([50, 100, 200, 500, 1000, 2000, 5000, 10000]);
  });

  it('keeps every tour above the last in level, coin multiplier and win prize (steps of at most 2.5x)', () => {
    for (let i = 1; i < TOURS.length; i++) {
      expect(TOURS[i]!.level).toBeGreaterThan(TOURS[i - 1]!.level);
      expect(TOURS[i]!.mult).toBeGreaterThan(TOURS[i - 1]!.mult);
      expect(win(TOURS[i]!)).toBeGreaterThan(win(TOURS[i - 1]!));
      expect(win(TOURS[i]!) / win(TOURS[i - 1]!)).toBeLessThanOrEqual(2.5);
    }
    // Tour 8 earns 20 times tour 4: the top of the ladder is where coin-bought items come in reach.
    expect(win(TOURS[7]!) / win(TOURS[3]!)).toBe(20);
  });

  it('gives every tour its own arena art key', () => {
    expect(TOURS.map((t) => t.bg)).toEqual(['arena_forest', 'arena_canyon', 'arena_fortress', 'arena_duel', 'arena_frozen', 'arena_ruins', 'arena_volcano', 'arena_sky']);
    expect(new Set(TOURS.map((t) => t.bg)).size).toBe(8);
  });
});
