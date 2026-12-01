import { describe, expect, it } from 'vitest';
import { generateLoadoutKeys, signLoadout, verifyLoadout } from './loadout';

describe('signed loadouts', () => {
  it('a signed token verifies; tampering, wrong player or expiry fail', async () => {
    const { privateJwk, publicJwk } = await generateLoadoutKeys();
    const claim = { uid: 'u1', archer: 'ranger' as const, level: 4, exp: 1000 };
    const token = await signLoadout(claim, privateJwk);
    // A token from before bows and arrows existed verifies as Starter gear.
    expect(await verifyLoadout(token, publicJwk, { uid: 'u1', archer: 'ranger' }, 999)).toEqual({ ...claim, bow: 'training', arrow: 'wooden' });
    expect(await verifyLoadout(token, publicJwk, { uid: 'u2', archer: 'ranger' }, 999)).toBeNull();
    expect(await verifyLoadout(token, publicJwk, { uid: 'u1', archer: 'knight' }, 999)).toBeNull();
    expect(await verifyLoadout(token, publicJwk, { uid: 'u1', archer: 'ranger' }, 1000)).toBeNull();
    const forged = btoa(JSON.stringify({ ...claim, level: 10 })).replace(/=+$/, '') + '.' + token.split('.')[1];
    expect(await verifyLoadout(forged, publicJwk, { uid: 'u1', archer: 'ranger' }, 999)).toBeNull();
    expect(await verifyLoadout(undefined, publicJwk, { uid: 'u1', archer: 'ranger' }, 999)).toBeNull();
    const other = await generateLoadoutKeys();
    expect(await verifyLoadout(token, other.publicJwk, { uid: 'u1', archer: 'ranger' }, 999)).toBeNull();
  });

  it('carries the equipped bow and arrow; an unknown one is refused (ECONOMY.md §4.6)', async () => {
    const { privateJwk, publicJwk } = await generateLoadoutKeys();
    const claim = { uid: 'u1', archer: 'ranger' as const, level: 4, bow: 'storm' as const, arrow: 'starfire' as const, exp: 1000 };
    expect(await verifyLoadout(await signLoadout(claim, privateJwk), publicJwk, { uid: 'u1', archer: 'ranger' }, 999)).toEqual(claim);
    const bad = await signLoadout({ ...claim, bow: 'laser' as never }, privateJwk);
    expect(await verifyLoadout(bad, publicJwk, { uid: 'u1', archer: 'ranger' }, 999)).toBeNull();
  });
});
