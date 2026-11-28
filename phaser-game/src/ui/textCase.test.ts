import { describe, expect, it } from 'vitest';
import { buttonCase } from './textCase';

describe('buttonCase', () => {
  it('turns CAPS labels into sentence case', () => {
    expect(buttonCase('PLAY ONLINE')).toBe('Play online');
    expect(buttonCase('USE THIS ARCHER')).toBe('Use this archer');
    expect(buttonCase('GREAT!')).toBe('Great!');
  });
  it('keeps numbers, spacing and known words', () => {
    expect(buttonCase('REFRESH  20')).toBe('Refresh  20');
    expect(buttonCase('SIGN IN WITH GOOGLE')).toBe('Sign in with Google');
    expect(buttonCase('100')).toBe('100');
    expect(buttonCase('25 CARDS')).toBe('25 cards');
    expect(buttonCase('WAITING…')).toBe('Waiting…');
  });
});
