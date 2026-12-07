/** DEV only: `?fakeads=1` lets the local engine stand in for the server and the ad network, so the ad buttons can be tried in a desktop browser. Never true in a production build. */
export const fakeAdsOn = (): boolean => import.meta.env.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).has('fakeads');
