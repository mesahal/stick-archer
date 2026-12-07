import type { MatchEvent, MatchReward } from '../economy/economy';
import type { EcoRequest } from '../economy/protocol';

/** Analytics events (ECONOMY.md §15) for one player action. Used by native/telemetry.ts. */
type Params = Record<string, string | number | boolean>;


export function eventsFor(req: EcoRequest, result: unknown, level: number): { name: string; params: Params }[] {
  const a = (req.args ?? {}) as Record<string, unknown>;
  switch (req.action) {
    case 'reportMatch': {
      const ev = req.args as MatchEvent;
      const r = result as MatchReward;
      const out: { name: string; params: Params }[] = [
        {
          name: 'match_end',
          params: {
            mode: ev.mode,
            won: ev.won,
            opponent_is_bot: ev.mode === 'bot' || ev.mode === 'cpu',
            score: ev.scores[0],
            opponent_score: ev.scores[1],
            headshots: ev.headshots,
            abandon: !!ev.abandon,
            paid: !r.statsOnly && !r.queued,
          },
        },
      ];
      if (r.coins > 0) out.push({ name: 'currency_earned', params: { currency_type: 'coins', reason: 'match', amount: r.coins } });
      if (r.gems > 0) out.push({ name: 'currency_earned', params: { currency_type: 'gems', reason: 'match', amount: r.gems } });
      if (r.chest) out.push({ name: 'chest_earned', params: { tier: r.chest } });
      if (r.levelsGained > 0) out.push({ name: 'level_up', params: { level } });
      if (r.newTour !== null && r.newTour !== undefined) out.push({ name: 'tour_unlocked', params: { tour: r.newTour } });
      return out;
    }
    case 'unlock':
      return [{ name: 'archer_unlocked', params: { archer: String(a.id), route: String(a.route) } }];
    case 'upgrade':
      return [{ name: 'archer_upgraded', params: { archer: String(a.id), level: (result as { level?: number }).level ?? 0 } }];
    case 'openChest':
      return [{ name: 'chest_opened', params: {} }];
    case 'buyCoinBundle':
    case 'buyPickCards':
    case 'buyGemCards':
    case 'buyWildCard':
    case 'buyCoinPack':
    case 'buyGearPack':
      return [{ name: 'deal_purchased', params: { deal: req.action } }];
    case 'redeemPurchase':
      return [{ name: 'purchase_redeemed', params: { product: String(a.productId) } }];
    case 'claimChallenge':
      return [{ name: 'challenge_completed', params: { challenge: String(a.id) } }];
    case 'rerollChallenge':
      return [{ name: 'challenge_rerolled', params: { challenge: String(a.id) } }];
    case 'openChallengePack':
      return [{ name: 'challenge_pack_opened', params: {} }];
    case 'claimAchievement':
      return [{ name: 'achievement_claimed', params: { achievement: String(a.id) } }];
    case 'claimTimedChest':
      return [{ name: 'timed_reward_claimed', params: { kind: String(a.kind) } }];
    default:
      return [];
  }
}
