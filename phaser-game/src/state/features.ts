/**
 * Game-wide switches the owner sets in the admin panel (Firestore `config/features`), the same for
 * every player: not a per-player setting. The app reads the doc live once Firebase is up (rules let
 * anyone read that one doc) and keeps the last value it saw, so an offline launch uses it too.
 * A build without Firebase, or a doc that was never written, means the defaults (economy/featureFlags.ts):
 * Sit off, the game parts on.
 */
export { DEFAULT_FEATURES, FEATURE_KEYS, readFeatures } from '../economy/featureFlags';
export type { Features } from '../economy/featureFlags';

import { DEFAULT_FEATURES, readFeatures, type Features } from '../economy/featureFlags';

const KEY = 'stickarcher.features.v1';

function cached(): Features {
  try {
    return readFeatures(JSON.parse(globalThis.localStorage?.getItem(KEY) ?? 'null'));
  } catch {
    return { ...DEFAULT_FEATURES };
  }
}

export const features: Features = cached();

/** The server's value arrived (or changed): use it from the next match on, and remember it. */
export function setFeatures(f: Features) {
  Object.assign(features, f);
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(f));
  } catch {
    // storage can be blocked; the live value still applies this session
  }
}

/**
 * Whether a switch is on. In a dev build `?sit=1` / `?sit=0` overrides it, so the game can be tried
 * on a local server that has no Firebase.
 */
export function featureOn(name: keyof Features, search = globalThis.location?.search ?? '', dev = import.meta.env.DEV): boolean {
  if (dev) {
    const p = new URLSearchParams(search);
    // `?sit=1` / `?sit=0` covers all four Sit switches; any key can also be named (`?sitBot=1`, `?online=0`).
    const q = p.get(name) ?? (name.startsWith('sit') ? p.get('sit') : null);
    if (q === '1') return true;
    if (q === '0') return false;
  }
  return features[name];
}

/** Which Sit switch applies to a match: practice vs the computer, a server-bot match, or an online match (a friend duel has its own). */
export function sitKey(mode: 'cpu' | 'bot' | 'online', friendly: boolean | undefined): 'sitPractice' | 'sitBot' | 'sitOnline' | 'sitFriend' {
  if (friendly) return 'sitFriend';
  return mode === 'cpu' ? 'sitPractice' : mode === 'bot' ? 'sitBot' : 'sitOnline';
}
