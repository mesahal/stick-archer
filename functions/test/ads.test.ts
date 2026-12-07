import { createSign, generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { adsConfig, adsMode, verifyAdSignature } from '../src/ads';

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const keys = [{ keyId: 7, pem: publicKey.export({ type: 'spki', format: 'pem' }).toString() }];
const NOW = 1_800_000_000_000;

/** A callback query the way AdMob signs it. */
function signed(params: Record<string, string>, over: { keyId?: number; tamper?: boolean } = {}) {
  const content = new URLSearchParams(params).toString();
  const sig = createSign('SHA256').update(content).sign(privateKey).toString('base64url');
  const body = over.tamper ? content.replace('t1', 't2') : content;
  return `${body}&signature=${sig}&key_id=${over.keyId ?? 7}`;
}
const base = { ad_unit: '123', custom_data: 't1', reward_amount: '1', reward_item: 'x', timestamp: String(NOW - 1000), transaction_id: 'tx1', user_id: 'hash1' };

describe('verifyAdSignature', () => {
  it('accepts a correctly signed, fresh callback and returns its params', () => {
    const r = verifyAdSignature(signed(base), keys, NOW);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.params.get('custom_data')).toBe('t1');
  });
  it('refuses a tampered query', () => {
    expect(verifyAdSignature(signed(base, { tamper: true }), keys, NOW)).toMatchObject({ ok: false, reason: 'bad signature' });
  });
  it('refuses an unknown key id (the caller refetches keys once)', () => {
    expect(verifyAdSignature(signed(base, { keyId: 9 }), keys, NOW)).toMatchObject({ ok: false, reason: 'unknown key' });
  });
  it('refuses a missing signature', () => {
    expect(verifyAdSignature('custom_data=t1', keys, NOW)).toMatchObject({ ok: false });
  });
  it('refuses a stale callback', () => {
    const old = signed({ ...base, timestamp: String(NOW - 20 * 60_000) });
    expect(verifyAdSignature(old, keys, NOW)).toMatchObject({ ok: false, reason: 'stale' });
  });
});

describe('ads config', () => {
  it('defaults to test ads when the config is missing or malformed', () => {
    expect(adsMode(adsConfig(undefined), 'u')).toEqual({ live: false, testDevices: [] });
    expect(adsMode(adsConfig({ live: 'yes' }), 'u')).toEqual({ live: false, testDevices: [] });
  });
  it('goes live only when the switch is on, and never for a tester uid', () => {
    const cfg = adsConfig({ live: true, testUids: ['tester'], testDevices: ['AAA'] });
    expect(adsMode(cfg, 'player')).toEqual({ live: true, testDevices: ['AAA'] });
    expect(adsMode(cfg, 'tester')).toEqual({ live: false, testDevices: ['AAA'] });
  });
});
