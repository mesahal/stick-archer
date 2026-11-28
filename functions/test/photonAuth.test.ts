import { describe, expect, it } from 'vitest';
import { photonAuthResult } from '../src/photonAuth';

const verify = async (t: string) => {
  if (t === 'good-token') return { uid: 'uid-1' };
  throw new Error('bad token');
};

describe('photonAuth (Photon Custom Authentication)', () => {
  it('admits a valid Firebase token, with the Firebase uid as the Photon UserId', async () => {
    expect(await photonAuthResult({ token: 'good-token', secret: 's3cret' }, 's3cret', verify)).toEqual({ ResultCode: 1, UserId: 'uid-1' });
  });

  it('refuses calls without the shared secret (only Photon may ask)', async () => {
    for (const secret of [undefined, '', 'wrong', 's3cre']) {
      expect(await photonAuthResult({ token: 'good-token', secret }, 's3cret', verify)).toMatchObject({ ResultCode: 2 });
    }
  });

  it('refuses a missing or invalid token', async () => {
    expect(await photonAuthResult({ secret: 's3cret' }, 's3cret', verify)).toMatchObject({ ResultCode: 2 });
    expect(await photonAuthResult({ token: 'forged', secret: 's3cret' }, 's3cret', verify)).toMatchObject({ ResultCode: 2 });
  });

  it('refuses everything when the server has no secret configured', async () => {
    expect(await photonAuthResult({ token: 'good-token', secret: '' }, '', verify)).toMatchObject({ ResultCode: 2 });
  });
});
