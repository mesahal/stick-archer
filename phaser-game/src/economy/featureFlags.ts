/**
 * The game-wide switches in Firestore `config/features` (admin panel → Settings → Game features).
 * One pure module shared by the app (state/features.ts) and the admin function (functions/src/admin.ts),
 * so the two can never disagree about the keys.
 *
 * Two kinds:
 *  - Sit, per match type (`sitPractice`, `sitBot`, `sitOnline`, `sitFriend`): OFF unless the doc says exactly true.
 *  - Game parts (`spinWin`, `targetSmash`, `challenges`, `online`): ON unless the doc says exactly false, because they
 *    already exist today; a missing doc or a missing key must never switch them off.
 * The first doc (2026-12-19) had a single `sit`. Where a per-match key is missing, that legacy `sit` decides it.
 * These are app switches, not server blocks: an old app build ignores them and the economy functions do not check them.
 */
export interface Features {
  sitPractice: boolean;
  sitBot: boolean;
  sitOnline: boolean;
  sitFriend: boolean;
  spinWin: boolean;
  targetSmash: boolean;
  challenges: boolean;
  /** Online duels and friend duels. Off: PLAY meets the server's bot (as when nobody is found); friend duels are refused. */
  online: boolean;
}

export const FEATURE_KEYS = ['sitPractice', 'sitBot', 'sitOnline', 'sitFriend', 'spinWin', 'targetSmash', 'challenges', 'online'] as const satisfies readonly (keyof Features)[];

export const DEFAULT_FEATURES: Features = { sitPractice: false, sitBot: false, sitOnline: false, sitFriend: false, spinWin: true, targetSmash: true, challenges: true, online: true };

/** Anything missing or malformed falls back to the default (and, for Sit, to the legacy `sit`). */
export function readFeatures(raw: unknown): Features {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const legacySit = o.sit === true;
  const sit = (k: string) => (typeof o[k] === 'boolean' ? (o[k] as boolean) : legacySit);
  const part = (k: string) => o[k] !== false;
  return {
    sitPractice: sit('sitPractice'),
    sitBot: sit('sitBot'),
    sitOnline: sit('sitOnline'),
    sitFriend: sit('sitFriend'),
    spinWin: part('spinWin'),
    targetSmash: part('targetSmash'),
    challenges: part('challenges'),
    online: part('online'),
  };
}
