import Phaser from 'phaser';
import { GAME_W } from '../config';
import { Sfx } from '../audio/sfx';
import { economy } from '../economy';
import { ARCHER_IDS, ARCHERS, ArcherId, ARROW_IDS, ARROWS, BOW_IDS, BOWS, DEALS, RARITY_STYLE, WILD_RARITIES, WildRarity } from '../economy/data';
import { formatNumber, nowMs, profile } from '../state/save';
import { buildShell, NAV_H, untilUtcMidnight } from '../ui/shell';
import { pinToEdge, screenEdges } from '../ui/view';
import { makeScrollList, ScrollList } from '../ui/scrollList';
import { addPanel } from '../ui/paint';
import { bodyText, CSS, gameLabel, INSET, RARITY_FRAME } from '../ui/theme';
import { gearArt, gearDef, gearEffects, gearFrame, GearItem } from '../ui/gear';
import { storeTile } from '../ui/storeTile';
import { archerAvatar, makeButton, makeModal, queueToast, toast } from '../ui/widgets';
import { billing } from '../native/billing';
import { bonusPercent, GEM_PACKS, ProductId, STARTER } from '../economy/purchases';

const LIST_X = 60;
const LIST_W = GAME_W - 120;
/** Column centres for rows of 4 and of 3 tiles. */
const X4 = [GAME_W / 2 - 660, GAME_W / 2 - 220, GAME_W / 2 + 220, GAME_W / 2 + 660];
const X3 = [GAME_W / 2 - 520, GAME_W / 2, GAME_W / 2 + 520];
const ANDROID_ONLY = 'Purchases are available in the Android app';

/**
 * SHOP: one scrolling storefront (docs/superpowers/specs/2026-12-07-shop-storefront-design.md).
 * Every tile states what it gives; nothing here sells a chest or a random reward (ECONOMY.md §11.6).
 */
export class ShopScene extends Phaser.Scene {
  private list!: ScrollList;

  constructor() {
    super('Shop');
  }

