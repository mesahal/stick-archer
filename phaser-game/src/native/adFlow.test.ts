import { describe, expect, it } from 'vitest';
import { AdFlowDeps, runAdFlow } from './adFlow';

const mk = (over: Partial<AdFlowDeps> = {}): AdFlowDeps & { shown: number } => {
  const d = {
    shown: 0,
    request: async () => ({ ok: true as const, ticketId: 't1', reused: false, live: false, testDevices: [] }),
    show: async () => {
      d.shown++;
      return 'rewarded' as const;
    },
    grant: async () => ({ ok: true as const, coins: 100, gems: 0 }),
    sleep: async () => {},
    ...over,
  } as AdFlowDeps & { shown: number };
  return d;
};

describe('runAdFlow', () => {
  it('request, show, grant: returns the reward', async () => {
    const d = mk();
    expect(await runAdFlow('claim2x', 'hourly', d)).toEqual({ ok: true, coins: 100, gems: 0 });
    expect(d.shown).toBe(1);
  });
  it('stops at a refused request without showing an ad', async () => {
    const d = mk({ request: async () => ({ ok: false, reason: 'No more ads today' }) });
    expect(await runAdFlow('claim2x', 'hourly', d)).toEqual({ ok: false, reason: 'No more ads today' });
    expect(d.shown).toBe(0);
  });
  it('reports no ad available when the ad cannot be shown', async () => {
    for (const out of ['unavailable', 'failed'] as const) {
      const d = mk({ show: async () => out });
      expect(await runAdFlow('skip', '0', d)).toEqual({ ok: false, reason: 'No ad available right now' });
    }
  });
  it('asks the player to watch the whole ad when it was closed early', async () => {
    const d = mk({ show: async () => 'dismissed' });
    expect(await runAdFlow('skip', '0', d)).toEqual({ ok: false, reason: 'Watch the whole ad to get the reward' });
  });
  it('polls while the callback is pending, then pays', async () => {
    let n = 0;
    const d = mk({ grant: async () => (++n < 4 ? { ok: false as const, reason: 'Ad not confirmed yet', pending: true } : { ok: true as const, coins: 0, gems: 2 }) });
    expect(await runAdFlow('bonusgems', 'twelve', d)).toEqual({ ok: true, coins: 0, gems: 2 });
    expect(n).toBe(4);
  });
  it('gives up after the tries and says so (the ticket stays valid)', async () => {
    const d = mk({ grant: async () => ({ ok: false as const, reason: 'Ad not confirmed yet', pending: true }) });
    expect(await runAdFlow('claim2x', 'hourly', d, { tries: 3, everyMs: 1 })).toEqual({ ok: false, reason: "Couldn't confirm the ad, try again" });
  });
  it('a reused ticket is tried first, without showing a second ad if it was already confirmed', async () => {
    const d = mk({ request: async () => ({ ok: true as const, ticketId: 't1', reused: true, live: false, testDevices: [] }) });
    expect(await runAdFlow('claim2x', 'hourly', d)).toEqual({ ok: true, coins: 100, gems: 0 });
    expect(d.shown).toBe(0);
  });
  it('passes the pack contents of a ladder grant through', async () => {
    const contents = { coins: 40, gems: 0, cards: {}, overflowCoins: 0 };
    const d = mk({ grant: async () => ({ ok: true as const, coins: 0, gems: 0, contents }) });
    expect(await runAdFlow('ladder', '3', d)).toEqual({ ok: true, coins: 0, gems: 0, contents });
  });
  it('a reused ticket that is still unconfirmed shows the ad with the same ticket', async () => {
    let first = true;
    const d = mk({
      request: async () => ({ ok: true as const, ticketId: 't1', reused: true, live: false, testDevices: [] }),
      grant: async () => (first ? ((first = false), { ok: false as const, reason: 'Ad not confirmed yet', pending: true }) : { ok: true as const, coins: 100, gems: 0 }),
    });
    expect(await runAdFlow('claim2x', 'hourly', d)).toEqual({ ok: true, coins: 100, gems: 0 });
    expect(d.shown).toBe(1);
  });
});
