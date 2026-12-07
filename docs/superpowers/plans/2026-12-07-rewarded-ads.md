# Rewarded ads Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Four opt-in rewarded-ad placements whose rewards the server pays only after AdMob's server-side callback confirms the ad was watched.

**Architecture:** The shared economy engine (`economy.ts`, run on the device and in the `eco` Firebase function through `protocol.ts`) gets ad counters, an open-ticket slot per placement, and two methods (`adRequest`, `adGrant`). A new HTTPS function `adReward` receives AdMob's signed callback and records `adEarned/{ticketId}`; `eco`'s `grantAdReward` pays only when that doc exists and belongs to the caller. A thin wrapper `native/ads.ts` is the only file that touches the AdMob plugin; `native/adFlow.ts` runs request → show → poll-grant and is unit-tested with fakes.

**Tech Stack:** TypeScript, Phaser 3.90, Vitest, Firebase Functions v2 (Node 22), `@capacitor-community/admob@8.5.1` (9.x needs Capacitor 9; this project is on Capacitor 8).

Spec: `docs/superpowers/specs/2026-12-07-rewarded-ads-design.md`. Working tree: `main`, in `/Users/bs01100/projects/my/stick-archer` (the user chose to work directly on `main`).

## Global Constraints

- Test ads by default: the client uses Google's test ad unit unless the server's answer says `live: true`; debug builds (`import.meta.env.DEV`), a missing or failed answer, and uids in `config/ads.testUids` are always test (ECONOMY.md §11.7 rules 1–3).
- At most **6 rewarded ads a day in total**; per-placement caps `double` 5, `skip` 1, `claim2x` 3, `bonusgems` 1; counters reset at UTC midnight; a grant counts, a ticket request does not.
- Rewards are fixed and shown on their button: `double` = 35 × tour multiplier coins (one per `matchId`, only after a match that paid coins); `skip` finishes the unlocking chest; `claim2x` = +100 coins within 10 min after an hourly claim; `bonusgems` = +2 gems within 10 min after a 12-hour claim. Nothing random (halal rule 2).
- Ads need an account (like purchases): signed out or offline says so; the web build says ads are in the Android app.
- Nothing is credited on the device: the server decides every grant; no prediction of these actions.
- Gameplay-rule changes apply in both referees. These actions are economy-only, so `GameScene.ts` and `net/match.ts` are untouched.
- Docs updated in the same change (CLAUDE.md contract); status in PROJECT_DOCUMENTATION §3 stays 🟡 (nothing verified on a real ad).
- Commit message trailer: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## File Structure

| File | Responsibility |
|---|---|
| `phaser-game/src/economy/ads.ts` (new) | Placements, caps and reward constants, `AdsState`, `defaultAds`, `migrateAds` |
| `phaser-game/src/economy/ads.test.ts` (new) | Engine rule tests |
| `phaser-game/src/economy/economy.ts` | `EcoState.ads`, daily reset, `lastMatch` hook in `reportMatch`, `adOffer`/`adRequest`/`adGrant` |
| `phaser-game/src/economy/protocol.ts` | Actions `requestAdTicket`, `grantAdReward`; `ActionContext.ad`; `RunOutput.adEarnedConsumed` |
| `phaser-game/src/economy/remote.ts` | Facade `adOffer`, `requestAdTicket`, `grantAdReward` (+ DEV fake) |
| `functions/src/ads.ts` (new) | `adsConfig`, `adsMode`, `verifyAdSignature`, `getVerifierKeys` |
| `functions/test/ads.test.ts` (new) | Signature and config tests with real EC keys |
| `functions/src/index.ts` | `adReward` function; `eco` wiring |
| `functions/test/eco.emulator.test.ts` | Ticket → callback → grant through the real functions |
| `phaser-game/src/native/adsMode.ts` (new, +test) | `chooseAd` (test/live unit) and `fakeAdsOn` |
| `phaser-game/src/native/ads.ts` (new) | The only AdMob plugin importer |
| `phaser-game/src/native/adFlow.ts` (new, +test) | `runAdFlow`: request, show, poll grant |
| `phaser-game/src/ui/watchAd.ts` (new) | `watchAd(scene, placement, ref)` UI wrapper with a busy guard and toasts |
| `phaser-game/src/ui/chests.ts`, `ui/modals.ts`, `scenes/ResultScene.ts`, `scenes/ShopScene.ts` | Live buttons; the disabled shop button is removed |
| docs | ECONOMY.md, ONLINE_AND_ACCOUNTS.md, DECISIONS.md, PLAY_STORE_RELEASE.md, QA_TEST_PLAN.md |

---

### Task 1: Engine rules

**Files:**
- Create: `phaser-game/src/economy/ads.ts`, `phaser-game/src/economy/ads.test.ts`
- Modify: `phaser-game/src/economy/economy.ts` (`EcoState`, `defaultEco`, `migrateEco`, `ensureDaily`, `reportMatch`, new methods)

**Interfaces:**
- Produces: `AdPlacement`, `AD_PLACEMENTS`, `isAdPlacement`, `ADS`, `AdsState`; `Economy.adOffer(placement, ref)`, `Economy.adRequest(placement, ref, ticketId)`, `Economy.adGrant(placement, ticketId)`.
  - `adOffer` returns `Result<{ coins: number; gems: number }>` (what the button would give, no side effects).
  - `adRequest` returns `Result<{ ticketId: string; reused: boolean }>`.
  - `adGrant` returns `Result<{ coins: number; gems: number }>`.

- [ ] **Step 1: Write `ads.ts`**

```ts
// Rewarded ads (ECONOMY.md §11.3): the shared rules. Pure data, so the device and the eco function agree.
export const AD_PLACEMENTS = ['double', 'skip', 'claim2x', 'bonusgems'] as const;
export type AdPlacement = (typeof AD_PLACEMENTS)[number];
export const isAdPlacement = (v: unknown): v is AdPlacement => AD_PLACEMENTS.includes(v as AdPlacement);

export const ADS = {
  /** Rewarded ads a day, all placements together. */
  dailyTotal: 6,
  perDay: { double: 5, skip: 1, claim2x: 3, bonusgems: 1 } as Record<AdPlacement, number>,
  /** `double`: coins × the tour multiplier of the match it follows. */
  doubleCoins: 35,
  claim2xCoins: 100,
  bonusGems: 2,
  /** A ticket must be granted within this long of being requested. */
  ticketTtlMs: 10 * 60_000,
  /** claim2x / bonusgems are offered this long after the chest was claimed. */
  claimWindowMs: 10 * 60_000,
} as const;

export interface AdsState {
  /** UTC day the counters belong to. */
  day: number;
  count: Record<AdPlacement, number>;
  /** The one open ticket per placement: its id, what it is for (match id / chest slot / chest kind), when asked. */
  open: Partial<Record<AdPlacement, { id: string; ref: string; at: number }>>;
  /** The last match that paid coins, for `double`. */
  lastMatch: { id: string; coins: number; used: boolean } | null;
  /** The chest claim (its timestamp) an ad bonus was already taken for. */
  used: { hourly: number; twelve: number };
}

export const zeroCounts = (): Record<AdPlacement, number> => ({ double: 0, skip: 0, claim2x: 0, bonusgems: 0 });

export const defaultAds = (): AdsState => ({ day: -1, count: zeroCounts(), open: {}, lastMatch: null, used: { hourly: 0, twelve: 0 } });

export function migrateAds(raw: Partial<AdsState> | undefined): AdsState {
  const d = defaultAds();
  if (!raw || typeof raw !== 'object') return d;
  const n = (v: unknown) => Math.max(0, Math.floor(Number(v) || 0));
  const lm = raw.lastMatch;
  return {
    day: typeof raw.day === 'number' ? raw.day : -1,
    count: Object.fromEntries(AD_PLACEMENTS.map((p) => [p, n(raw.count?.[p])])) as Record<AdPlacement, number>,
    open: raw.open && typeof raw.open === 'object' ? { ...raw.open } : {},
    lastMatch: lm && typeof lm.id === 'string' ? { id: lm.id, coins: n(lm.coins), used: !!lm.used } : null,
    used: { hourly: n(raw.used?.hourly), twelve: n(raw.used?.twelve) },
  };
}
```

- [ ] **Step 2: Write the failing tests** in `ads.test.ts`

