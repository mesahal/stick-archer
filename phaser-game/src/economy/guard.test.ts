import { describe, expect, it } from 'vitest';
import {
  activeFlag, BotLogEntry, countPair, DEFAULT_ANTICHEAT, detectCheat, FLAG_MS, judgeIntegrity, logBotMatch,
  PACKAGE_NAME, pairCapped, pairsToday, readConfig,
} from './guard';

const T = 1_800_000_000_000;

describe('config', () => {
  it('defaults when missing or malformed', () => {
    expect(readConfig(undefined)).toEqual(DEFAULT_ANTICHEAT);
    expect(readConfig({ integrity: 'nope', detect: 7, pairLimit: -1 })).toEqual(DEFAULT_ANTICHEAT);
    expect(DEFAULT_ANTICHEAT).toEqual({ integrity: 'log', detect: 'enforce', pairLimit: 3 });
  });
  it('takes valid fields', () => {
    expect(readConfig({ integrity: 'enforce', detect: 'log', pairLimit: 5 })).toEqual({ integrity: 'enforce', detect: 'log', pairLimit: 5 });
  });
});

describe('judgeIntegrity', () => {
  const good = {
    requestDetails: { requestPackageName: PACKAGE_NAME, requestHash: 'h', timestampMillis: String(T - 1000) },
    appIntegrity: { appRecognitionVerdict: 'PLAY_RECOGNIZED' },
    deviceIntegrity: { deviceRecognitionVerdict: ['MEETS_DEVICE_INTEGRITY'] },
  };
  it('ok when every check passes', () => {
    expect(judgeIntegrity(good, 'h', T)).toEqual({ verdict: 'ok', reason: 'ok' });
  });
  it('missing without a payload', () => {
    expect(judgeIntegrity(null, 'h', T).verdict).toBe('missing');
  });
  it('fails each check with its reason', () => {
    expect(judgeIntegrity({ ...good, requestDetails: { ...good.requestDetails, requestPackageName: 'x.y' } }, 'h', T)).toEqual({ verdict: 'fail', reason: 'package' });
    expect(judgeIntegrity(good, 'other', T)).toEqual({ verdict: 'fail', reason: 'hash' });
    expect(judgeIntegrity(good, 'h', T + 6 * 60_000)).toEqual({ verdict: 'fail', reason: 'stale' });
    expect(judgeIntegrity({ ...good, appIntegrity: { appRecognitionVerdict: 'UNRECOGNIZED_VERSION' } }, 'h', T)).toEqual({ verdict: 'fail', reason: 'app' });
    expect(judgeIntegrity({ ...good, deviceIntegrity: { deviceRecognitionVerdict: [] } }, 'h', T)).toEqual({ verdict: 'fail', reason: 'device' });
  });
});

describe('pairs', () => {
  it('counts per opponent per day and caps at the limit', () => {
    let p = pairsToday(undefined, 10);
    for (let i = 0; i < 3; i++) {
      expect(pairCapped(p, 'opp', 3)).toBe(false);
      p = countPair(p, 'opp');
    }
    expect(pairCapped(p, 'opp', 3)).toBe(true);
    expect(pairCapped(p, 'other', 3)).toBe(false);
    expect(pairCapped(pairsToday(p, 11), 'opp', 3)).toBe(false); // new UTC day
  });
});

describe('detectCheat', () => {
  const entry = (i: number, over: Partial<BotLogEntry> = {}): BotLogEntry => ({ at: T - (30 - i) * 180_000, won: true, scores: [5, 2], ms: 120_000, headshots: 2, ...over });
  it('a strong but human history is not flagged', () => {
    let log: BotLogEntry[] = [];
    for (let i = 0; i < 30; i++) log = logBotMatch(log, entry(i, { scores: i % 3 ? [5, 1] : [5, 0], ms: 70_000 }));
    expect(detectCheat(log, T)).toBeNull();
  });
  it('flags more than 30 paid bot matches in an hour', () => {
    let log: BotLogEntry[] = [];
    for (let i = 0; i < 30; i++) log = logBotMatch(log, entry(i, { at: T - 60_000 * i, scores: [5, 2] }));
    expect(detectCheat(log, T)).toBeNull(); // exactly 30
    log = logBotMatch(log, entry(31, { at: T, scores: [5, 2] }));
    expect(log).toHaveLength(31); // the log keeps 31 so "more than 30" is visible
    expect(detectCheat(log, T)).toBe('rate');
  });
  it('flags 20 straight fast 5-0 wins', () => {
    let log: BotLogEntry[] = [];
    for (let i = 0; i < 20; i++) log = logBotMatch(log, entry(i, { scores: [5, 0], ms: 30_000 }));
    expect(detectCheat(log, T)).toBe('perfect');
    log = logBotMatch(log, entry(21, { scores: [5, 1], ms: 30_000 }));
    expect(detectCheat(log, T)).toBeNull();
  });
});

describe('activeFlag', () => {
  it('is active until it expires', () => {
    const f = { until: T + FLAG_MS, reason: 'perfect' };
    expect(activeFlag(f, T)).toEqual(f);
    expect(activeFlag(f, T + FLAG_MS + 1)).toBeNull();
    expect(activeFlag(undefined, T)).toBeNull();
  });
});
