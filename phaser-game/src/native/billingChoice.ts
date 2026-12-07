import { ARCHER_IDS, ArcherId } from '../economy/data';

export const starterArcherKey = 'stickarcher.starterArcher';

type Mem = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
/** The Rare archer chosen for the Starter Bundle before paying, read back once (so a recovered purchase still delivers to them). */
export function pendingArcher(store: Mem): ArcherId | null {
  const v = store.getItem(starterArcherKey);
  store.removeItem(starterArcherKey);
  return ARCHER_IDS.includes(v as ArcherId) ? (v as ArcherId) : null;
}
