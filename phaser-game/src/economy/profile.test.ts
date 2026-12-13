import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS } from './data';
import { AchievementInput, earnedAchievements, MatchEntry, pushRecent, RECENT_MAX } from './profile';

const base: AchievementInput = {
  wins: 0, headshots: 0, flawless: 0, unlocked: 1, maxed: 0, tour: 1, level: 1, chestsOpened: 0, friends: 0, friendWins: 0,
  rareUnlockedAll: false, linked: false,
};
const entry = (n: number): MatchEntry => ({ opponent: `P${n}`, scores: [5, 1], won: true, at: n });

describe('pushRecent', () => {
  it('puts the newest first and keeps ten', () => {
    let l: MatchEntry[] | undefined;
    for (let i = 0; i < 14; i++) l = pushRecent(l, entry(i));
    expect(l).toHaveLength(RECENT_MAX);
    expect(l![0]!.at).toBe(13);
    expect(l![9]!.at).toBe(4);
  });
});

describe('earnedAchievements', () => {
  it('earns nothing at the start', () => {
    expect(earnedAchievements(base)).toEqual([]);
  });
  it('earns by the real definitions', () => {
    const ids = earnedAchievements({ ...base, wins: 12, level: 10, headshots: 1 });
    expect(ids).toEqual(expect.arrayContaining(['win1', 'win10', 'hs1', 'lv10']));
    expect(ids).not.toContain('win100');
  });
  it('only returns ids that exist', () => {
    const all = earnedAchievements({ ...base, wins: 9999, headshots: 9999, flawless: 9, unlocked: 7, maxed: 3, tour: 4, level: 60, chestsOpened: 99, friends: 9, friendWins: 99, rareUnlockedAll: true, linked: true });
    expect(all).toHaveLength(ACHIEVEMENTS.length);
  });
});
