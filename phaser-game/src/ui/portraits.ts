import { ARCHERS, ARCHER_IDS, type ArcherId } from '../economy/data';

/**
 * Every archer has its bust portrait in public/assets/portraits/<art>.jpg (art.test.ts checks the files).
 * A card whose portrait failed to load still works: paint.ts falls back to a bust crop of the idle sprite.
 */
export const PORTRAIT_IDS: ArcherId[] = ARCHER_IDS.map((id) => ARCHERS[id].art);
