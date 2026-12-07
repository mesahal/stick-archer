import type { AdPlacement } from '../economy/ads';
import type { ChestContents } from '../economy/economy';
import type { AdGrantReply, AdTicketReply } from '../economy/remote';

export type ShowOutcome = 'rewarded' | 'dismissed' | 'unavailable' | 'failed';
export type AdFlowResult = { ok: true; coins: number; gems: number; contents?: ChestContents } | { ok: false; reason: string };

export interface AdFlowDeps {
  request(placement: AdPlacement, ref: string): Promise<AdTicketReply>;
  show(o: { ticketId: string; live: boolean; testDevices: string[] }): Promise<ShowOutcome>;
  grant(placement: AdPlacement, ticketId: string): Promise<AdGrantReply>;
  sleep(ms: number): Promise<void>;
}

/** Waits for AdMob's callback to reach the server: this many checks, this far apart. */
export const POLL = { tries: 10, everyMs: 1000 };

/**
 * One rewarded ad, start to finish: a ticket from the server, the ad, then the server pays once AdMob
 * has confirmed it. Nothing is credited here; the reward is whatever the server answers.
 */
export async function runAdFlow(placement: AdPlacement, ref: string, deps: AdFlowDeps, poll = POLL): Promise<AdFlowResult> {
  const t = await deps.request(placement, ref);
  if (!t.ok) return { ok: false, reason: t.reason };
  // An open ticket from an earlier try: that ad may already be confirmed, so try the payout first.
  if (t.reused) {
    const g = await deps.grant(placement, t.ticketId);
    if (g.ok) return g;
  }
  const out = await deps.show({ ticketId: t.ticketId, live: t.live, testDevices: t.testDevices });
  if (out === 'unavailable' || out === 'failed') return { ok: false, reason: 'No ad available right now' };
  if (out === 'dismissed') return { ok: false, reason: 'Watch the whole ad to get the reward' };
  for (let i = 0; i < poll.tries; i++) {
    const g = await deps.grant(placement, t.ticketId);
    if (g.ok) return g;
    if (!g.pending) return { ok: false, reason: g.reason };
    await deps.sleep(poll.everyMs);
  }
  return { ok: false, reason: "Couldn't confirm the ad, try again" };
}
