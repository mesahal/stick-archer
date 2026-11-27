import { describe, expect, it } from 'vitest';
import { generateLoadoutKeys, signLoadout, verifyLoadout } from './loadout';

describe('signed loadouts', () => {
  it('a signed token verifies; tampering, wrong player or expiry fail', async () => {
    const { privateJwk, publicJwk } = await generateLoadoutKeys();
    const claim = { uid: 'u1', archer: 'ranger' as const, level: 4, exp: 1000 };
    const token = await signLoadout(claim, privateJwk);
    expect(await verifyLoadout(token, publicJwk, { uid: 'u1', archer: 'ranger' }, 999)).toEqual(claim);
    expect(await verifyLoadout(token, publicJwk, { uid: 'u2', archer: 'ranger' }, 999)).toBeNull();
    expect(await verifyLoadout(token, publicJwk, { uid: 'u1', archer: 'knight' }, 999)).toBeNull();
    expect(await verifyLoadout(token, publicJwk, { uid: 'u1', archer: 'ranger' }, 1000)).toBeNull();
    const forged = btoa(JSON.stringify({ ...claim, level: 10 })).replace(/=+$/, '') + '.' + token.split('.')[1];
    expect(await verifyLoadout(forged, publicJwk, { uid: 'u1', archer: 'ranger' }, 999)).toBeNull();
    expect(await verifyLoadout(undefined, publicJwk, { uid: 'u1', archer: 'ranger' }, 999)).toBeNull();
    const other = await generateLoadoutKeys();
    expect(await verifyLoadout(token, other.publicJwk, { uid: 'u1', archer: 'ranger' }, 999)).toBeNull();
  });
});
