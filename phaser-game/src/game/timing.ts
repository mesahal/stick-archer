/**
 * Release-timing feedback (ECONOMY.md §9.7, PROJECT_DOCUMENTATION.md §4): a label for how well a
 * shot was timed. Feedback only — it changes nothing in the shot and is never sent online.
 */
export type TimingLabel = 'EARLY' | 'GOOD' | 'PERFECT' | 'LATE';

/** Held at full power longer than this is LATE (the sway has moved on). */
export const LATE_AFTER_S = 0.6;

export function timingLabel(charge01: number, heldAtFullS: number): TimingLabel {
  if (charge01 >= 1 && heldAtFullS > LATE_AFTER_S) return 'LATE';
  if (charge01 >= 0.95) return 'PERFECT';
  if (charge01 >= 0.75) return 'GOOD';
  return 'EARLY';
}

export const TIMING_COLOR: Record<TimingLabel, string> = {
  PERFECT: '#ffd933',
  GOOD: '#7be35a',
  EARLY: '#ff9a3d',
  LATE: '#ff6b6b',
};
