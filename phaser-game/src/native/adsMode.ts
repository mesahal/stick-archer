/** DEV only: `?fakeads=1` lets the local engine stand in for the server and the ad network, so the ad buttons can be tried in a desktop browser. Never true in a production build. */
export const fakeAdsOn = (): boolean => import.meta.env.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).has('fakeads');

/** Google's official sample rewarded unit: serves "Test Ad"s, never real ones. */
export const TEST_REWARDED_UNIT = 'ca-app-pub-3940256099942544/5224354917';

/**
 * The ad unit and testing flag for one ad. Live only when the server's answer says `live: true`, this
 * is not a debug build, and a live unit is configured; everything else is a test ad (ECONOMY.md §11.7).
 */
export function chooseAd(mode: { live?: unknown } | null | undefined, env: { debug: boolean; liveUnit: string }) {
  const live = mode?.live === true && !env.debug && !!env.liveUnit;
  return { isTesting: !live, adId: live ? env.liveUnit : TEST_REWARDED_UNIT };
}
