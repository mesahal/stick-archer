import { describe, expect, it } from 'vitest';
import { backAction } from './back';

describe('Android back button', () => {
  it('closes an open popup first, anywhere', () => {
    expect(backAction('Game', true)).toBe('close');
    expect(backAction('Menu', true)).toBe('close');
  });
  it('pauses a match, cancels matchmaking, leaves the app from HOME', () => {
    expect(backAction('Game', false)).toBe('pause');
    expect(backAction('Matchmaking', false)).toBe('cancel');
    expect(backAction('Menu', false)).toBe('minimize');
    expect(backAction('Kicked', false)).toBe('minimize'); // "playing on another device": nowhere to go
    expect(backAction('Boot', false)).toBe('none');
    expect(backAction(null, false)).toBe('none');
  });
  it('other screens go to HOME', () => {
    for (const s of ['Archers', 'Shop', 'Goals', 'Challenges', 'Friends', 'Result']) expect(backAction(s, false)).toBe('home');
  });
});