```ts
import { describe, expect, it } from 'vitest';
import { makeRng } from '../util/math';
import { ADS } from './ads';
import { CHESTS } from './data';
import { DAY_MS, defaultEco, Economy, EcoProfile, migrateEco } from './economy';

function setup() {
  let t = DAY_MS * 20_000 + 3_600_000;
  const prof: EcoProfile = {
    coins: 0, gems: 0, level: 1, xp: 0, totalXp: 0, wins: 0, losses: 0, character: 'adventurer',
    rewardedMatchIds: [], activeMatchId: null, localUid: 'u1', eco: defaultEco(),
    lastHourlyClaim: 0, last12hClaim: 0,
  };
  const eco = new Economy(() => prof, () => {}, () => t, makeRng(7));
  return { prof, eco, advance: (ms: number) => (t += ms) };
}
const win = (matchId: string) => ({ mode: 'online' as const, won: true, matchId, scores: [5, 2] as [number, number], headshots: 0, birds: 0 });
const watch = (eco: Economy, p: Parameters<Economy['adRequest']>[0], ref: string, id: string) => {
  const r = eco.adRequest(p, ref, id);
  return r.ok ? eco.adGrant(p, r.ticketId) : r;
};

describe('rewarded ads (ECONOMY.md §11.3)', () => {
  it('double: after a paid match, +35 x tour coins once per match', () => {
    const { prof, eco } = setup();
    eco.reportMatch(win('m1'));
    const before = prof.coins;
    expect(eco.adOffer('double', 'm1')).toMatchObject({ ok: true, coins: Math.round(ADS.doubleCoins * eco.tour.mult) });
    expect(watch(eco, 'double', 'm1', 't1')).toMatchObject({ ok: true, coins: 35 });
    expect(prof.coins).toBe(before + 35);
    expect(eco.adOffer('double', 'm1').ok).toBe(false); // once per match
    expect(eco.adOffer('double', 'other').ok).toBe(false); // not the last paid match
  });

  it('double: not offered for a practice match (no coins paid)', () => {
    const { eco } = setup();
    eco.reportMatch({ ...win('m1'), mode: 'cpu' });
    expect(eco.adOffer('double', 'm1').ok).toBe(false);
  });

  it('skip: finishes the unlocking chest, and only that', () => {
    const { prof, eco } = setup();
    prof.eco.chests[0] = { tier: 'basic', startedAt: 0, mult: 1 };
    expect(eco.adOffer('skip', '0').ok).toBe(false); // waiting, not unlocking
    eco.startChest(0);
    expect(eco.chestState(0)).toBe('unlocking');
    expect(watch(eco, 'skip', '0', 't1').ok).toBe(true);
    expect(eco.chestState(0)).toBe('ready');
    expect(CHESTS.basic.minutes).toBeGreaterThan(0);
    expect(eco.adOffer('skip', '0').ok).toBe(false); // cap 1 a day, and nothing unlocking
  });

  it('claim2x and bonusgems: only within 10 minutes of the claim, once per claim', () => {
    const { prof, eco, advance } = setup();
    expect(eco.adOffer('claim2x', 'hourly').ok).toBe(false); // nothing claimed yet
    eco.claimTimedChest('hourly');
    const coins = prof.coins;
    expect(watch(eco, 'claim2x', 'hourly', 't1')).toMatchObject({ ok: true, coins: 100 });
    expect(prof.coins).toBe(coins + 100);
    expect(eco.adOffer('claim2x', 'hourly').ok).toBe(false); // same claim
    eco.claimTimedChest('twelve');
    advance(11 * 60_000);
    expect(eco.adOffer('bonusgems', 'twelve').ok).toBe(false); // window over
    advance(-2 * 60_000);
    expect(watch(eco, 'bonusgems', 'twelve', 't2')).toMatchObject({ ok: true, gems: 2 });
  });

  it('refuses a ticket that is not the open one, and a replay', () => {
    const { eco } = setup();
    eco.claimTimedChest('hourly');
    const r = eco.adRequest('claim2x', 'hourly', 'a');
    expect(r.ok).toBe(true);
    expect(eco.adGrant('claim2x', 'wrong').ok).toBe(false);
    expect(eco.adGrant('claim2x', 'a').ok).toBe(true);
    expect(eco.adGrant('claim2x', 'a')).toMatchObject({ ok: false }); // replay
  });

  it('refuses an expired ticket', () => {
    const { eco, advance } = setup();
    eco.claimTimedChest('hourly');
    eco.adRequest('claim2x', 'hourly', 'a');
    advance(ADS.ticketTtlMs + 1);
    expect(eco.adGrant('claim2x', 'a').ok).toBe(false);
  });

  it('asking again for the same thing reuses the open ticket', () => {
    const { eco } = setup();
    eco.claimTimedChest('hourly');
    expect(eco.adRequest('claim2x', 'hourly', 'a')).toMatchObject({ ok: true, ticketId: 'a', reused: false });
    expect(eco.adRequest('claim2x', 'hourly', 'b')).toMatchObject({ ok: true, ticketId: 'a', reused: true });
  });

  it('caps: 3 claim2x a day, 6 ads a day in total, reset at UTC midnight', () => {
    const { prof, eco, advance } = setup();
    for (let i = 0; i < 3; i++) {
      prof.lastHourlyClaim = 0;
      eco.claimTimedChest('hourly');
      expect(watch(eco, 'claim2x', 'hourly', `c${i}`).ok).toBe(true);
      advance(61 * 60_000);
    }
    prof.lastHourlyClaim = 0;
    eco.claimTimedChest('hourly');
    expect(eco.adOffer('claim2x', 'hourly')).toMatchObject({ ok: false, reason: 'No more of these ads today' });
    // 3 doubles + 3 claim2x = 6 total: the total binds before the per-placement cap of 5
    for (let i = 0; i < 3; i++) {
      eco.reportMatch(win(`d${i}`));
      expect(watch(eco, 'double', `d${i}`, `x${i}`).ok).toBe(true);
    }
    eco.reportMatch(win('d9'));
    expect(eco.adOffer('double', 'd9')).toMatchObject({ ok: false, reason: 'No more ads today' });
    advance(DAY_MS);
    eco.reportMatch(win('d10'));
    expect(eco.adOffer('double', 'd10').ok).toBe(true);
  });

  it('an older save without ads state migrates to an empty one', () => {
    const e = migrateEco({} as never, false);
    expect(e.ads).toMatchObject({ day: -1, lastMatch: null, open: {} });
  });
});
```

- [ ] **Step 3: Run the tests to see them fail**

Run: `cd phaser-game && npx vitest run src/economy/ads.test.ts`
Expected: FAIL (`adOffer` is not a function / `ads` missing).

- [ ] **Step 4: Add the state and methods to `economy.ts`**

Imports: `import { ADS, AD_PLACEMENTS, AdPlacement, AdsState, defaultAds, migrateAds, zeroCounts } from './ads';`

In `EcoState` (after `refunds`): `ads: AdsState;`. In `defaultEco()` (after `refunds`): `ads: defaultAds(),`. In `migrateEco` (after the `e.refunds = ...` line): `e.ads = migrateAds(raw?.ads);`.

In `ensureDaily`, inside `if (e.day !== day) {` add after the `e.daily = ...` line:

```ts
      e.ads = { ...e.ads, day, count: zeroCounts(), open: {} };
```

In `reportMatch`, right after `p.coins += coins;` add:

```ts
    // The match that paid coins is the one a rewarded ad can add to (ECONOMY.md §11.3).
    if (coins > 0 && ev.matchId) this.e.ads.lastMatch = { id: ev.matchId, coins: Math.round(ADS.doubleCoins * mult), used: false };
```

Add these methods next to `ackRefund`:

