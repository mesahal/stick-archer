import type { ArcherId } from '../economy/data';

/**
 * Archers whose approved bust portrait is in public/assets/portraits/<id>.jpg.
 * Cards for every other archer crop the in-game idle sprite (paintMath.bustCrop).
 * Add an id here only after the owner approves its portrait (spec §5).
 */
export const PORTRAIT_IDS: ArcherId[] = ['adventurer', 'soldier', 'ranger', 'hunter', 'knight', 'shadow', 'phoenix'];
