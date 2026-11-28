import { describe, expect, it } from 'vitest';
import { eventsFor } from './events';

const reward = { coins: 40, xp: 30, gems: 0, levelsGained: 1, levelUpCoins: 0, chest: 'silver', chestSlotsFull: false, capped: false, completed: [], newTour: 2 } as never;

describe('analytics events', () => {
  it('a paid win sends match_end plus coins, chest, level-up and tour events', () => {
    const ev = { mode: 'bot', won: true, matchId: 'm1', scores: [5, 2], headshots: 3, birds: 0 };
    const out = eventsFor({ action: 'reportMatch', args: ev } as never, reward, 4);
    expect(out.map((e) => e.name)).toEqual(['match_end', 'currency_earned', 'chest_earned', 'level_up', 'tour_unlocked']);
    expect(out[0]!.params).toMatchObject({ mode: 'bot', won: true, opponent_is_bot: true, score: 5, opponent_score: 2, headshots: 3, paid: true });
    expect(out[3]!.params).toEqual({ level: 4 });
  });

  it('a stats-only match is marked unpaid and earns nothing', () => {
    const ev = { mode: 'online', won: false, scores: [1, 5], headshots: 0, birds: 0 };
    const none = { coins: 0, xp: 0, gems: 0, levelsGained: 0, levelUpCoins: 0, chest: null, chestSlotsFull: false, capped: false, completed: [], newTour: null, statsOnly: true };
    const out = eventsFor({ action: 'reportMatch', args: ev } as never, none, 1);
    expect(out).toHaveLength(1);
    expect(out[0]!.params).toMatchObject({ paid: false, opponent_is_bot: false });
  });

  it('shop, archer and goal actions map to their events; unknown actions send nothing', () => {
    expect(eventsFor({ action: 'upgrade', args: { id: 'soldier' } } as never, { ok: true, level: 3 }, 1)[0]).toEqual({ name: 'archer_upgraded', params: { archer: 'soldier', level: 3 } });
    expect(eventsFor({ action: 'buyGemCards' } as never, { ok: true }, 1)[0]!.name).toBe('deal_purchased');
    expect(eventsFor({ action: 'claimChallenge', args: { id: 'd1' } } as never, { ok: true }, 1)[0]!.name).toBe('challenge_completed');
    expect(eventsFor({ action: 'load' } as never, {}, 1)).toEqual([]);
  });
});
