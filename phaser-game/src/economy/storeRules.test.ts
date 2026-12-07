import { describe, expect, it } from 'vitest';
import { assertKnownContents } from './storeRules';

describe('store contents rule (halal rule 1)', () => {
  it('accepts a plain list of what you get', () => {
    expect(assertKnownContents('300 gems · 5,000 coins')).toBe('300 gems · 5,000 coins');
  });
  it('refuses empty contents', () => {
    expect(() => assertKnownContents('')).toThrow();
    expect(() => assertKnownContents('   ')).toThrow();
  });
  it('refuses mystery contents', () => {
    expect(() => assertKnownContents('x2 ? cards')).toThrow();
    expect(() => assertKnownContents('Random reward')).toThrow();
    expect(() => assertKnownContents('Mystery pack')).toThrow();
  });
});
