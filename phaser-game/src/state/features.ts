/**
 * Game-wide switches the owner sets in the admin panel (Firestore `config/features`), the same for
 * every player: not a per-player setting. The app reads the doc live once Firebase is up (rules let
 * anyone read that one doc) and keeps the last value it saw, so an offline launch uses it too.
 * A build without Firebase, or a doc that was never written, means every switch is off.
 */
export interface Features {
  /** Sit (`game/duck.ts`): in every match type; online, the host's copy decides (net/match.ts). */
  sit: boolean;
}

export const DEFAULT_FEATURES: Features = { sit: false };

const KEY = 'stickarcher.features.v1';

/** Anything missing or malformed means off. */
export function readFeatures(raw: unknown): Features {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return { sit: o.sit === true };
}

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
    const q = new URLSearchParams(search).get(name);
    if (q === '1') return true;
    if (q === '0') return false;
  }
  return features[name];
}