```ts
  // ── rewarded ads (ECONOMY.md §11.3): the server pays these, the device only reads adOffer ──
  /** What the ad would give for this placement and ref now, or why not. No side effects. */
  adOffer(placement: AdPlacement, ref: string): Result<{ coins: number; gems: number }> {
    this.ensureDaily();
    const a = this.e.ads;
    if (AD_PLACEMENTS.reduce((n, p) => n + a.count[p], 0) >= ADS.dailyTotal) return { ok: false, reason: 'No more ads today' };
    if (a.count[placement] >= ADS.perDay[placement]) return { ok: false, reason: 'No more of these ads today' };
    const now = this.now();
    const p = this.prof;
    switch (placement) {
      case 'double': {
        const m = a.lastMatch;
        if (!m || m.id !== ref || m.used || m.coins <= 0) return { ok: false, reason: 'No coins to add to' };
        return { ok: true, coins: m.coins, gems: 0 };
      }
      case 'skip': {
        const i = Number(ref);
        if (!Number.isInteger(i) || this.chestState(i) !== 'unlocking') return { ok: false, reason: 'No chest is unlocking' };
        return { ok: true, coins: 0, gems: 0 };
      }
      case 'claim2x':
        if (!p.lastHourlyClaim || now - p.lastHourlyClaim > ADS.claimWindowMs || a.used.hourly === p.lastHourlyClaim) return { ok: false, reason: 'Claim the hourly reward first' };
        return { ok: true, coins: ADS.claim2xCoins, gems: 0 };
      case 'bonusgems':
        if (!p.last12hClaim || now - p.last12hClaim > ADS.claimWindowMs || a.used.twelve === p.last12hClaim) return { ok: false, reason: 'Claim the 12-hour reward first' };
        return { ok: true, coins: 0, gems: ADS.bonusGems };
    }
  }

  /** Opens a ticket for one ad. Asking again for the same thing returns the open ticket (the ad may already be watched). */
  adRequest(placement: AdPlacement, ref: string, ticketId: string): Result<{ ticketId: string; reused: boolean }> {
    const offer = this.adOffer(placement, ref);
    if (!offer.ok) return offer;
    const now = this.now();
    const open = this.e.ads.open[placement];
    if (open && open.ref === ref && now - open.at <= ADS.ticketTtlMs) return { ok: true, ticketId: open.id, reused: true };
    this.e.ads.open[placement] = { id: ticketId, ref, at: now };
    this.commit();
    return { ok: true, ticketId, reused: false };
  }

  /** Pays the open ticket once. The caller (the eco function) has checked the ad network confirmed it. */
  adGrant(placement: AdPlacement, ticketId: string): Result<{ coins: number; gems: number }> {
    this.ensureDaily();
    const a = this.e.ads;
    const open = a.open[placement];
    if (!open || open.id !== ticketId) return { ok: false, reason: 'This ad was already used' };
    const now = this.now();
    if (now - open.at > ADS.ticketTtlMs) {
      delete a.open[placement];
      this.commit();
      return { ok: false, reason: 'This ad expired, watch another' };
    }
    const offer = this.adOffer(placement, open.ref);
    if (!offer.ok) return offer;
    const p = this.prof;
    p.coins += offer.coins;
    p.gems += offer.gems;
    if (placement === 'double') a.lastMatch!.used = true;
    else if (placement === 'skip') {
      const c = this.e.chests[Number(open.ref)]!;
      c.startedAt = now - CHESTS[c.tier].minutes * 60_000;
    } else if (placement === 'claim2x') a.used.hourly = p.lastHourlyClaim;
    else a.used.twelve = p.last12hClaim;
    a.count[placement]++;
    delete a.open[placement];
    this.commit();
    return { ok: true, coins: offer.coins, gems: offer.gems };
  }
```

- [ ] **Step 5: Run the tests**

Run: `cd phaser-game && npx vitest run src/economy/ads.test.ts && npm run typecheck`
Expected: all pass; typecheck clean (fix any exhaustive-switch complaint by keeping the four cases as written).

- [ ] **Step 6: Run the whole suite, then commit**

Run: `cd phaser-game && npm test`
Expected: all pass (300 + the new ones).

```bash
git add phaser-game/src/economy/ads.ts phaser-game/src/economy/ads.test.ts phaser-game/src/economy/economy.ts
git commit -m "Add the rewarded-ad rules to the shared economy engine

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Protocol and facade

**Files:**
- Modify: `phaser-game/src/economy/protocol.ts`, `phaser-game/src/economy/remote.ts`, `phaser-game/src/economy/protocol.test.ts`

**Interfaces:**
- Consumes: Task 1 `Economy.adRequest/adGrant`.
- Produces:
  - Actions `requestAdTicket {placement, ref}` and `grantAdReward {placement, ticketId}`.
  - `ActionContext.ad?: { ticketId?: string; earned?: boolean }`; `RunOutput.adEarnedConsumed?: string` (the ticket doc the function deletes).
  - Facade `economy.adOffer(p, ref)`, `economy.requestAdTicket(p, ref): Promise<AdTicketReply>`, `economy.grantAdReward(p, ticketId): Promise<AdGrantReply>`.

- [ ] **Step 1: Write the failing protocol tests** (append to `protocol.test.ts`, inside the main `describe`)

```ts
  it('requestAdTicket opens a ticket; grantAdReward pays only when the ad was confirmed', () => {
    let s = run(null, 'load').state;
    s = run(s, 'claimTimedChest', { kind: 'hourly' }).state;
    const coins = s.coins;
    const ctx = (ad: { ticketId?: string; earned?: boolean }) => ({ ad });
    const req = runAction(s, 'uid-1', { action: 'requestAdTicket', args: { placement: 'claim2x', ref: 'hourly' } }, T, rng(), false, ctx({ ticketId: 'tk1' }));
    expect(req.result).toMatchObject({ ok: true, ticketId: 'tk1' });
    const unconfirmed = runAction(req.state, 'uid-1', { action: 'grantAdReward', args: { placement: 'claim2x', ticketId: 'tk1' } }, T, rng(), false, ctx({ earned: false }));
    expect(unconfirmed.result).toMatchObject({ ok: false, pending: true });
    expect(unconfirmed.state.coins).toBe(coins);
    const paid = runAction(req.state, 'uid-1', { action: 'grantAdReward', args: { placement: 'claim2x', ticketId: 'tk1' } }, T, rng(), false, ctx({ earned: true }));
    expect(paid.result).toMatchObject({ ok: true, coins: 100 });
    expect(paid.state.coins).toBe(coins + 100);
    expect(paid.adEarnedConsumed).toBe('tk1');
  });

  it('the ad actions refuse bad arguments', () => {
    const s = run(null, 'load').state;
    expect(() => run(s, 'requestAdTicket', { placement: 'nope', ref: 'x' })).toThrow(ArgError);
    expect(() => run(s, 'requestAdTicket', { placement: 'double' })).toThrow(ArgError);
    expect(() => run(s, 'grantAdReward', { placement: 'double' })).toThrow(ArgError);
  });
```

- [ ] **Step 2: Run to see them fail**

Run: `cd phaser-game && npx vitest run src/economy/protocol.test.ts`
Expected: FAIL (unknown action).

- [ ] **Step 3: Wire `protocol.ts`**

- Import `isAdPlacement` from `./ads`.
- Add to the `EcoAction` union (next to `'redeemPurchase' | 'ackRefund'`): `| 'requestAdTicket' | 'grantAdReward'`.
- In `ActionContext` add:

```ts
  /** For requestAdTicket: the one-time id the function minted. For grantAdReward: the ad network confirmed this ticket for this account (the function checked adEarned). */
  ad?: { ticketId?: string; earned?: boolean };
```

- In `RunOutput` add: `/** adEarned/{id} to delete in the same transaction once its ticket is paid. */ adEarnedConsumed?: string;`
- Add `let adEarnedConsumed: string | undefined;` next to `const purchaseWrites ...`.
- Add the cases next to `case 'ackRefund'`:

```ts
    case 'requestAdTicket': {
      if (!isAdPlacement(a.placement)) throw new ArgError('bad placement');
      const ref = str(a.ref, 64, 'ref');
      const id = ctx.ad?.ticketId;
      if (!id) throw new ArgError('no ticket');
      result = eco.adRequest(a.placement, ref, id);
      break;
    }
    case 'grantAdReward': {
      if (!isAdPlacement(a.placement)) throw new ArgError('bad placement');
      const id = str(a.ticketId, 64, 'ticket');
      if (ctx.ad?.earned !== true) {
        result = { ok: false, pending: true, reason: 'Ad not confirmed yet' };
        break;
      }
      const g = eco.adGrant(a.placement, id);
      result = g;
      if (g.ok) adEarnedConsumed = id;
      break;
    }
