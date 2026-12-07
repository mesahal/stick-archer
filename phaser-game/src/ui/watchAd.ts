import type Phaser from 'phaser';
import { Sfx } from '../audio/sfx';
import { economy } from '../economy';
import type { AdPlacement } from '../economy/ads';
import { ads } from '../native/ads';
import { AdFlowResult, runAdFlow } from '../native/adFlow';
import { CSS } from './theme';
import { toast } from './widgets';

let busy = false;

/** What an ad button says it gives, from the real offer (never a typed-in number); null = not offered now. */
export function adReward(placement: AdPlacement, ref: string): string | null {
  const o = economy.adOffer(placement, ref);
  if (!o.ok) return null;
  if (placement === 'skip') return 'OPEN NOW';
  if (placement === 'swap') return 'SWAP';
  return o.gems ? `+${o.gems} GEMS` : `+${o.coins}`;
}

/**
 * Plays one rewarded ad for a placement and shows the outcome. One at a time: taps while an ad is in
 * flight are ignored. The reward is whatever the server paid (the wallet updates from its answer).
 */
export async function watchAd(scene: Phaser.Scene, placement: AdPlacement, ref: string): Promise<AdFlowResult> {
  if (busy) return { ok: false, reason: 'Busy' };
  if (!ads.available()) {
    toast(scene, 'Rewarded ads are in the Android app', CSS.danger);
    return { ok: false, reason: 'Not available' };
  }
  busy = true;
  Sfx.click();
  toast(scene, 'Loading the ad…');
  try {
    const r = await runAdFlow(placement, ref, {
      request: (p, f) => economy.requestAdTicket(p, f),
      show: (o) => ads.show(o),
      grant: (p, id) => economy.grantAdReward(p, id),
      sleep: (ms) => new Promise((res) => setTimeout(res, ms)),
    });
    if (r.ok) {
      Sfx.coins();
      // A pack (ladder row 3) is shown by the chest reveal, so it gets no toast.
      if (!r.contents) toast(scene, placement === 'skip' ? 'Chest ready!' : placement === 'swap' ? 'Challenge swapped!' : r.gems ? `+${r.gems} gems` : `+${r.coins} coins`, CSS.gold);
    } else toast(scene, r.reason, CSS.danger);
    return r;
  } finally {
    busy = false;
  }
}
