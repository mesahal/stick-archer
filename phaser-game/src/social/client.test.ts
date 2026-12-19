import { describe, expect, it, vi } from 'vitest';
import { freshSocial, SocialDoc } from '../economy/social';
import { HEARTBEAT_MS, LiveInvite, SocialClient, SocialDeps } from './client';

const T = 1_000_000_000;

function setup(answers: Record<string, unknown> = {}) {
  const calls: string[] = [];
  const callArgs: unknown[] = [];
  let signIn: (s: { uid: string | null }) => void = () => {};
  let invites: (list: LiveInvite[]) => void = () => {};
  let socialDoc: (d: SocialDoc | null) => void = () => {};
  const presenceWrites: string[] = [];
  const deps: SocialDeps = {
    call: async (action, args) => {
      callArgs.push(args);
      calls.push(action);
      return action in answers ? answers[action] : null;
    },
    serverMode: () => true,
    name: () => 'Me',
    now: () => T,
    account: {
      on: (fn) => {
        signIn = fn;
        return () => {};
      },
      setPresence: async (p) => void presenceWrites.push(p.state),
      readPresence: async (uids) => Object.fromEntries(uids.map((u) => [u, { name: u, state: 'online' as const, at: T - 1000 }])),
      watchInvites: (fn) => {
        invites = fn;
        return () => {};
      },
      watchSocial: (fn) => {
        socialDoc = fn;
        return () => {};
      },
    },
  };
  const client = new SocialClient(deps);
  client.start();
  return { client, calls, callArgs, signIn: (uid: string | null) => signIn({ uid }), invites: (l: LiveInvite[]) => invites(l), pushSocial: (d: SocialDoc | null) => socialDoc(d), presenceWrites };
}

const tick = () => new Promise((r) => setTimeout(r, 0));
const doc = (patch: Partial<SocialDoc>): SocialDoc => ({ ...freshSocial('ABCDEFGH'), ...patch });

