import { describe, expect, it } from 'vitest';
import { BOT_FALLBACK_MAX_MS, BOT_FALLBACK_MIN_MS, botFallbackMs, PLAYER_TTL_MS } from './protocol';
import { makeNet } from './testkit';

async function pair(net: ReturnType<typeof makeNet>, version = 'v1') {
  const a = net.client();
  const b = net.client();
  const ca = a.connect('uid-a');
  const cb = b.connect('uid-b');
  await net.step(100);
  await Promise.all([ca, cb]);
  const ja = a.joinRandomOrCreate({ version, ttlMs: PLAYER_TTL_MS, props: { name: 'A' } });
  await net.step(100);
  const jb = b.joinRandomOrCreate({ version, ttlMs: PLAYER_TTL_MS, props: { name: 'B' } });
  await net.step(100);
  return { a, b, ra: await ja, rb: await jb };
}

describe('hub matchmaking', () => {
  it('pairs two players in one room; the creator is master', async () => {
    const net = makeNet();
    const { a, b, ra, rb } = await pair(net);
    expect(ra.created).toBe(true);
    expect(rb.created).toBe(false);
    expect(a.roomId).toBe(b.roomId);
    expect(a.isMaster()).toBe(true);
    expect(b.isMaster()).toBe(false);
    expect(a.actors()).toHaveLength(2);
  });

  it('never pairs different protocol versions (M4)', async () => {
    const net = makeNet();
    const a = net.client();
    const b = net.client();
    await Promise.all([a.connect('a'), b.connect('b'), net.step(100)]);
    const ja = a.joinRandomOrCreate({ version: 'v1', ttlMs: 1000, props: {} });
    await net.step(100);
    const jb = b.joinRandomOrCreate({ version: 'v2', ttlMs: 1000, props: {} });
    await net.step(100);
    expect((await ja).created).toBe(true);
    expect((await jb).created).toBe(true);
    expect(a.roomId).not.toBe(b.roomId);
  });

  it('never puts the same account in one room twice (M7)', async () => {
    const net = makeNet();
    const a = net.client();
    const b = net.client();
    await Promise.all([a.connect('same'), b.connect('same'), net.step(100)]);
    const ja = a.joinRandomOrCreate({ version: 'v1', ttlMs: 1000, props: {} });
    await net.step(100);
    const jb = b.joinRandomOrCreate({ version: 'v1', ttlMs: 1000, props: {} });
    await net.step(100);
    await ja;
    await jb;
    expect(a.roomId).not.toBe(b.roomId);
  });

  it('a closed room takes no new players (M1/M2)', async () => {
    const net = makeNet();
    const a = net.client();
    const b = net.client();
    await Promise.all([a.connect('a'), b.connect('b'), net.step(100)]);
    const ja = a.joinRandomOrCreate({ version: 'v1', ttlMs: 1000, props: {} });
    await net.step(100);
    await ja;
    a.closeRoom();
    await net.step(100);
    const jb = b.joinRandomOrCreate({ version: 'v1', ttlMs: 1000, props: {} });
    await net.step(100);
    expect((await jb).created).toBe(true);
    expect(a.roomId).not.toBe(b.roomId);
  });

  it('delivers events and room properties', async () => {
    const net = makeNet();
    const { a, b } = await pair(net);
    const got: unknown[] = [];
    b.on('message', (_from, msg) => got.push(msg));
    a.send({ t: 'rematch', seat: 0, action: 'request' });
    a.setProps({ phase: 'live' });
    await net.step(100);
    expect(got).toEqual([{ t: 'rematch', seat: 0, action: 'request' }]);
    expect(b.roomProps().phase).toBe('live');
  });
});

describe('hub connection loss', () => {
  it('a dropped player shows inactive, then rejoins within the TTL (C1/C3)', async () => {
    const net = makeNet();
    const { a, b } = await pair(net);
    const events: string[] = [];
    a.on('actorLeft', (_id, inactive) => events.push(inactive ? 'inactive' : 'gone'));
    a.on('actorRejoined', () => events.push('rejoined'));
    b.conditions.blackout = true;
    await net.step(6_000);
    expect(events).toEqual(['inactive']);
    expect(b.connection).toBe('reconnecting');
    b.conditions.blackout = false;
    await net.step(3_000);
    expect(b.connection).toBe('online');
    expect(b.roomId).toBe(a.roomId);
    expect(events).toEqual(['inactive', 'rejoined']);
  });

  it('after the TTL the dropped player is gone and their client gives up (C2/C4)', async () => {
    const net = makeNet();
    const { a, b } = await pair(net);
    const events: string[] = [];
    a.on('actorLeft', (_id, inactive) => events.push(inactive ? 'inactive' : 'gone'));
    b.conditions.blackout = true;
    await net.step(PLAYER_TTL_MS + 6_000);
    expect(events).toEqual(['inactive', 'gone']);
    expect(b.connection).toBe('lost');
  });

  it('the master dropping hands master to the other player (C7)', async () => {
    const net = makeNet();
    const { a, b } = await pair(net);
    expect(a.isMaster()).toBe(true);
    a.conditions.blackout = true;
    await net.step(6_000);
    expect(b.isMaster()).toBe(true);
  });

  it('server clock estimates agree between clients', async () => {
    const net = makeNet();
    const { a, b } = await pair(net);
    a.conditions.latencyMs = 80;
    b.conditions.latencyMs = 20;
    await net.step(3_000);
    expect(Math.abs(a.serverTime() - b.serverTime())).toBeLessThan(120);
  });
});

describe('bot fallback wait', () => {
  it('is drawn between 8 and 28 s, skewed toward the short end', () => {
    expect(botFallbackMs(() => 0)).toBe(BOT_FALLBACK_MIN_MS);
    expect(botFallbackMs(() => 0.999999)).toBeLessThanOrEqual(BOT_FALLBACK_MAX_MS);
    const mid = botFallbackMs(() => 0.5);
    expect(mid).toBeGreaterThan(10_500);
    expect(mid).toBeLessThan(12_500);
    // Skewed: mostly short, sometimes long.
    const draws = Array.from({ length: 5000 }, (_, i) => botFallbackMs(() => (i + 0.5) / 5000));
    const longShare = draws.filter((x) => x > 18_000).length / draws.length;
    expect(longShare).toBeGreaterThan(0.18);
    expect(longShare).toBeLessThan(0.3);
    expect([BOT_FALLBACK_MIN_MS, BOT_FALLBACK_MAX_MS]).toEqual([8_000, 28_000]);
  });
});
