import { describe, expect, it } from 'vitest';
import { boardPhoto, compareRows, untilWeekEnd, weekEndsAt, weekKey } from './league';

const utc = (s: string) => Date.parse(`${s}Z`);

describe('weekly leaderboard weeks', () => {
  it('starts each week on Monday 00:00 UTC', () => {
    // 2026-11-23 is a Monday, 2026-11-29 a Sunday.
    expect(weekKey(utc('2026-11-23T00:00:00'))).toBe(weekKey(utc('2026-11-29T23:59:59')));
    expect(weekKey(utc('2026-11-22T23:59:59'))).not.toBe(weekKey(utc('2026-11-23T00:00:00')));
    expect(weekKey(utc('2026-11-30T00:00:00'))).not.toBe(weekKey(utc('2026-11-29T23:59:59')));
  });

  it('ends the week at the next Monday midnight', () => {
    expect(weekEndsAt(utc('2026-11-28T10:00:00'))).toBe(utc('2026-11-30T00:00:00'));
    expect(weekEndsAt(utc('2026-11-23T00:00:00'))).toBe(utc('2026-11-30T00:00:00'));
  });

  it('formats time left', () => {
    expect(untilWeekEnd(utc('2026-11-28T10:00:00'))).toBe('1d 14h');
    expect(untilWeekEnd(utc('2026-11-29T21:30:00'))).toBe('2h 30m');
  });

  it('ranks more coins first (not wins), then the earlier finisher', () => {
    const a = { name: 'a', coins: 300, wins: 9, level: 1, archer: 'adventurer' as const, at: 50 };
    const b = { ...a, name: 'b', coins: 500, wins: 2, at: 90 };
    const c = { ...a, name: 'c', coins: 500, wins: 2, at: 10 };
    expect([a, b, c].sort(compareRows).map((r) => r.name)).toEqual(['c', 'b', 'a']);
  });

  it('keeps only Google-hosted https photos on a row', () => {
    const g = 'https://lh3.googleusercontent.com/a/ACg8ocJ=s96-c';
    expect(boardPhoto(g)).toBe(g);
    expect(boardPhoto('http://lh3.googleusercontent.com/a/x')).toBeNull();
    expect(boardPhoto('https://evil.example.com/a.png')).toBeNull();
    expect(boardPhoto('https://googleusercontent.com.evil.io/a')).toBeNull();
    expect(boardPhoto('not a url')).toBeNull();
    expect(boardPhoto(undefined)).toBeNull();
  });
});
