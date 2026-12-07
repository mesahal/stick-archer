import { describe, expect, it } from 'vitest';
import { starterArcherKey, pendingArcher } from './billingChoice';

describe('pending Starter Bundle archer choice', () => {
  it('is remembered per product and read back once', () => {
    const mem = new Map<string, string>();
    const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
    expect(pendingArcher(store)).toBeNull();
    store.setItem(starterArcherKey, 'hunter');
    expect(pendingArcher(store)).toBe('hunter');
    expect(pendingArcher(store)).toBeNull();
  });
  it('ignores a value that is not an archer', () => {
    const store = { getItem: () => 'dragon', setItem: () => {}, removeItem: () => {} };
    expect(pendingArcher(store)).toBeNull();
  });
});