```

- In the returned object add: `...(adEarnedConsumed ? { adEarnedConsumed } : {}),`.

- [ ] **Step 4: Facade in `remote.ts`** (next to `redeemPurchase`)

```ts
  // ── rewarded ads (docs/superpowers/specs/2026-12-07-rewarded-ads-design.md): server-only ──
  /** What the ad would give right now, or why not (read from the synced state; no call). */
  adOffer(placement: AdPlacement, ref: string) { return this.engine.adOffer(placement, ref); }
  async requestAdTicket(placement: AdPlacement, ref: string): Promise<AdTicketReply> {
    if (!this.remote) {
      // DEV only (?fakeads=1): the local engine plays the server so the buttons can be tried in a browser.
      if (fakeAdsOn()) return { ...this.engine.adRequest(placement, ref, `fake-${++this.fakeAdSeq}`), live: false, testDevices: [] };
      return { ok: false, reason: 'Ads need an account' };
    }
    const r = (await this.send({ action: 'requestAdTicket', args: { placement, ref } })) as AdTicketReply | null;
    return r ?? { ok: false, reason: OFFLINE };
  }
  async grantAdReward(placement: AdPlacement, ticketId: string): Promise<AdGrantReply> {
    if (!this.remote) {
      if (fakeAdsOn()) return this.engine.adGrant(placement, ticketId);
      return { ok: false, reason: 'Ads need an account' };
    }
    const r = (await this.send({ action: 'grantAdReward', args: { placement, ticketId } })) as AdGrantReply | null;
    return r ?? { ok: false, reason: OFFLINE };
  }
```

Add near the top of `remote.ts`:

```ts
import type { AdPlacement } from './ads';
import { fakeAdsOn } from '../native/adsMode';

export type AdTicketReply =
  | { ok: true; ticketId: string; reused: boolean; live: boolean; testDevices: string[] }
  | { ok: false; reason: string };
export type AdGrantReply = { ok: true; coins: number; gems: number } | { ok: false; reason: string; pending?: boolean };
```

and a field `private fakeAdSeq = 0;` in the class. (`fakeAdsOn` is created in Task 5; until then add this stub file so Task 2 typechecks.)

Create `phaser-game/src/native/adsMode.ts` now with the DEV switch only (Task 5 extends it):

```ts
/** DEV only: `?fakeads=1` lets the local engine stand in for the server and the ad network, so the ad buttons can be tried in a desktop browser. Never true in a production build. */
export const fakeAdsOn = (): boolean => import.meta.env.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).has('fakeads');
```

For the `adRequest` return in the fake branch the spread must satisfy `AdTicketReply`: the engine's `{ ok: true, ticketId, reused }` plus `live`/`testDevices` does; the failure branch spreads `{ok:false, reason}` plus extra fields, which is accepted.

- [ ] **Step 5: Run**

Run: `cd phaser-game && npx vitest run src/economy && npm run typecheck`
Expected: pass.

- [ ] **Step 6: Commit**

```bash
git add phaser-game/src/economy/protocol.ts phaser-game/src/economy/protocol.test.ts phaser-game/src/economy/remote.ts phaser-game/src/native/adsMode.ts
git commit -m "Add the requestAdTicket and grantAdReward actions

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Server functions

**Files:**
- Create: `functions/src/ads.ts`, `functions/test/ads.test.ts`
- Modify: `functions/src/index.ts`

**Interfaces:**
- Consumes: Task 2 `ActionContext.ad`, `RunOutput.adEarnedConsumed`; `accountHash` from `phaser-game/src/economy/purchases`.
- Produces: `adsConfig(raw)`, `adsMode(cfg, uid)`, `verifyAdSignature(rawQuery, keys, now)`, `getVerifierKeys(force?)`, HTTPS function `adReward`, and `eco` support for the two actions.

