import { describe, expect, it } from 'vitest';
import { freshSocial, SocialDoc } from '../economy/social';
import { LiveInvite, SocialClient, SocialDeps } from './client';

const T = 1_000_000_000;

function setup(answers: Record<string, unknown> = {}) {
  const calls: string[] = [];
  let signIn: (s: { uid: string | null }) => void = () => {};
  let invites: (list: LiveInvite[]) => void = () => {};
  let socialDoc: (d: SocialDoc | null) => void = () => {};
  const presenceWrites: string[] = [];
  const deps: SocialDeps = {
    call: async (action) => {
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
  return { client, calls, signIn: (uid: string | null) => signIn({ uid }), invites: (l: LiveInvite[]) => invites(l), pushSocial: (d: SocialDoc | null) => socialDoc(d), presenceWrites };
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
});