describe('social client', () => {
  it('signing in refreshes the view and reads friends’ presence', async () => {
    const view = doc({ friends: { f1: { since: 0 } }, requestsIn: { r1: { at: 0 } } });
    const s = setup({ social: { ok: true, social: view } });
    s.signIn('me');
    await tick();
    await tick();
    expect(s.client.view).toEqual(view);
    expect(Object.keys(s.client.presence).sort()).toEqual(['f1', 'r1']);
    expect(s.client.isOnline('f1')).toBe(true);
    expect(s.presenceWrites).toEqual(['online']);
  });

  it('the badge counts requests and gifts collectable today', async () => {
    const view = doc({ requestsIn: { r1: { at: 0 } }, inbox: [{ id: 'g', from: 'f', amount: 20, expiresAt: T + 1 }, { id: 'old', from: 'f', amount: 20, expiresAt: T - 1 }] });
    const s = setup({ social: { ok: true, social: view } });
    s.signIn('me');
    await tick();
    expect(s.client.pendingCount()).toBe(2);
  });

  it('offline actions say so', async () => {
    const s = setup();
    expect(await s.client.gift('f1')).toEqual({ ok: false, reason: 'No connection' });
  });

  it('each open invite is announced once; expired ones never', () => {
    const s = setup();
    s.signIn('me');
    const seen: string[] = [];
    s.client.onInvite((i) => seen.push(i.id));
    const inv = (id: string, expiresAt: number): LiveInvite => ({ id, from: 'f', fromName: 'F', to: 'me', room: id, expiresAt, status: 'open' });
    s.invites([inv('a', T + 5000), inv('old', T - 1)]);
    s.invites([inv('a', T + 5000), inv('b', T + 5000)]);
    expect(seen).toEqual(['a', 'b']);
  });

  it('signing out clears the view', async () => {
    const s = setup({ social: { ok: true, social: doc({}) } });
    s.signIn('me');
    await tick();
    s.signIn(null);
    expect(s.client.view).toBeNull();
    expect(s.client.pendingCount()).toBe(0);
  });

  it('a new request arrives live: the view, badge and presence update without a refresh', async () => {
    const s = setup({ social: { ok: true, social: doc({}) } });
    s.signIn('me');
    await tick();
    let changes = 0;
    s.client.onChange(() => changes++);
    s.pushSocial(doc({ requestsIn: { newbie: { at: 0 } } }));
    await tick();
    expect(s.client.pendingCount()).toBe(1);
    expect(s.client.presence.newbie?.name).toBe('newbie');
    expect(changes).toBeGreaterThan(0);
  });

  it('tells listeners when someone I asked becomes my friend', async () => {
    const s = setup({ social: { ok: true, social: doc({ requestsOut: { bot1: { at: 0 } } }) } });
    const seen: string[] = [];
    s.client.onNewFriend((u) => seen.push(u));
    s.signIn('me');
    await tick();
    await tick();
    s.pushSocial(doc({ friends: { bot1: { since: T } } }));
    expect(seen).toEqual(['bot1']);
    s.pushSocial(doc({ friends: { bot1: { since: T } } }));
    expect(seen).toEqual(['bot1']); // announced once
  });

  it('does not announce friends I accepted myself', async () => {
    const s = setup({ social: { ok: true, social: doc({ requestsIn: { p1: { at: 0 } } }) } });
    const seen: string[] = [];
    s.client.onNewFriend((u) => seen.push(u));
    s.signIn('me');
    await tick();
    await tick();
    s.pushSocial(doc({ friends: { p1: { since: T } } }));
    expect(seen).toEqual([]);
  });

  it('while a request is waiting, each heartbeat looks for the answer', async () => {
    vi.useFakeTimers();
    try {
      const s = setup({ social: { ok: true, social: doc({ requestsOut: { bot1: { at: T - 1000 } } }) } });
      s.signIn('me');
      await vi.advanceTimersByTimeAsync(10);
      const before = s.calls.filter((c) => c === 'social').length;
      await vi.advanceTimersByTimeAsync(HEARTBEAT_MS + 10);
      expect(s.calls.filter((c) => c === 'social').length).toBe(before + 1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a request older than ten minutes is no longer watched, and nothing is watched during a match', async () => {
    vi.useFakeTimers();
    try {
      const old = setup({ social: { ok: true, social: doc({ requestsOut: { bot1: { at: T - 11 * 60_000 } } }) } });
      old.signIn('me');
      await vi.advanceTimersByTimeAsync(10);
      const b1 = old.calls.filter((c) => c === 'social').length;
      await vi.advanceTimersByTimeAsync(HEARTBEAT_MS * 3);
      expect(old.calls.filter((c) => c === 'social').length).toBe(b1);

      const m = setup({ social: { ok: true, social: doc({ requestsOut: { bot1: { at: T - 1000 } } }) } });
      m.signIn('me');
      await vi.advanceTimersByTimeAsync(10);
      m.client.setPresence('match');
      await vi.advanceTimersByTimeAsync(10);
      const b2 = m.calls.filter((c) => c === 'social').length;
      await vi.advanceTimersByTimeAsync(HEARTBEAT_MS * 3);
      expect(m.calls.filter((c) => c === 'social').length).toBe(b2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('with nothing waiting, the heartbeat does not call the server', async () => {
    vi.useFakeTimers();
    try {
      const s = setup({ social: { ok: true, social: doc({}) } });
      s.signIn('me');
      await vi.advanceTimersByTimeAsync(10);
      const before = s.calls.filter((c) => c === 'social').length;
      await vi.advanceTimersByTimeAsync(HEARTBEAT_MS * 3);
      expect(s.calls.filter((c) => c === 'social').length).toBe(before);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a request can carry the match it follows', async () => {
    const s = setup({ friendRequest: { ok: true, friends: false } });
    const r = await s.client.request({ uid: 'bot1' }, { won: true, margin: 2 });
    expect(r.ok).toBe(true);
    expect(s.callArgs.at(-1)).toEqual({ uid: 'bot1', after: { won: true, margin: 2 } });
    await s.client.request({ uid: 'bot2' });
    expect(s.callArgs.at(-1)).toEqual({ uid: 'bot2' }); // no `after` key when none is given
  });
});