AdMob SSV scheme (Google's docs, "Validate server-side verification callbacks"): the callback is a GET whose query ends with `&signature=<base64url DER ECDSA over SHA-256>&key_id=<n>`; the signed content is everything before `&signature=`; keys come from `https://www.gstatic.com/admob/reward/verifier-keys.json` as `{ keys: [{ keyId, pem, base64 }] }`. Re-check this against the current docs while implementing (spec §10 open item).

- [ ] **Step 1: Write the failing tests** `functions/test/ads.test.ts` (real EC keys, no network)

```ts
import { createSign, generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { adsConfig, adsMode, verifyAdSignature } from '../src/ads';

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const keys = [{ keyId: 7, pem: publicKey.export({ type: 'spki', format: 'pem' }).toString() }];
const NOW = 1_800_000_000_000;

/** A callback query the way AdMob signs it. */
function signed(params: Record<string, string>, over: { keyId?: number; tamper?: boolean } = {}) {
  const content = new URLSearchParams(params).toString();
  const sig = createSign('SHA256').update(content).sign(privateKey).toString('base64url');
  const body = over.tamper ? content.replace('t1', 't2') : content;
  return `${body}&signature=${sig}&key_id=${over.keyId ?? 7}`;
}
const base = { ad_unit: '123', custom_data: 't1', reward_amount: '1', reward_item: 'x', timestamp: String(NOW - 1000), transaction_id: 'tx1', user_id: 'hash1' };

describe('verifyAdSignature', () => {
  it('accepts a correctly signed, fresh callback and returns its params', () => {
    const r = verifyAdSignature(signed(base), keys, NOW);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.params.get('custom_data')).toBe('t1');
  });
  it('refuses a tampered query', () => {
    expect(verifyAdSignature(signed(base, { tamper: true }), keys, NOW)).toMatchObject({ ok: false, reason: 'bad signature' });
  });
  it('refuses an unknown key id (the caller refetches keys once)', () => {
    expect(verifyAdSignature(signed(base, { keyId: 9 }), keys, NOW)).toMatchObject({ ok: false, reason: 'unknown key' });
  });
  it('refuses a missing signature', () => {
    expect(verifyAdSignature('custom_data=t1', keys, NOW)).toMatchObject({ ok: false });
  });
  it('refuses a stale callback', () => {
    const old = signed({ ...base, timestamp: String(NOW - 20 * 60_000) });
    expect(verifyAdSignature(old, keys, NOW)).toMatchObject({ ok: false, reason: 'stale' });
  });
});

describe('ads config', () => {
  it('defaults to test ads when the config is missing or malformed', () => {
    expect(adsMode(adsConfig(undefined), 'u')).toEqual({ live: false, testDevices: [] });
    expect(adsMode(adsConfig({ live: 'yes' }), 'u')).toEqual({ live: false, testDevices: [] });
  });
  it('goes live only when the switch is on, and never for a tester uid', () => {
    const cfg = adsConfig({ live: true, testUids: ['tester'], testDevices: ['AAA'] });
    expect(adsMode(cfg, 'player')).toEqual({ live: true, testDevices: ['AAA'] });
    expect(adsMode(cfg, 'tester')).toEqual({ live: false, testDevices: ['AAA'] });
  });
});
```

- [ ] **Step 2: Run to see them fail**

Run: `cd functions && npx vitest run test/ads.test.ts`
Expected: FAIL (module missing).

- [ ] **Step 3: Write `functions/src/ads.ts`**

```ts
import { createVerify } from 'node:crypto';

/** config/ads, owned by the owner: the live switch (off until production) and who always gets test ads. */
export interface AdsConfig {
  live: boolean;
  testUids: string[];
  testDevices: string[];
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 200) : []);

/** Anything missing or malformed means test ads (ECONOMY.md §11.7 rule 1). */
export const adsConfig = (raw: unknown): AdsConfig => {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return { live: r.live === true, testUids: strings(r.testUids), testDevices: strings(r.testDevices) };
};

/** What the client is told: live only when the switch is on and this account is not a tester. */
export const adsMode = (c: AdsConfig, uid: string) => ({ live: c.live && !c.testUids.includes(uid), testDevices: c.testDevices });

export interface VerifierKey {
  keyId: number;
  pem: string;
}
export const VERIFIER_KEYS_URL = 'https://www.gstatic.com/admob/reward/verifier-keys.json';
/** A callback older than this is refused (it is sent right after the ad). */
export const SSV_MAX_AGE_MS = 15 * 60_000;

export type SsvResult = { ok: true; params: URLSearchParams } | { ok: false; reason: string };

/** Checks an AdMob server-side-verification callback against Google's public keys. */
export function verifyAdSignature(rawQuery: string, keys: VerifierKey[], now: number): SsvResult {
  const q = rawQuery.replace(/^\?/, '');
  const at = q.indexOf('&signature=');
  if (at < 0) return { ok: false, reason: 'no signature' };
  const content = q.slice(0, at);
  const tail = new URLSearchParams(q.slice(at + 1));
  const sig = tail.get('signature');
  const keyId = Number(tail.get('key_id'));
  const key = keys.find((k) => k.keyId === keyId);
  if (!sig || !key) return { ok: false, reason: key ? 'no signature' : 'unknown key' };
  let valid = false;
  try {
    valid = createVerify('SHA256').update(content).verify(key.pem, Buffer.from(sig, 'base64url'));
  } catch {
    valid = false;
  }
  if (!valid) return { ok: false, reason: 'bad signature' };
  const params = new URLSearchParams(content);
  const ts = Number(params.get('timestamp'));
  if (!Number.isFinite(ts) || Math.abs(now - ts) > SSV_MAX_AGE_MS) return { ok: false, reason: 'stale' };
  return { ok: true, params };
}

let cache: { keys: VerifierKey[]; at: number } | null = null;
/** Google's verifier keys, cached a day; `force` refetches (an unknown key id means they rotated). */
export async function getVerifierKeys(force = false, fetcher: typeof fetch = fetch): Promise<VerifierKey[]> {
  if (!force && cache && Date.now() - cache.at < 24 * 3600_000) return cache.keys;
  const resp = await fetcher(VERIFIER_KEYS_URL);
  if (!resp.ok) throw new Error(`verifier keys ${resp.status}`);
  const j = (await resp.json()) as { keys?: { keyId: number; pem: string }[] };
  cache = { keys: (j.keys ?? []).map((k) => ({ keyId: Number(k.keyId), pem: k.pem })), at: Date.now() };
  return cache.keys;
}
```

- [ ] **Step 4: Run the tests**

Run: `cd functions && npx vitest run test/ads.test.ts`
Expected: all pass.

- [ ] **Step 5: Wire `functions/src/index.ts`**

Imports:

```ts
import { adsConfig, adsMode, getVerifierKeys, verifyAdSignature } from './ads';
import { accountHash, clawback, PurchaseDoc } from '../../phaser-game/src/economy/purchases';
```

(the existing line imports `clawback, PurchaseDoc` from `purchases` — add `accountHash` to it instead of a second import.)

Inside `eco`, just before `const out = await db.runTransaction(`, after the `redeem` block:

```ts
    // Rewarded ads: the one-time ticket id for an ad, and the check that the ad network confirmed it.
    let ad: { ticketId?: string; earned?: boolean } | undefined;
    if (req.action === 'requestAdTicket') ad = { ticketId: randomUUID() };
    if (req.action === 'grantAdReward') {
      const id = typeof (req.args as { ticketId?: unknown } | undefined)?.ticketId === 'string' ? (req.args as { ticketId: string }).ticketId : '';
      if (!id || id.length > 64) throw new HttpsError('invalid-argument', 'bad ticket');
      const earned = await db.doc(`adEarned/${id}`).get();
      const mine = earned.exists && earned.get('accountHash') === (await accountHash(uid)) && (earned.get('expireAt') as number) > Date.now();
      if (!mine) {
        // Not confirmed yet (the app retries for a few seconds), or not this account's ticket: nothing changes.
        const snap = await ref.get();
        const state = snap.exists ? stripTs(snap.data() as EcoSnapshot) : runAction(null, uid, { action: 'load' }, Date.now(), rng, linked).state;
        return { result: { ok: false, pending: true, reason: 'Ad not confirmed yet' }, state };
      }
      ad = { ticketId: id, earned: true };
    }
```

Pass `ad` in the `runAction` context: change `{ matches, bots, config: cfg, integrity, flagCleared, purchase }` to `{ matches, bots, config: cfg, integrity, flagCleared, purchase, ad }`.

After `for (const [token, d] of Object.entries(r.purchaseWrites ?? {})) ...` add:

```ts
      if (r.adEarnedConsumed) tx.delete(db.doc(`adEarned/${r.adEarnedConsumed}`));
```

After the `issueLoadout` block (before `return out;`) add:

```ts
    // A new ticket also tells the app whether to load live or test ads (config/ads; test unless the owner switched live on).
    if (req.action === 'requestAdTicket' && (out.result as { ok?: boolean }).ok) {
      const mode = adsMode(adsConfig((await db.doc('config/ads').get()).data()), uid);
      return { result: { ...(out.result as object), ...mode }, state: out.state };
    }
```

Add the callback function after `voidedPurchasesSweep`:

```ts
/**
 * AdMob's server-side verification callback (GET). It never touches balances: it only records that
 * the ad behind a ticket was watched, for `eco`'s grantAdReward to find. A ticket is recorded once.
 */
export const adReward = onRequest({ region: 'asia-south1', maxInstances: 10 }, async (req, res) => {
  if (req.method !== 'GET') {
    res.status(405).send('GET only');
    return;
  }
  const raw = req.url.split('?')[1] ?? '';
  try {
    let r = verifyAdSignature(raw, await getVerifierKeys(), Date.now());
    if (!r.ok && r.reason === 'unknown key') r = verifyAdSignature(raw, await getVerifierKeys(true), Date.now());
    if (!r.ok) {
      console.warn('adReward refused:', r.reason);
      res.status(403).send(r.reason);
      return;
    }
    const ticketId = r.params.get('custom_data') ?? '';
    const user = r.params.get('user_id') ?? '';
    if (!ticketId || ticketId.length > 64 || !user) {
      res.status(400).send('missing ids');
      return;
    }
    const now = Date.now();
    await db
      .doc(`adEarned/${ticketId}`)
      .create({ accountHash: user, earnedAt: now, expireAt: now + 30 * 60_000 })
      .catch((e: { code?: number }) => {
        if (e?.code !== 6) throw e; // 6 = ALREADY_EXISTS: AdMob retried; the ticket is already recorded
      });
    res.status(200).send('ok');
  } catch (e) {
    console.error('adReward failed', e);
    res.status(500).send('error');
  }
});
```

`functions/build.mjs` bundles by entry, so `adReward` is exported automatically; `firestore.rules` already denies every collection it does not list, so `adEarned` is server-only. Orphan `adEarned` docs (a ticket never granted) are harmless; the owner can add a Firestore TTL policy on `adEarned.expireAt` (listed in the owner steps, Task 7).

- [ ] **Step 6: Typecheck and run the unit tests**

Run: `cd functions && npm run typecheck && npx vitest run test/ads.test.ts test/billing.test.ts`
Expected: pass.

- [ ] **Step 7: Commit**

```bash
git add functions/src/ads.ts functions/test/ads.test.ts functions/src/index.ts
git commit -m "Add the AdMob callback function and server-side ad grants

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Emulator test

**Files:**
- Modify: `functions/test/eco.emulator.test.ts`

**Interfaces:**
- Consumes: Task 3 (`eco` actions, `adEarned/{id}`, `config/ads`).

The emulator suite signs in anonymous users and calls `eco`; it reads server-only docs through the emulator's admin access (see the `integrity/{uid}` check near the top of the file for the exact helper). A signed AdMob callback can't be produced against the real function in the emulator (it needs Google's keys), so the test writes the `adEarned` doc directly with admin access, exactly what `adReward` would write.

- [ ] **Step 1: Add the test** inside the `describe('eco callable (emulator)')` block (reuse the file's `call`, `auth` and its admin-write helper used for `integrity`; copy the helper's pattern for a Firestore REST write with `Authorization: Bearer owner`):

```ts
  it('rewarded ads: a ticket is paid only after the callback recorded it, once', async () => {
    const uid = auth.currentUser!.uid;
    await call('claimTimedChest', { kind: 'hourly' });
    const t = await call('requestAdTicket', { placement: 'claim2x', ref: 'hourly' });
    expect(t.result).toMatchObject({ ok: true, live: false });
    const ticketId = t.result.ticketId as string;
    // Not confirmed by AdMob yet: pending, nothing paid.
    const before = (await call('load')).state.coins as number;
    const early = await call('grantAdReward', { placement: 'claim2x', ticketId });
    expect(early.result).toMatchObject({ ok: false, pending: true });
    expect(early.state.coins).toBe(before);
    // The callback (adReward) records the ad for this account.
    await adminSet(`adEarned/${ticketId}`, { accountHash: await accountHash(uid), earnedAt: Date.now(), expireAt: Date.now() + 60_000 });
    const paid = await call('grantAdReward', { placement: 'claim2x', ticketId });
    expect(paid.result).toMatchObject({ ok: true, coins: 100 });
    expect(paid.state.coins).toBe(before + 100);
    // The ticket doc is gone and a replay pays nothing.
    const again = await call('grantAdReward', { placement: 'claim2x', ticketId });
    expect(again.result).toMatchObject({ ok: false });
    expect(again.state.coins).toBe(before + 100);
  });

  it('rewarded ads: another account cannot use a ticket recorded for this one', async () => {
    const t = await call('requestAdTicket', { placement: 'bonusgems', ref: 'twelve' }).catch(() => null);
    // Not claimable yet: the ticket request itself is refused.
    expect(t?.result).toMatchObject({ ok: false });
    await call('claimTimedChest', { kind: 'twelve' });
    const ok = await call('requestAdTicket', { placement: 'bonusgems', ref: 'twelve' });
    const ticketId = ok.result.ticketId as string;
    await adminSet(`adEarned/${ticketId}`, { accountHash: await accountHash(auth.currentUser!.uid), earnedAt: Date.now(), expireAt: Date.now() + 60_000 });
    const stolen = await callB('grantAdReward', { placement: 'bonusgems', ticketId });
    expect(stolen.result).toMatchObject({ ok: false, pending: true });
  });
```

Add `import { accountHash } from '../../phaser-game/src/economy/purchases';` at the top. Define `adminSet` next to the existing admin helper as a Firestore REST PATCH on `http://127.0.0.1:8080/v1/projects/demo-stick-archer/databases/(default)/documents/<path>` with the header `Authorization: Bearer owner`, converting `{accountHash, earnedAt, expireAt}` into `fields` (`stringValue`, `integerValue`). Follow the existing `integrity` read helper in this file for the base URL and header; write the doc with `fetch(url, { method: 'PATCH', body: JSON.stringify({ fields }) })`.

If `call('requestAdTicket', ...)` for a refused request returns `{ ok:false }` through `result` rather than throwing (it does: refusals are results), drop the `.catch(() => null)`.

- [ ] **Step 2: Run the emulator suite**

Run: `cd functions && JAVA_HOME=$(/usr/libexec/java_home -v 21) npm run test:emulator`
Expected: all pass (29 before + 2 new).

- [ ] **Step 3: Commit**

```bash
git add functions/test/eco.emulator.test.ts
git commit -m "Test ad tickets end to end through the eco function

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Client wrapper and ad flow

**Files:**
- Modify: `phaser-game/package.json` (+ lock), `phaser-game/src/native/adsMode.ts`, `phaser-game/src/account/account.ts` (line near `billing.init`), `phaser-game/android/app/src/main/AndroidManifest.xml`, `phaser-game/android/app/src/main/res/values/strings.xml`
- Create: `phaser-game/src/native/ads.ts`, `phaser-game/src/native/adFlow.ts`, `phaser-game/src/native/adsMode.test.ts`, `phaser-game/src/native/adFlow.test.ts`

**Interfaces:**
- Consumes: Task 2 facade (`economy.requestAdTicket`, `economy.grantAdReward`).
- Produces: `ads.setUser(uid)`, `ads.available()`, `ads.show({ticketId, live, testDevices}): Promise<ShowOutcome>`; `chooseAd`; `runAdFlow(placement, ref, deps, opts?)`; `AdFlowResult`.

- [ ] **Step 1: Install the plugin (pinned to the Capacitor 8 line)**

Run: `cd phaser-game && npm install @capacitor-community/admob@8.5.1 --save-exact && npx cap sync android`
Expected: installs; `cap sync` lists `@capacitor-community/admob`. (9.0.0 needs Capacitor 9, so do not take `latest`.)

Add the AdMob application id as a string resource and reference it. Google's sample app id is used until the owner has an AdMob app; the production id replaces it (owner step B-ads-1).

`android/app/src/main/res/values/strings.xml`: add `<string name="admob_app_id">ca-app-pub-3940256099942544~3347511713</string>` inside `<resources>`.

`AndroidManifest.xml`: inside `<application>` add
`<meta-data android:name="com.google.android.gms.ads.APPLICATION_ID" android:value="@string/admob_app_id"/>`.

- [ ] **Step 2: Write the failing tests**

`src/native/adsMode.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { chooseAd, TEST_REWARDED_UNIT } from './adsMode';

describe('chooseAd (ECONOMY.md §11.7: test ads unless the server says live)', () => {
  const env = { debug: false, liveUnit: 'ca-app-pub-1/2' };
  it('uses the test unit by default and when the answer is missing or odd', () => {
    for (const mode of [undefined, null, {}, { live: false }, { live: 'true' }]) {
      expect(chooseAd(mode as never, env)).toEqual({ isTesting: true, adId: TEST_REWARDED_UNIT });
    }
  });
  it('uses the live unit only when the server says live', () => {
    expect(chooseAd({ live: true }, env)).toEqual({ isTesting: false, adId: 'ca-app-pub-1/2' });
  });
  it('never goes live in a debug build or with no live unit configured', () => {
    expect(chooseAd({ live: true }, { ...env, debug: true }).isTesting).toBe(true);
    expect(chooseAd({ live: true }, { ...env, liveUnit: '' }).isTesting).toBe(true);
  });
});
```

`src/native/adFlow.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { AdFlowDeps, runAdFlow } from './adFlow';

const mk = (over: Partial<AdFlowDeps> = {}): AdFlowDeps & { shown: number } => {
  const d = {
    shown: 0,
    request: async () => ({ ok: true as const, ticketId: 't1', reused: false, live: false, testDevices: [] }),
    show: async () => {
      d.shown++;
      return 'rewarded' as const;
    },
    grant: async () => ({ ok: true as const, coins: 100, gems: 0 }),
    sleep: async () => {},
    ...over,
  } as AdFlowDeps & { shown: number };
  return d;
};

describe('runAdFlow', () => {
  it('request, show, grant: returns the reward', async () => {
    const d = mk();
    expect(await runAdFlow('claim2x', 'hourly', d)).toEqual({ ok: true, coins: 100, gems: 0 });
    expect(d.shown).toBe(1);
  });
  it('stops at a refused request without showing an ad', async () => {
    const d = mk({ request: async () => ({ ok: false, reason: 'No more ads today' }) });
    expect(await runAdFlow('claim2x', 'hourly', d)).toEqual({ ok: false, reason: 'No more ads today' });
    expect(d.shown).toBe(0);
  });
  it('reports no ad available when the ad cannot be shown', async () => {
    for (const out of ['unavailable', 'failed'] as const) {
      const d = mk({ show: async () => out });
      expect(await runAdFlow('skip', '0', d)).toEqual({ ok: false, reason: 'No ad available right now' });
    }
  });
  it('asks the player to watch the whole ad when it was closed early', async () => {
    const d = mk({ show: async () => 'dismissed' });
    expect(await runAdFlow('skip', '0', d)).toEqual({ ok: false, reason: 'Watch the whole ad to get the reward' });
  });
  it('polls while the callback is pending, then pays', async () => {
    let n = 0;
    const d = mk({ grant: async () => (++n < 4 ? { ok: false as const, reason: 'Ad not confirmed yet', pending: true } : { ok: true as const, coins: 0, gems: 2 }) });
    expect(await runAdFlow('bonusgems', 'twelve', d)).toEqual({ ok: true, coins: 0, gems: 2 });
    expect(n).toBe(4);
  });
  it('gives up after the tries and says so (the ticket stays valid)', async () => {
    const d = mk({ grant: async () => ({ ok: false as const, reason: 'Ad not confirmed yet', pending: true }) });
    expect(await runAdFlow('claim2x', 'hourly', d, { tries: 3, everyMs: 1 })).toEqual({ ok: false, reason: "Couldn't confirm the ad, try again" });
  });
  it('a reused ticket is tried first, without showing a second ad if it was already confirmed', async () => {
    const d = mk({ request: async () => ({ ok: true as const, ticketId: 't1', reused: true, live: false, testDevices: [] }) });
    expect(await runAdFlow('claim2x', 'hourly', d)).toEqual({ ok: true, coins: 100, gems: 0 });
    expect(d.shown).toBe(0);
  });
  it('a reused ticket that is still unconfirmed shows the ad with the same ticket', async () => {
    let first = true;
    const d = mk({
      request: async () => ({ ok: true as const, ticketId: 't1', reused: true, live: false, testDevices: [] }),
      grant: async () => (first ? ((first = false), { ok: false as const, reason: 'Ad not confirmed yet', pending: true }) : { ok: true as const, coins: 100, gems: 0 }),
    });
    expect(await runAdFlow('claim2x', 'hourly', d)).toEqual({ ok: true, coins: 100, gems: 0 });
    expect(d.shown).toBe(1);
  });
});
```

- [ ] **Step 3: Run to see them fail**

Run: `cd phaser-game && npx vitest run src/native/adsMode.test.ts src/native/adFlow.test.ts`
Expected: FAIL (missing exports/modules).

- [ ] **Step 4: Extend `adsMode.ts`** (keep `fakeAdsOn` from Task 2)

```ts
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
```

- [ ] **Step 5: Write `adFlow.ts`**

```ts
import type { AdPlacement } from '../economy/ads';
import type { AdGrantReply, AdTicketReply } from '../economy/remote';

export type ShowOutcome = 'rewarded' | 'dismissed' | 'unavailable' | 'failed';
export type AdFlowResult = { ok: true; coins: number; gems: number } | { ok: false; reason: string };

export interface AdFlowDeps {
  request(placement: AdPlacement, ref: string): Promise<AdTicketReply>;
  show(o: { ticketId: string; live: boolean; testDevices: string[] }): Promise<ShowOutcome>;
  grant(placement: AdPlacement, ticketId: string): Promise<AdGrantReply>;
  sleep(ms: number): Promise<void>;
}

/** Waits for AdMob's callback to reach the server: this many checks, this far apart. */
export const POLL = { tries: 10, everyMs: 1000 };

/**
 * One rewarded ad, start to finish: a ticket from the server, the ad, then the server pays once AdMob
 * has confirmed it. Nothing is credited here; the reward is whatever the server answers.
 */
export async function runAdFlow(placement: AdPlacement, ref: string, deps: AdFlowDeps, poll = POLL): Promise<AdFlowResult> {
  const t = await deps.request(placement, ref);
  if (!t.ok) return { ok: false, reason: t.reason };
  // An open ticket from an earlier try: that ad may already be confirmed, so try the payout first.
  if (t.reused) {
    const g = await deps.grant(placement, t.ticketId);
    if (g.ok) return g;
  }
  const out = await deps.show({ ticketId: t.ticketId, live: t.live, testDevices: t.testDevices });
  if (out === 'unavailable' || out === 'failed') return { ok: false, reason: 'No ad available right now' };
  if (out === 'dismissed') return { ok: false, reason: 'Watch the whole ad to get the reward' };
  for (let i = 0; i < poll.tries; i++) {
    const g = await deps.grant(placement, t.ticketId);
    if (g.ok) return g;
    if (!g.pending) return { ok: false, reason: g.reason };
    await deps.sleep(poll.everyMs);
  }
  return { ok: false, reason: "Couldn't confirm the ad, try again" };
}
```

Test note: the "gives up" test passes `{ tries: 3, everyMs: 1 }`; the other tests use the default poll with a no-op `sleep`.

- [ ] **Step 6: Write `ads.ts`** (the only plugin importer; loaded lazily so tests and the web build never need the plugin's native side)

```ts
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
```

Check once on a device (owner step) that `showRewardVideoAd()` resolves after the reward event; if the plugin resolves only on dismissal, the listener flag is set by then, so the logic holds either way.

- [ ] **Step 7: Account wiring.** In `src/account/account.ts`, directly after the `billing.init(u.uid)` line add:

```ts
      void import('../native/ads').then((m) => m.ads.setUser(u.uid)).catch((e) => console.warn('ads init failed', e));
```

and in the `if (!u) {` branch, before `economy.setRemote(null, null);` add:

```ts
      void import('../native/ads').then((m) => m.ads.setUser(null)).catch(() => {});
```

- [ ] **Step 8: Run**

Run: `cd phaser-game && npx vitest run src/native && npm run typecheck`
Expected: pass.

- [ ] **Step 9: Commit**

```bash
git add phaser-game/package.json phaser-game/package-lock.json phaser-game/src/native phaser-game/src/account/account.ts phaser-game/android
git commit -m "Add the AdMob wrapper and the ad flow

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Buttons in the game

**Files:**
- Create: `phaser-game/src/ui/watchAd.ts`
- Modify: `phaser-game/src/ui/chests.ts`, `phaser-game/src/ui/modals.ts`, `phaser-game/src/scenes/ResultScene.ts`, `phaser-game/src/scenes/ShopScene.ts`

**Interfaces:**
- Consumes: Task 5 `runAdFlow`, `ads`; Task 2 facade.
- Produces: `watchAd(scene, placement, ref): Promise<AdFlowResult>`; `adLabel(placement, ref)` for button text.

- [ ] **Step 1: Write `ui/watchAd.ts`**

```ts
import type Phaser from 'phaser';
import type { AdPlacement } from '../economy/ads';
import { economy } from '../economy';
import { ads } from '../native/ads';
import { AdFlowResult, runAdFlow } from '../native/adFlow';
import { Sfx } from '../audio/sfx';
import { CSS } from './theme';
import { toast } from './widgets';

let busy = false;

/** What an ad button says it gives, from the real offer (never a typed-in number). */
export function adReward(placement: AdPlacement, ref: string): string | null {
  const o = economy.adOffer(placement, ref);
  if (!o.ok) return null;
  if (placement === 'skip') return 'OPEN NOW';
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
      toast(scene, placement === 'skip' ? 'Chest ready!' : r.gems ? `+${r.gems} gems` : `+${r.coins} coins`, CSS.gold);
    } else toast(scene, r.reason, CSS.danger);
    return r;
  } finally {
    busy = false;
  }
}
```

Match the project's actual import paths for `Sfx`, `CSS` and `toast` by copying the import lines at the top of `ui/chests.ts` (`Sfx`, `toast`, `CSS` are already used there).

- [ ] **Step 2: Chest popup (`ui/chests.ts`)** — replace the disabled `speed` button (the `// No gem skip` block):

```ts
    // No gem skip (halal rule 2). The one free skip a day comes from a rewarded ad (ECONOMY.md §11.3).
    const offer = state === 'unlocking' ? economy.adOffer('skip', String(i)) : null;
    const speed = makeButton(scene, 0, btnY, 380, 110, offer?.ok || !offer ? 'WATCH AD' : 'NO ADS LEFT', () => {
      void watchAd(scene, 'skip', String(i)).then((r) => {
        if (r.ok) m.close();
      });
    }, { skin: 'primary', size: 34 });
    speed.setEnabled(!!offer?.ok);
    c.add(speed);
```

Add `import { watchAd } from './watchAd';` at the top.

- [ ] **Step 3: "Speed up!" bubble.** Change its signature to `speedUpBubble(scene, y, i, refresh)` and replace its tap handler:

```ts
  b.on('pointerup', (_p: unknown, _x: unknown, _y: unknown, ev: Phaser.Types.Input.EventData) => {
    ev?.stopPropagation();
    void watchAd(scene, 'skip', String(i)).then((r) => {
      if (r.ok) refresh();
    });
  });
```

Update the doc comment (it said ads were not built) and the call site (`if (state === 'unlocking') cont.add(speedUpBubble(...))`) to:

```ts
  // Only while the day's free skip is still available.
  if (state === 'unlocking' && economy.adOffer('skip', String(i)).ok) cont.add(speedUpBubble(scene, -h / 2 - 30, i, refresh));
```

- [ ] **Step 4: FREE COINS modal (`ui/modals.ts`).** In `openDailyRewards`, add the helper above `rows`:

```ts
  const adOf = (k: ChestKind) => (k === 'hourly' ? ('claim2x' as const) : ('bonusgems' as const));
```

In the row builder replace the `btn` creation and its `rows.push` with:

```ts
    let mode: 'collect' | 'ad' = 'collect';
    const btn = makeButton(scene, rw / 2 - 140, 0, 240, 76, 'COLLECT', () => {
      if (mode === 'ad') void watchAd(scene, adOf(k), k).then((r) => r.ok && refresh());
      else if (claim([k])) refresh();
    }, { skin: 'lime', size: 30 });
    row.add(btn);
    c.add(row);
    rows.push(() => {
      const ok = canClaim(k);
      const bonus = !ok ? adReward(adOf(k), k) : null;
      mode = ok || !bonus ? 'collect' : 'ad';
      btn.setEnabled(ok || !!bonus);
      btn.setLabel(ok ? 'COLLECT' : bonus ? `AD ${bonus}` : formatCountdown(chestRemainingMs(k)));
    });
```

Add `import { adReward, watchAd } from './watchAd';`. The ad button replaces the countdown only inside the 10-minute window after a claim, and only while ads are left; the modal's 1-second refresh flips it back.

- [ ] **Step 5: Result screen (`scenes/ResultScene.ts`).** Next to the `side` / `cont` buttons create a hidden ad button mirrored across the screen:

```ts
    // "+N coins" for watching an ad, only after a match that paid coins (ECONOMY.md §11.3).
    const adBtn = makeButton(this, GAME_W - RIGHT_X, REMATCH_Y, 290, 84, 'AD', () => {
      void watchAd(this, 'double', r.matchId).then((res) => {
        if (res.ok) adBtn.setVisible(false);
      });
    }, { skin: 'lime', size: 30 });
    adBtn.setVisible(false).setAlpha(0);
```

(`r.matchId` is the match id from the result; if it is typed optional, use `r.matchId ?? ''` and skip creating the button when empty.) In `showButtons`, after the `finals.forEach(...)` block add:

```ts
      const label = r.matchId ? adReward('double', r.matchId) : null;
      if (label) {
        adBtn.setLabel(`WATCH AD ${label}`);
        adBtn.setVisible(true);
        this.tweens.add({ targets: adBtn, alpha: 1, duration: 260, delay: 240 });
      }
```

Imports: `import { adReward, watchAd } from '../ui/watchAd';`. `showButtons` runs after the report has settled, so `adOffer` reads the state that includes `lastMatch`.

- [ ] **Step 6: Shop (`scenes/ShopScene.ts`).** Delete the disabled ad button and its comment (the `// Rewarded ads don't exist yet` block through `this.put(ad);`). Keep `return by + 70;`.

- [ ] **Step 7: Typecheck and tests**

Run: `cd phaser-game && npm run typecheck && npm test`
Expected: pass.

- [ ] **Step 8: Check in the browser with fake ads.** The local config has no server, so use the DEV fake: start `phaser-game-local` (port 5176, `.claude/launch.json`), open `http://localhost:5176/?profile=ads&fakeads=1`, and:
  - win a bot/online-style paid match (or set state via the `__game` hooks as in memory note `phaser_browser_testing`: the hidden pane has no rAF, pump `__game.loop.step`), check the result screen shows `WATCH AD +35` and tapping it adds the coins once and hides the button;
  - put a chest in a slot and start it; the "Speed up!" bubble shows, tapping it makes the chest ready; the bubble is gone afterwards (cap 1/day); the popup's disabled button reads `NO ADS LEFT`;
  - claim the hourly reward in FREE COINS: the row shows `AD +100`, tapping adds 100 coins; claim the 12-hour one: `AD +2 GEMS` adds 2 gems;
  - without `?fakeads=1` the buttons toast "Rewarded ads are in the Android app".
  - Open the Shop: no Watch-ad button, no layout gap.
  Say plainly in the report that no real ad was shown.

- [ ] **Step 9: Commit**

```bash
git add phaser-game/src/ui phaser-game/src/scenes
git commit -m "Make the rewarded ad buttons live

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Docs, QA, owner steps, final check

**Files:**
- Modify: `phaser-game/docs/ECONOMY.md`, `phaser-game/docs/ONLINE_AND_ACCOUNTS.md`, `Documentation/DECISIONS.md`, `Documentation/PLAY_STORE_RELEASE.md`, `Documentation/QA_TEST_PLAN.md`, `Documentation/PROJECT_DOCUMENTATION.md`, `docs/superpowers/specs/2026-12-07-rewarded-ads-design.md` (status line)

- [ ] **Step 1: ECONOMY.md.**
  - §8 slot-card and popup text: replace the "until rewarded ads exist, tapping it only says…" and "(rewarded ads don't exist yet)" wording with the live behaviour; the "No gem skip" bullet: drop "not built yet".
  - §11.3: add a "Built 2026-12-07" paragraph: the `double` reward is a fixed `35 × tour` coins shown on the button (not a literal doubling), the 10-minute windows for `claim2x` and `bonusgems`, `skip` finishes the unlocking chest, the 6-a-day total binds, ads need an account.
  - §11.7: add "Built: the client defaults to test ads; the answer to `requestAdTicket` carries `live` from `config/ads` (`live`, `testUids`, `testDevices`); debug builds are always test".
  - The shop section (§9.8): remove any mention of the disabled Watch-ad button.

- [ ] **Step 2: ONLINE_AND_ACCOUNTS.md** — new "1.y Rewarded ads" subsection after "Purchases": the ticket flow (`requestAdTicket` → AdMob SSV → `adReward` HTTPS function → `adEarned/{ticketId}` → `grantAdReward`), what `adReward` checks (Google's signature, 15-minute freshness, create-once), `config/ads`, why a reused ticket is returned on retry.

- [ ] **Step 3: DECISIONS.md** — add a record "Rewarded ads: server-side verification with one-time tickets": why SSV (a modified client can't fake an ad), why `adReward` never touches balances, why ads need an account, why the shop Watch-ad button was removed, why `@capacitor-community/admob` is pinned to 8.5.1 (9.x needs Capacitor 9).

- [ ] **Step 4: PLAY_STORE_RELEASE.md** — add a section after §7 in the same style (all not done):
  1. Create the AdMob app and one rewarded ad unit; put the app id in `android/app/src/main/res/values/strings.xml` (`admob_app_id`) and the unit in `phaser-game/.env.production` as `VITE_ADMOB_REWARDED_UNIT`.
  2. Enable server-side verification on the ad unit, URL = the deployed `adReward` function's URL.
  3. Block the sensitive categories (gambling and betting, alcohol, dating, sexual or suggestive, interest-based lending, crypto and trading) in AdMob's Blocking controls.
  4. Register every tester phone as an AdMob test device; create `config/ads` = `{ live: false, testUids: [], testDevices: [<ids>] }`.
  5. Deploy `eco` and `adReward` (`firebase deploy --only functions:eco,functions:adReward`); optionally add a Firestore TTL policy on `adEarned.expireAt`.
  6. On a tester phone check the "Test Ad" label and that the reward arrives; check the AdMob dashboard shows no live impressions.
  7. Switch `live` on only at the production rollout; update the Data safety form and the privacy policy if AdMob changes what is declared.

- [ ] **Step 5: QA_TEST_PLAN.md** — add cases after S-19 (continue the numbering): each placement pays once and shows its amount (S-20 double, S-21 skip, S-22 claim2x, S-23 bonusgems); the 6-a-day total and per-placement caps (S-24); closing the ad early pays nothing (S-25, device only); signed out or offline says so (S-26); no live impressions on a tester phone (S-27, device only). Log the browser run and its limits in §18 (Run 11): fake ads only, no real ad, no emulator-in-browser run.

- [ ] **Step 6: PROJECT_DOCUMENTATION.md §3** — rewarded ads row: 🟡 "code built; no real ad shown or SSV callback received". Update the spec status line to "implemented in code 2026-12-07; real ad not verified".

- [ ] **Step 7: Final verification**

Run: `cd phaser-game && npm run typecheck && npm test` then `cd ../functions && npm run typecheck && npx vitest run test/ads.test.ts test/billing.test.ts && JAVA_HOME=$(/usr/libexec/java_home -v 21) npm run test:emulator`
Expected: everything passes. Re-run the QA Smoke set from `QA_TEST_PLAN.md` in the browser (local config) and say what was and was not checked.

- [ ] **Step 8: Commit**

```bash
git add phaser-game/docs Documentation docs
git commit -m "Document the rewarded ads, owner steps and QA cases

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

## Self-review

**Spec coverage:** placements and caps (Task 1), SSV ticket flow (Tasks 2–3), test/live switch and tester allow-list (Tasks 3, 5), wrapper (Task 5), UI incl. shop button removal (Task 6), tests (Tasks 1–5), owner steps and docs (Task 7). Spec §6 failure states ("Checking…", "No ad available now") are covered by `watchAd`'s "Loading the ad…" toast and the `runAdFlow` reasons; the spec's "Checking…" button label is a toast here instead, because the buttons are one-shot and the busy guard blocks double taps.

**Deviations from the spec (flagged):** `double` is labelled with its fixed amount rather than "Double your coins" (the ECONOMY.md reward is `35 × tour`, not the match payout, so the old name would be false); the ticket needs no Firestore doc at request time (the open ticket lives in the economy snapshot and `adEarned/{id}` is written only by the callback); a repeat request returns the open ticket so an ad already watched is never lost to a slow callback.

**Placeholder scan:** the only deliberately unspecified bits are exact import paths for `Sfx`/`CSS`/`toast` (copy from `ui/chests.ts`) and the emulator test's admin-write helper (copy the pattern already in `eco.emulator.test.ts`); both are named with where to look.

**Type consistency:** `AdPlacement`, `adOffer/adRequest/adGrant`, `AdTicketReply`/`AdGrantReply`, `ctx.ad`, `adEarnedConsumed`, `runAdFlow`/`AdFlowDeps`, `chooseAd`, `fakeAdsOn` are used with the same names and shapes across Tasks 1–6.