  create(data?: { scroll?: number }) {
    economy.ensureDaily();
    buildShell(this, 'Shop');
    // Header-row title: moves up with the header on screens narrower than 16:9.
    pinToEdge(this, 'top', this.add.text(GAME_W / 2, 92, 'SHOP', gameLabel(80, CSS.goldTitle)).setOrigin(0.5));
    const top = 170;
    this.list = makeScrollList(this, LIST_X, top, LIST_W, screenEdges(this).bottom - NAV_H - 20 - top);
    // The store answers after the scene opens (prices, a purchase finishing): redraw, keeping the scroll.
    const offChange = billing.onChange(() => this.scene.restart({ scroll: this.list.offset() }));
    // queueToast, not toast: the scene restarts right after, and the queued toast shows on the new one.
    const offResult = billing.onResult((r) => queueToast(this, r.ok ? 'Purchase complete' : r.reason ?? 'Purchase failed', r.ok ? CSS.gold : CSS.danger));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      offChange();
      offResult();
    });
    let y = top + 50;
    y = this.featured(y);
    y = this.dailyDeals(y);
    y = this.wildCards(y);
    y = this.gear(y);
    y = this.gems(y);
    y = this.coins(y);
    this.list.setContentHeight(y - top + 20);
    this.list.scrollTo(data?.scroll ?? 0);
  }

  // ── helpers ───────────────────────────────────────────────────────────
  private put<T extends Phaser.GameObjects.GameObject>(o: T): T {
    this.list.content.add(o);
    return o;
  }

  /** A section header band; returns the y to start the section's tiles at. */
  private band(y: number, label: string, timer = false): number {
    this.put(addPanel(this, GAME_W / 2, y, LIST_W, 64, INSET));
    this.put(this.add.text(LIST_X + 40, y, label, gameLabel(30, CSS.white)).setOrigin(0, 0.5));
    if (timer) {
      // Real timer: deals reset at 00:00 UTC.
      const t = this.put(this.add.text(LIST_X + LIST_W - 40, y, '', bodyText(22, CSS.secondary, 800)).setOrigin(1, 0.5));
      const tick = () => t.setText(`New deals in ${untilUtcMidnight()}`);
      tick();
      this.time.addEvent({ delay: 30_000, loop: true, callback: tick });
    }
    return y + 40;
  }

  /** Restart the scene (so every balance and SOLD mark redraws), keeping the scroll position. */
  private after(text: string) {
    queueToast(this, text, CSS.gold);
    this.scene.restart({ scroll: this.list.offset() });
  }

  private buy(fn: () => { ok: boolean; reason?: string }, text: string) {
    return () => {
      const r = fn();
      if (!r.ok) return toast(this, r.reason ?? 'Not possible', CSS.danger);
      Sfx.coins();
      this.after(text);
    };
  }

  // ── 1. Featured: the one-time Starter Bundle, only while its 72 hours are open ──
  private featured(y: number): number {
    const offer = economy.starterOffer();
    if (!offer.open) return y;
    y = this.band(y, 'FEATURED');
    const cy = y + 190;
    const price = billing.price(STARTER.id);
    const hours = Math.max(0, Math.floor((offer.endsAt! - nowMs()) / 3_600_000));
    this.put(storeTile(this, GAME_W / 2, cy, 640, 340, {
      title: 'STARTER BUNDLE',
      contents: `${STARTER.gems} gems · ${formatNumber(STARTER.coins)} coins · ${STARTER.cards} cards for a Rare archer`,
      art: (c) => {
        c.add(this.add.image(0, -5, 'gem').fitSize(90));
        c.add(this.add.text(0, 52, `Ends in ${hours}h`, bodyText(22, CSS.secondary, 800)).setOrigin(0.5));
      },
      price: price?.text ?? '—',
      onBuy: () => this.pickStarterArcher(),
    }));
    return cy + 190;
  }

  /** Starter Bundle: choose the Rare archer who gets the 50 cards, then pay. */
  private pickStarterArcher() {
    if (!billing.available()) return toast(this, ANDROID_ONLY, CSS.danger);
    const ids = ARCHER_IDS.filter((id) => ARCHERS[id].rarity === 'rare');
    const m = makeModal(this, 1500, 560, 'WHO GETS THE 50 CARDS?');
    const rs = RARITY_STYLE.rare;
    ids.forEach((id, i) => {
      const x = (i - (ids.length - 1) / 2) * 400;
      m.content.add(this.add.circle(x, -60, 70, rs.color));
      m.content.add(archerAvatar(this, x, -60, id, 120));
      m.content.add(this.add.text(x, 40, `${ARCHERS[id].name}  +${STARTER.cards}`, gameLabel(28, rs.css)).setOrigin(0.5));
      m.content.add(makeButton(this, x, 120, 260, 76, 'CHOOSE', () => {
        m.close();
        this.buyProduct(STARTER.id, id);
      }, { skin: 'lime', size: 28 }));
    });
  }

  /** Starts a Google Play purchase, or says why it can't. */
  private buyProduct(id: ProductId, archerId?: ArcherId) {
    if (!billing.available()) return toast(this, ANDROID_ONLY, CSS.danger);
    if (billing.pending()) return;
    void billing.buy(id, archerId);
  }

  // ── 2. Daily deals (existing four slots; ECONOMY.md §9.2) ──
  private dailyDeals(y: number): number {
    y = this.band(y, 'DAILY DEALS', true);
    const cy = y + 250;
    const sold = profile.eco.deals.sold;
    const W = 420;
    const H = 500;

    this.put(storeTile(this, X4[0], cy, W, H, {
      title: 'COIN BUNDLE',
      contents: `${formatNumber(DEALS.coinBundle.coins)} coins`,
      art: (c) => c.add(this.add.image(0, 10, 'coin').fitSize(180)),
      price: `${DEALS.coinBundle.gems}`,
      priceIcon: 'gem',
      onBuy: this.buy(() => economy.buyCoinBundle(), 'Purchased!'),
      sold: sold[0],
    }));

    this.put(storeTile(this, X4[1], cy, W, H, {
      title: 'CARDS — YOU CHOOSE',
      contents: 'Cards for any archer',
      art: (c) => {
        c.add(this.add.image(0, -10, 'star').fitSize(150));
        c.add(this.add.text(0, 100, 'Common 20 · Rare 6 · Epic 3 · Legendary 1', bodyText(18, CSS.white, 800)).setOrigin(0.5));
      },
      price: 'CHOOSE',
      priceIcon: 'star',
      onBuy: () => this.pickArcher(),
      sold: sold[1],
    }));

    const g = economy.gemDeal();
    const rs = RARITY_STYLE[ARCHERS[g.id].rarity];
    this.put(storeTile(this, X4[2], cy, W, H, {
      title: `${rs.label} CARDS`,
      titleTag: RARITY_FRAME[ARCHERS[g.id].rarity],
      contents: `+${g.cards} ${ARCHERS[g.id].name} cards`,
      art: (c) => {
        c.add(this.add.circle(0, 20, 96, rs.color));
        c.add(archerAvatar(this, 0, 20, g.id, 170));
      },
      price: `${g.gems}`,
      priceIcon: 'gem',
      onBuy: this.buy(() => economy.buyGemCards(), 'Purchased!'),
      sold: sold[2],
    }));

    const gd = economy.gearDeal();
    const item: GearItem = gd.kind === 'bow' ? { kind: 'bow', id: gd.id } : { kind: 'arrow', id: gd.id };
    const gdef = gearDef(item);
    this.put(storeTile(this, X4[3], cy, W, H, {
      title: gd.kind === 'bow' ? 'BOW PACK' : 'ARROW PACK',
      titleTag: gearFrame(gdef.rarity),
      contents: `${gdef.name.replace(/ (BOW|ARROW)$/, '')} x${gd.uses}`,
      art: (c) => {
        c.add(gearArt(this, item, 0, 10, 180));
        c.add(this.add.text(0, 120, gearEffects(item).map((e) => `${e.label.toLowerCase()} ${e.value}`).join('  ·  '), bodyText(18, CSS.white, 800)).setOrigin(0.5));
      },
      price: formatNumber(gd.coins),
      priceIcon: 'coin',
      onBuy: this.buy(() => economy.buyGearDeal(), 'Purchased!'),
      sold: sold[3],
    }));

    const by = cy + H / 2 + 60;
    const refresh = makeButton(this, GAME_W / 2 - 230, by, 400, 76, `REFRESH  ${DEALS.refreshGems}`, () => {
      const r = economy.refreshDeals();
      if (!r.ok) return toast(this, r.reason, CSS.danger);
      Sfx.click();
      this.after('Deals refreshed');
    }, { skin: 'primary', size: 28, icon: 'gem' });
    refresh.setEnabled(profile.eco.deals.refreshes < 1);
    this.put(refresh);
    // Rewarded ads don't exist yet (piece #3); the slot is reserved so the layout doesn't move later.
    const ad = makeButton(this, GAME_W / 2 + 230, by, 400, 76, 'WATCH AD · SOON', () => toast(this, 'Rewarded ads are coming soon'), { skin: 'primary', size: 28 });
    ad.setEnabled(false);
    this.put(ad);
    return by + 70;
  }

  // ── 3. Wild cards: pick the archer yourself (ECONOMY.md §9.8) ──
  private wildCards(y: number): number {
    y = this.band(y, 'WILD CARDS · YOU PICK THE ARCHER');
    const cy = y + 190;
    WILD_RARITIES.forEach((rarity, i) => {
      const { cards, gems } = DEALS.wildCards[rarity];
      const rs = RARITY_STYLE[rarity];
      this.put(storeTile(this, X3[i], cy, 480, 340, {
        title: `${rs.label} WILD CARD`,
        titleTag: RARITY_FRAME[rarity],
        contents: `+${cards} cards for any ${rarity} archer`,
        art: (c) => c.add(this.add.image(0, 20, 'star').fitSize(130)),
        price: `${gems}`,
        priceIcon: 'gem',
        onBuy: () => this.pickWildArcher(rarity),
        sold: profile.eco.deals.wild[i],
      }));
    });
    return cy + 190;
  }

  // ── 4. Gear: fixed packs of a chosen bow or arrow, coins only ──
  private gear(y: number): number {
    y = this.band(y, 'GEAR');
    const items: GearItem[] = [
      ...BOW_IDS.filter((id) => BOWS[id].rarity !== 'starter').map((id) => ({ kind: 'bow', id }) as GearItem),
      ...ARROW_IDS.filter((id) => ARROWS[id].rarity !== 'starter').map((id) => ({ kind: 'arrow', id }) as GearItem),
    ];
    const H = 420;
    items.forEach((item, i) => {
      const def = gearDef(item);
      const [uses, coins] = DEALS.gear[def.rarity as keyof typeof DEALS.gear];
      const cy = y + 215 + Math.floor(i / 4) * (H + 30);
      this.put(storeTile(this, X4[i % 4], cy, 420, H, {
        title: item.kind === 'bow' ? 'BOW PACK' : 'ARROW PACK',
        titleTag: gearFrame(def.rarity),
        contents: `${def.name.replace(/ (BOW|ARROW)$/, '')} x${uses}`,
        art: (c) => {
          c.add(gearArt(this, item, 0, 20, 150));
          c.add(this.add.text(0, 100, gearEffects(item).map((e) => `${e.label.toLowerCase()} ${e.value}`).join('  ·  '), bodyText(18, CSS.white, 800)).setOrigin(0.5));
        },
        price: formatNumber(coins),
        priceIcon: 'coin',
        onBuy: this.buy(() => economy.buyGearPack(item.kind, item.id), `+${uses} ${def.name}`),
      }));
    });
    return y + Math.ceil(items.length / 4) * (H + 30) + 20;
  }

  // ── 5. Gems: real purchases through Google Play (prices are the store's own) ──
  private gems(y: number): number {
    y = this.band(y, 'GEMS');
    const base = billing.price(GEM_PACKS[0].id);
    GEM_PACKS.forEach(({ id, gems }, i) => {
      const cy = y + 170 + Math.floor(i / 3) * 330;
      const price = billing.price(id);
      const pct = price && base ? bonusPercent(gems, price.micros, GEM_PACKS[0].gems, base.micros) : null;
      this.put(storeTile(this, X3[i % 3], cy, 480, 300, {
        title: ['HANDFUL', 'POUCH', 'BAG', 'CHEST', 'CRATE', 'VAULT'][i],
        contents: `${formatNumber(gems)} gems`,
        art: (c) => c.add(this.add.image(0, 10, 'gem').fitSize(70 + i * 10)),
        price: price?.text ?? '—',
        onBuy: () => this.buyProduct(id),
        bonus: pct ? `+${pct}%` : undefined,
      }));
    });
    this.put(makeButton(this, GAME_W / 2, y + 2 * 330 + 80, 460, 76, 'RESTORE PURCHASES', () => {
      if (!billing.available()) return toast(this, ANDROID_ONLY, CSS.danger);
      void billing.restore().then(() => toast(this, 'Checked your purchases'));
    }, { skin: 'primary', size: 28 }));
    return y + 2 * 330 + 140;
  }

  // ── 6. Coins, priced in gems (real money buys gems only) ──
  private coins(y: number): number {
    y = this.band(y, 'COINS');
    DEALS.coinPacks.forEach((p, i) => {
      this.put(storeTile(this, X3[i], y + 170, 480, 300, {
        title: ['BAG OF COINS', 'VAULT OF COINS', 'TON OF COINS'][i],
        contents: `${formatNumber(p.coins)} coins`,
        art: (c) => c.add(this.add.image(0, 10, 'coin').fitSize(90 + i * 25)),
        price: formatNumber(p.gems),
        priceIcon: 'gem',
        onBuy: this.buy(() => economy.buyCoinPack(i), `+${formatNumber(p.coins)} coins`),
      }));
    });
    return y + 340;
  }

  /** Daily slot 2: pick the archer to get cards for (coins). */
  private pickArcher() {
    const m = makeModal(this, 1500, 760, 'CHOOSE AN ARCHER');
    const c = m.content;
    ARCHER_IDS.forEach((id, i) => {
      const def = ARCHERS[id];
      const rs = RARITY_STYLE[def.rarity];
      const [n, price] = DEALS.pickCards[def.rarity];
      const x = -540 + (i % 4) * 360;
      const y = -150 + Math.floor(i / 4) * 290;
      c.add(this.add.circle(x, y - 40, 58, rs.color));
      c.add(archerAvatar(this, x, y - 40, id, 100));
      c.add(this.add.text(x, y + 34, `${def.name}  +${n}`, gameLabel(26, rs.css)).setOrigin(0.5));
      c.add(
        makeButton(this, x, y + 96, 240, 72, formatNumber(price), () => {
          const r = economy.buyPickCards(id);
          if (!r.ok) return toast(this, r.reason, CSS.danger);
          Sfx.coins();
          m.close();
          this.after(`+${r.cards} ${def.name} card${r.cards === 1 ? '' : 's'}`);
        }, { skin: 'lime', size: 26, icon: 'coin' }),
      );
    });
  }

  /** Wild card: pick which archer of that rarity gets the cards, then it is paid for. */
  private pickWildArcher(rarity: WildRarity) {
    const { cards, gems } = DEALS.wildCards[rarity];
    const ids = ARCHER_IDS.filter((id) => ARCHERS[id].rarity === rarity);
    const m = makeModal(this, 1500, 560, `CHOOSE A ${RARITY_STYLE[rarity].label} ARCHER`);
    const c = m.content;
    ids.forEach((id, i) => {
      const def = ARCHERS[id];
      const rs = RARITY_STYLE[rarity];
      const x = (i - (ids.length - 1) / 2) * 400;
      c.add(this.add.circle(x, -60, 70, rs.color));
      c.add(archerAvatar(this, x, -60, id, 120));
      c.add(this.add.text(x, 40, `${def.name}  +${cards}`, gameLabel(28, rs.css)).setOrigin(0.5));
      c.add(
        makeButton(this, x, 120, 260, 76, `${gems}`, () => {
          const r = economy.buyWildCard(rarity, id);
          if (!r.ok) return toast(this, r.reason, CSS.danger);
          Sfx.coins();
          m.close();
          this.after(`+${r.cards} ${def.name} cards`);
        }, { skin: 'lime', size: 28, icon: 'gem' }),
      );
    });
  }
}
