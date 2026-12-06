import { describe, expect, it } from 'vitest';
import { makeRng } from '../util/math';
import { ARCHERS, CHESTS, matchCoins, MAX_ARCHER_LEVEL, upgradeCards, upgradeCoins } from './data';
import { DAY_MS, defaultEco, Economy, EcoProfile, migrateEco } from './economy';
import { archerPoints, loadoutNearPower, powerOf, statsFor } from './stats';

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

describe('match rewards', () => {
  it('a win pays 35 coins × tour, 100 XP and a chest', () => {
    const { prof, eco } = setup();
    const r = eco.reportMatch(win());
    expect(r).toMatchObject({ coins: 35, xp: 100, chestSlotsFull: false });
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

  it('levels pay 50 × level and every 5th level 10 gems; level 50 is the cap', () => {
    const { prof, eco } = setup();
    const r = eco.addXp(100 + 150 + 200 + 250); // → level 5
    expect(prof.level).toBe(5);
    expect(r).toMatchObject({ levels: 4, coins: 100 + 150 + 200 + 250, gems: 10 });
    eco.addXp(10_000_000);
    expect(prof.level).toBe(50);
    expect(prof.xp).toBe(0);
  });

  it('tour multipliers apply once the tour is selected', () => {
    const { prof, eco } = setup();
    prof.level = 10;
    expect(eco.selectTour(3).ok).toBe(true);
    expect(eco.reportMatch(win()).coins).toBe(Math.round(35 * 1.75));
    prof.level = 2;
    expect(eco.selectTour(1).ok).toBe(false);
  });
});

describe('archers', () => {
  it('unlock by coins or gems only; upgrade needs both cards and coins', () => {
    const { prof, eco } = setup();
    expect(eco.unlock('soldier', 'coins')).toEqual({ ok: false, reason: 'Not enough coins' });
    prof.coins = 500;
    expect(eco.unlock('soldier', 'coins').ok).toBe(true);
    expect(prof.coins).toBe(0);
    prof.eco.archers.ranger.cards = 999;
    expect(eco.unlock('ranger', 'cards' as never)).toEqual({ ok: false, reason: 'Bad route' }); // cards never unlock
    expect(prof.eco.archers.ranger.owned).toBe(false);
    prof.gems = 450;
    expect(eco.unlock('shadow', 'gems').ok).toBe(true);
    expect(eco.unlock('knight', 'gems').ok).toBe(false); // rares aren't sold for gems

    const a = prof.eco.archers.adventurer;
    a.cards = upgradeCards('common', 1);
    expect(eco.upgrade('adventurer')).toEqual({ ok: false, reason: 'Not enough coins' });
    prof.coins = upgradeCoins('common', 1);
    expect(eco.upgrade('adventurer')).toEqual({ ok: true, level: 2 });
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
      expect(r.contents.overflowCoins).toBe(advCards * 5);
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
    const cost = eco.skipCost(1);
    expect(cost).toBe(Math.ceil(CHESTS[prof.eco.chests[1]!.tier].minutes / 10));
    expect(eco.skipChest(1).ok).toBe(false);
    prof.gems = cost;
    expect(eco.skipChest(1).ok).toBe(true);
    expect(prof.gems).toBe(0);
  });

  it('a Basic chest only ever has Common cards', () => {
    const { eco } = setup();
    for (let i = 0; i < 20; i++) {
      const c = eco.rollChest('basic', 1);
      for (const id of Object.keys(c.cards)) expect(ARCHERS[id as keyof typeof ARCHERS].rarity).toBe('common');
    }
  });
});

describe('daily deals, challenges and achievements', () => {
  it('a paid refresh always offers a different gem-deal archer (QA B14)', () => {
    for (let day = 0; day < 200; day++) {
      const { prof, eco, advance } = setup();
      advance(day * DAY_MS);
      eco.ensureDaily();
      const before = prof.eco.deals.gemArcher;
      prof.gems = 20;
      expect(eco.refreshDeals().ok).toBe(true);
      expect(prof.eco.deals.gemArcher).not.toBe(before);
    }
  });

  it('each deal can be bought once a day; a refresh costs 20 gems once', () => {
    const { prof, eco, advance } = setup();
    prof.coins = 5000;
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
    expect(eco.claimChallenge('win2')).toMatchObject({ ok: true, coins: 100 });
    expect(eco.claimChallenge('hs5')).toMatchObject({ ok: true, coins: 150 });
    expect(eco.claimChallenge('win2').ok).toBe(false);
    expect(prof.coins).toBe(coins + 250);
    expect(prof.eco.daily.challenges[2].progress).toBe(2); // practice isn't a "play" either
  });

  it('one free swap a day', () => {
    const { prof, eco } = setup();
    eco.ensureDaily();
    const first = prof.eco.daily.challenges[0].id;
    expect(eco.rerollChallenge(first).ok).toBe(true);
    expect(prof.eco.daily.challenges[0].id).not.toBe(first);
    expect(eco.rerollChallenge(prof.eco.daily.challenges[1].id).ok).toBe(false);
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
  it('pays 10 per match + 25 per win, times the multiplier, rounded', () => {
    expect(matchCoins(1, true)).toBe(35);
    expect(matchCoins(1, false)).toBe(10);
    expect(matchCoins(1.2, true)).toBe(42);
    expect(matchCoins(1.75, true)).toBe(61);
    expect(matchCoins(1.45 * 0.5, false)).toBe(7);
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

  it('every chest holds bow or arrow uses per its tier', () => {
    const { prof, eco } = setup(11);
    const uses = { basic: 2, silver: 4, gold: 6, epic: 10 } as const;
    for (const tier of Object.keys(CHESTS) as (keyof typeof CHESTS)[]) {
      const c = eco.rollChest(tier, 1);
      expect(c.gear?.n).toBe(uses[tier]);
    }
    // Silver chests only hold Common cards, so only Common gear.
    for (let i = 0; i < 20; i++) {
      const g = eco.rollChest('basic', 1).gear!;
      expect(g.kind === 'bow' ? ['oak'] : ['iron']).toContain(g.id);
    }
    void prof;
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
    expect(counts[0] / 4000).toBeCloseTo(0.24, 1);
    expect(counts[1] / 4000).toBeCloseTo(0.2, 1);
    expect(counts[8]).toBeGreaterThan(0);
  });

  it('a chest prize with no free slot pays its contents at once', () => {
    const { prof, eco } = setup();
    prof.eco.chests = prof.eco.chests.map(() => ({ tier: 'basic' as const, startedAt: 0, mult: 1 }));
    for (let s = 1; s < 500; s++) {
      const t = setup(s);
      t.prof.eco.chests = t.prof.eco.chests.map(() => ({ tier: 'basic' as const, startedAt: 0, mult: 1 }));
      const r = t.eco.spin();
      if (r.ok && r.slice === 5) {
        expect(r.chest).toBeNull();
        expect(r.contents.coins).toBe(CHESTS.silver.coins);
        return;
      }
    }
    void eco;
    throw new Error('no chest slice in 500 seeds');
  });
});

describe('Daily Target Smash (ECONOMY.md §9.7)', () => {
  it('prizes are fixed at the start; only cards hit are paid, once a day', () => {
    const { prof, eco, advance } = setup(9);
    const s = eco.startSmash();
    expect(s.ok).toBe(true);
    expect(eco.startSmash().ok).toBe(false);
    expect(eco.smashState).toBe('started');
    advance(20_000);
    const coins = prof.coins;
    const r = eco.claimSmash([0, 2]);
    expect(r.ok).toBe(true);
    if (!r.ok || !s.ok) return;
    expect(r.prizes).toEqual(s.prizes);
    expect(r.contents).toHaveLength(2);
    const coinsWon = r.contents.reduce((n, c) => n + c.coins, 0);
    expect(prof.coins - coins).toBe(coinsWon);
    expect(eco.claimSmash([1]).ok).toBe(false);
    expect(eco.smashState).toBe('done');
    advance(DAY_MS);
    expect(eco.smashState).toBe('ready');
  });

  it('refuses duplicate or out-of-range cards; a claim under 15 s pays nothing', () => {
    const { prof, eco, advance } = setup(9);
    eco.startSmash();
    expect(eco.claimSmash([1, 1]).ok).toBe(false);
    expect(eco.claimSmash([4]).ok).toBe(false);
    advance(5_000);
    const before = JSON.stringify([prof.coins, prof.gems, prof.eco.gear, prof.eco.archers]);
    const r = eco.claimSmash([0, 1, 2, 3]);
    expect(r.ok && r.contents).toEqual([]);
    expect(JSON.stringify([prof.coins, prof.gems, prof.eco.gear, prof.eco.archers])).toBe(before);
  });
});
