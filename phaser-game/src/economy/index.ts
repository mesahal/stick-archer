import { commitProfile, nowMs, profile } from '../state/save';
import type { EcoProfile, MatchEvent } from './economy';
import { EconomyFacade } from './remote';

/** The game's economy: local, or server-backed once signed in (account.ts calls setRemote). */
export const economy = new EconomyFacade(() => profile as unknown as EcoProfile & { pendingMatches: MatchEvent[] }, commitProfile, nowMs);
export type { ChestContents, MatchEvent, MatchReward } from './economy';
