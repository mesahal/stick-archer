import { commitProfile, nowMs, profile } from '../state/save';
import { Economy, EcoProfile } from './economy';

/** The game's economy, on the local save (server version later — docs/ECONOMY.md §13). */
export const economy = new Economy(() => profile as unknown as EcoProfile, commitProfile, nowMs);
export type { ChestContents, MatchEvent, MatchReward } from './economy';
