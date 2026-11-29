import { describe, expect, it } from 'vitest';
import { makeRng } from '../util/math';
import { ARCHERS, CHESTS, matchCoins, MAX_ARCHER_LEVEL, UNLOCK_CARDS, upgradeCards, upgradeCoins } from './data';
import { DAY_MS, defaultEco, Economy, EcoProfile } from './economy';
import { loadoutNearPower, powerOf, statsFor } from './stats';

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
    expect(powerOf('adventurer', 1)).toBe(1000);
    expect(powerOf('adventurer', 10)).toBe(2701);
    expect(powerOf('phoenix', 10)).toBe(5355);
    expect(statsFor('adventurer', 10)).toEqual({ maxHp: 145, dmg: expect.closeTo(1.36, 5), drawTime: expect.closeTo(1.095, 5) });
  });

  it('bots are built within ±5% of the target power', () => {
    const r = makeRng(3);
    for (const target of [1000, 1700, 2700, 4300]) {
      const l = loadoutNearPower(target, r);
      expect(Math.abs(powerOf(l.id, l.level) - target) / target).toBeLessThanOrEqual(0.05);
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
  it('unlock by coins, gems or cards; upgrade needs both cards and coins', () => {
    const { prof, eco } = setup();
    expect(eco.unlock('soldier', 'coins')).toEqual({ ok: false, reason: 'Not enough coins' });
    prof.coins = 500;
    expect(eco.unlock('soldier', 'coins').ok).toBe(true);
    expect(prof.coins).toBe(0);
    prof.eco.archers.ranger.cards = UNLOCK_CARDS.rare;
    expect(eco.unlock('ranger', 'cards').ok).toBe(true);
    expect(prof.eco.archers.ranger.cards).toBe(1);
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
