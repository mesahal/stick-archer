/** Words kept as written when a label is put into sentence case. */
const KEEP_WORD: Record<string, string> = { GOOGLE: 'Google', XP: 'XP', VS: 'VS', OK: 'OK' };

/**
 * Button labels in sentence case ("PLAY ONLINE" → "Play online"), like Cricket League's
 * buttons. Numbers and words in KEEP_WORD are left alone, so callers can keep passing CAPS.
 */
export function buttonCase(label: string): string {
  // Only a word that opens the label is capitalised ("25 CARDS" → "25 cards").
  const opens = (at: number) => !/[A-Za-z0-9]/.test(label.slice(0, at));
  return label.replace(/[A-Za-z][A-Za-z'’]*/g, (w, at: number) => {
    const kept = KEEP_WORD[w.toUpperCase()];
    return kept ?? (opens(at) ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase());
  });
}
