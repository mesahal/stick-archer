import { Capacitor } from '@capacitor/core';
import { accountHash } from '../economy/purchases';
import { chooseAd, fakeAdsOn } from './adsMode';
import type { ShowOutcome } from './adFlow';

/**
 * AdMob rewarded ads through `@capacitor-community/admob` — the only file that touches the plugin.
 * The ad is bound to the player with server-side-verification data (the account hash as user id, the
 * ticket id as custom data), so the server can tell AdMob's callback is for this ad and this player.
 * A no-op on the web build.
 */
const LIVE_UNIT = (import.meta.env.VITE_ADMOB_REWARDED_UNIT as string | undefined) ?? '';
let uid: string | null = null;
let started = false;

export const ads = {
  setUser(u: string | null) {
    uid = u;
  },
  /** Ads run in the Android app (and, in DEV with ?fakeads=1, in a browser against the local engine). */
  available: () => fakeAdsOn() || Capacitor.getPlatform() === 'android',
  async show(o: { ticketId: string; live: boolean; testDevices: string[] }): Promise<ShowOutcome> {
    if (fakeAdsOn()) return 'rewarded';
    if (Capacitor.getPlatform() !== 'android' || !uid) return 'unavailable';
    try {
      const { AdMob, RewardAdPluginEvents } = await import('@capacitor-community/admob');
      if (!started) {
        await AdMob.initialize({ testingDevices: o.testDevices });
        started = true;
      }
      let rewarded = false;
      const h = await AdMob.addListener(RewardAdPluginEvents.Rewarded, () => {
        rewarded = true;
      });
      try {
        const { adId, isTesting } = chooseAd({ live: o.live }, { debug: import.meta.env.DEV, liveUnit: LIVE_UNIT });
        await AdMob.prepareRewardVideoAd({ adId, isTesting, ssv: { userId: await accountHash(uid), customData: o.ticketId } });
        await AdMob.showRewardVideoAd();
      } finally {
        await h.remove();
      }
      return rewarded ? 'rewarded' : 'dismissed';
    } catch (e) {
      console.warn('rewarded ad failed', e);
      return 'failed';
    }
  },
};
