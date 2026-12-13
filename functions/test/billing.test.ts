import { describe, expect, it } from 'vitest';
import { accountHash } from '../../phaser-game/src/economy/purchases';
import { ledgerId, PlayApi, PurchaseRefused, verifyPurchase } from '../src/billing';

const fake = (over: Partial<Awaited<ReturnType<PlayApi['getPurchase']>>> = {}): PlayApi => ({
  getPurchase: async () => ({ purchaseState: 0, ...over }),
  consume: async () => {},
  listVoided: async () => [],
});

describe('verifyPurchase', () => {
  it('accepts a purchased token bound to this account', async () => {
    const play = fake({ obfuscatedExternalAccountId: await accountHash('uid-1') });
    await expect(verifyPurchase(play, 'gems_1400', 'tok', 'uid-1')).resolves.toBeUndefined();
  });
  it('refuses a token bought by another account', async () => {
    const play = fake({ obfuscatedExternalAccountId: await accountHash('uid-2') });
    await expect(verifyPurchase(play, 'gems_1400', 'tok', 'uid-1')).rejects.toBeInstanceOf(PurchaseRefused);
  });
  it('refuses a purchase with no account binding', async () => {
    await expect(verifyPurchase(fake(), 'gems_1400', 'tok', 'uid-1')).rejects.toBeInstanceOf(PurchaseRefused);
  });
  it('refuses a token that is not in the purchased state (pending or cancelled)', async () => {
    const play = fake({ purchaseState: 1, obfuscatedExternalAccountId: await accountHash('uid-1') });
    await expect(verifyPurchase(play, 'gems_1400', 'tok', 'uid-1')).rejects.toBeInstanceOf(PurchaseRefused);
  });
  it('turns a Play API failure into a retryable refusal', async () => {
    const play: PlayApi = { getPurchase: async () => { throw new Error('boom'); }, consume: async () => {}, listVoided: async () => [] };
    await expect(verifyPurchase(play, 'gems_1400', 'tok', 'uid-1')).rejects.toThrow(/Could not verify/);
  });
  it('keys the ledger by a hash of the token, safe as a document id', () => {
    expect(ledgerId('a/b.c-d')).toMatch(/^[0-9a-f]{64}$/);
    expect(ledgerId('a')).not.toBe(ledgerId('b'));
  });
});
