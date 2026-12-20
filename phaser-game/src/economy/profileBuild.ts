import { BotDoc, botCollection, botPower, botPresence } from './bots';
import type { Slot } from './botLife';
import { ARCHER_IDS, archersOf, MAX_ARCHER_LEVEL, TOURS } from './data';
import { earnedAchievements, PlayerProfile, ProfilePresence } from './profile';
import type { EcoSnapshot } from './snapshot';
import { powerOf } from './stats';

/**
 * The two builders of `PlayerProfile` (docs/superpowers/specs/2026-12-13-bot-players-design.md §1). They
 * are pinned together by profileBuild.test.ts: a bot's profile must have exactly a player's fields.
 */
export function profileOfBot(uid: string, d: BotDoc, x: { now: number; weekRank: number | null; slot?: Slot | null }): PlayerProfile {
  return {
    uid, name: d.name, photo: null, country: d.country, joinedAt: d.joinedAt,
    level: d.level, power: botPower(d), character: d.character, archerLevel: d.archerLevel,
    wins: d.wins, losses: d.losses, weekRank: x.weekRank,
    collection: botCollection(d), recent: d.recent.slice(0, 10), presence: botPresence(d, x.now, x.slot),
  };
}

export interface PlayerExtras {
  name: string;
  photo: string | null;
  country: string;
  joinedAt: number;
  weekRank: number | null;
  presence: ProfilePresence;
  linked: boolean;
}

export function profileOfPlayer(uid: string, s: EcoSnapshot, x: PlayerExtras): PlayerProfile {
  const archers = ARCHER_IDS.filter((id) => s.eco.archers[id].owned).map((id) => ({ id, level: s.eco.archers[id].level }));
  const mainLevel = s.eco.archers[s.character]?.level ?? 1;
  const t = s.eco.totals;
  const held = <K extends string>(items: Partial<Record<K, number>>) => (Object.keys(items) as K[]).filter((k) => (items[k] ?? 0) > 0);
  return {
    uid, name: x.name, photo: x.photo, country: x.country, joinedAt: x.joinedAt,
    level: s.level, power: powerOf(s.character, mainLevel), character: s.character, archerLevel: mainLevel,
    wins: s.wins, losses: s.losses, weekRank: x.weekRank,
    collection: {
      archers,
      bows: ['training', ...held(s.eco.gear.bows)],
      arrows: ['wooden', ...held(s.eco.gear.arrows)],
      achievements: earnedAchievements({
        wins: t.wins, headshots: t.headshots, flawless: t.flawless, unlocked: archers.length,
        maxed: archers.filter((a) => a.level >= MAX_ARCHER_LEVEL).length,
        tour: TOURS.filter((tour) => s.level >= tour.level).length, level: s.level, chestsOpened: t.chestsOpened,
        friends: t.friends, friendWins: t.friendWins,
        rareUnlockedAll: archersOf('rare').every((id) => s.eco.archers[id].owned), linked: x.linked,
      }),
    },
    recent: (s.recent ?? []).slice(0, 10), presence: x.presence,
  };
}
