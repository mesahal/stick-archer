import Phaser from 'phaser';
import { GAME_W } from '../config';
import { Sfx } from '../audio/sfx';
import { economy } from '../economy';
import { ARCHER_IDS, ARCHERS, ArcherId, ARROW_IDS, ARROWS, BOW_IDS, BOWS, RARITY_STYLE, Rarity, WILD_RARITIES, WildRarity } from '../economy/data';
import { liveShop } from '../economy/tunables';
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
    const top = 156;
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
    this.list.setContentHeight(y - top + 30);
    this.list.scrollTo(data?.scroll ?? 0);
    this.edgeFades(top, screenEdges(this).bottom - NAV_H - 20);
  }

  // ── helpers ───────────────────────────────────────────────────────────
  private put<T extends Phaser.GameObjects.GameObject>(o: T): T {
    this.list.content.add(o);
    return o;
  }

  /** A section header band; returns the y to start the section's tiles at. */
  private band(y: number, label: string, timer = false, action?: { label: string; onTap: () => void }): number {
    this.put(addPanel(this, GAME_W / 2, y, LIST_W, 64, INSET));
    this.put(this.add.text(LIST_X + 40, y, label, gameLabel(30, CSS.white)).setOrigin(0, 0.5));
    if (timer) {
      // Real timer: deals reset at 00:00 UTC.
      const t = this.put(this.add.text(LIST_X + LIST_W - 40, y, '', bodyText(22, CSS.secondary, 800)).setOrigin(1, 0.5));
      const tick = () => t.setText(`New deals in ${untilUtcMidnight()}`);
      tick();
      this.time.addEvent({ delay: 30_000, loop: true, callback: tick });
    }
    if (action) this.put(makeButton(this, LIST_X + LIST_W - 40 - 190, y, 380, 50, action.label, action.onTap, { skin: 'primary', size: 22 }));
    return y + 40;
  }

  /** Soft fades where the list scrolls under the header and above the nav bar. */
  private edgeFades(topY: number, bottomY: number) {
    const h = 34;
    const g = this.add.graphics().setDepth(5);
    const c = 0x0b1a3d;
    g.fillGradientStyle(c, c, c, c, 0.85, 0.85, 0, 0).fillRect(LIST_X, topY, LIST_W, h);
    g.fillGradientStyle(c, c, c, c, 0, 0, 0.85, 0.85).fillRect(LIST_X, bottomY - h, LIST_W, h);
  }

  /** Two-line effect captions under a gear picture (legible at phone size). */
  private gearCaption(c: Phaser.GameObjects.Container, item: GearItem, y: number) {
    gearEffects(item).forEach((e, k) => c.add(this.add.text(0, y + k * 27, `${e.label.toLowerCase()} ${e.value}`, bodyText(22, CSS.white, 800)).setOrigin(0.5)));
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
    const H = 430;
    const cy = y + 20 + H / 2;
    const price = billing.price(STARTER.id);
    const hours = Math.max(0, Math.floor((offer.endsAt! - nowMs()) / 3_600_000));
    this.put(storeTile(this, GAME_W / 2, cy, 640, H, {
      title: 'STARTER BUNDLE',
      contents: `${STARTER.gems} gems · ${formatNumber(STARTER.coins)} coins · ${STARTER.cards} cards`,
      art: (c) => {
        c.add(this.add.image(0, -30, 'gem').fitSize(110));
        c.add(this.add.text(0, 50, 'cards for a Rare archer you pick', bodyText(24, CSS.white, 800)).setOrigin(0.5));
        c.add(this.add.text(0, 86, `Ends in ${hours}h`, bodyText(22, CSS.secondary, 800)).setOrigin(0.5));
      },
      price: price?.text ?? '—',
      onBuy: () => this.pickStarterArcher(),
    }));
    return cy + H / 2 + 72;
  }

  /**
   * A modal of archers to choose from, each with a round portrait, a caption and a button. Up to four sit in one row; more wrap
   * into two rows (Rare has six archers since phase A), and the modal grows to fit.
   */
  private archerChoice(title: string, ids: ArcherId[], caption: (id: ArcherId) => string, button: { label: (id: ArcherId) => string; icon?: string; size: number }, onPick: (id: ArcherId, close: () => void) => void) {
    const two = ids.length > 4;
    const perRow = two ? Math.ceil(ids.length / 2) : ids.length;
    const m = makeModal(this, 1500, two ? 780 : 560, title);
    ids.forEach((id, i) => {
      const def = ARCHERS[id];
      const rs = RARITY_STYLE[def.rarity];
      const row = Math.floor(i / perRow);
      const inRow = Math.min(perRow, ids.length - row * perRow);
      const x = ((i % perRow) - (inRow - 1) / 2) * 400;
      const y = two ? -110 + row * 270 : 0; // single row keeps its original layout: portrait -60, caption 40, button 120
      m.content.add(this.add.circle(x, y - 60, two ? 56 : 70, rs.color));
      m.content.add(archerAvatar(this, x, y - 60, id, two ? 96 : 120));
      m.content.add(this.add.text(x, y + (two ? 22 : 40), caption(id), gameLabel(two ? 26 : 28, rs.css)).setOrigin(0.5));
      m.content.add(makeButton(this, x, y + (two ? 90 : 120), 260, two ? 68 : 76, button.label(id), () => onPick(id, m.close), { skin: 'lime', size: button.size, icon: button.icon }));
    });
  }

  /** Starter Bundle: choose the Rare archer who gets the 50 cards, then pay. */
  private pickStarterArcher() {
    if (!billing.available()) return toast(this, ANDROID_ONLY, CSS.danger);
    const ids = ARCHER_IDS.filter((id) => ARCHERS[id].rarity === 'rare');
    this.archerChoice('WHO GETS THE 50 CARDS?', ids, (id) => `${ARCHERS[id].name}  +${STARTER.cards}`, { label: () => 'CHOOSE', size: 28 }, (id, close) => {
      close();
      this.buyProduct(STARTER.id, id);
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
    const W = 420;
    const H = 570;
    const cy = y + 20 + H / 2;
    const sold = profile.eco.deals.sold;

    this.put(storeTile(this, X4[0], cy, W, H, {
      title: 'COIN BUNDLE',
      contents: `${formatNumber(liveShop().coinBundle.coins)} coins`,
      art: (c) => c.add(this.add.image(0, -20, 'coin').fitSize(230)),
      price: `${liveShop().coinBundle.gems}`,
      priceIcon: 'gem',
      onBuy: this.buy(() => economy.buyCoinBundle(), 'Purchased!'),
      sold: sold[0],
    }));

    this.put(storeTile(this, X4[1], cy, W, H, {
      title: 'CARDS — YOU CHOOSE',
      contents: 'Cards for any archer',
      art: (c) => {
        c.add(this.add.image(0, -40, 'star').fitSize(200));
        ['Common 20 · Rare 6', 'Epic 3 · Legendary 1'].forEach((t, k) => c.add(this.add.text(0, 146 + k * 27, t, bodyText(22, CSS.white, 800)).setOrigin(0.5)));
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
        c.add(this.add.circle(0, -10, 120, rs.color));
        c.add(archerAvatar(this, 0, -10, g.id, 215));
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
        c.add(gearArt(this, item, 0, -35, 190));
        this.gearCaption(c, item, 146);
      },
      price: formatNumber(gd.coins),
      priceIcon: 'coin',
      onBuy: this.buy(() => economy.buyGearDeal(), 'Purchased!'),
      sold: sold[3],
    }));

    const by = cy + H / 2 + 56;
    const refresh = makeButton(this, GAME_W / 2 - 230, by, 400, 76, `REFRESH  ${liveShop().refreshGems}`, () => {
      const r = economy.refreshDeals();
      if (!r.ok) return toast(this, r.reason, CSS.danger);
      Sfx.click();
      this.after('Deals refreshed');
    }, { skin: 'primary', size: 28, icon: 'gem' });
    refresh.setEnabled(profile.eco.deals.refreshes < 1);
    this.put(refresh);
    return by + 38 + 72;
  }

  // ── 3. Wild cards: pick the archer yourself (ECONOMY.md §9.8) ──
  private wildCards(y: number): number {
    y = this.band(y, 'WILD CARDS · YOU PICK THE ARCHER');
    const H = 440;
    const cy = y + 20 + H / 2;
    WILD_RARITIES.forEach((rarity, i) => {
      const { cards, gems } = liveShop().wildCards[rarity];
      const rs = RARITY_STYLE[rarity];
      this.put(storeTile(this, X3[i], cy, 480, H, {
        title: `${rs.label} WILD CARD`,
        titleTag: RARITY_FRAME[rarity],
        contents: `+${cards} cards`,
        art: (c) => {
          c.add(this.add.image(0, -25, 'star').fitSize(170));
          c.add(this.add.text(0, 108, `any ${rarity} archer · you pick`, bodyText(24, CSS.white, 800)).setOrigin(0.5));
        },
        price: `${gems}`,
        priceIcon: 'gem',
        onBuy: () => this.pickWildArcher(rarity),
        sold: profile.eco.deals.wild[i],
      }));
    });
    return cy + H / 2 + 72;
  }

  // ── 4. Gear: fixed packs of a chosen bow or arrow, coins only ──
  private gear(y: number): number {
    y = this.band(y, 'GEAR');
    const items: GearItem[] = [
      ...BOW_IDS.filter((id) => BOWS[id].rarity !== 'starter').map((id) => ({ kind: 'bow', id }) as GearItem),
      ...ARROW_IDS.filter((id) => ARROWS[id].rarity !== 'starter').map((id) => ({ kind: 'arrow', id }) as GearItem),
    ];
    const H = 540;
    items.forEach((item, i) => {
      const def = gearDef(item);
      const stacks = liveShop().gearPacks[item.kind][def.rarity as Rarity];
      const [uses, gems] = stacks[0];
      const cy = y + 20 + H / 2 + Math.floor(i / 4) * (H + 30);
      this.put(storeTile(this, X4[i % 4], cy, 420, H, {
        title: item.kind === 'bow' ? 'BOW PACK' : 'ARROW PACK',
        titleTag: gearFrame(def.rarity),
        contents: `${def.name.replace(/ (BOW|ARROW)$/, '')} x${uses}+`,
        art: (c) => {
          c.add(gearArt(this, item, 0, -30, 190));
          this.gearCaption(c, item, 124);
        },
        price: formatNumber(gems),
        priceIcon: 'gem',
        onBuy: () => this.pickGearStack(item),
      }));
    });
    return y + 20 + Math.ceil(items.length / 4) * (H + 30) - 30 + 72;
  }

  // ── 5. Gems: real purchases through Google Play (prices are the store's own) ──
  private gems(y: number): number {
    const H = 410;
    y = this.band(y, 'GEMS', false, {
      label: 'RESTORE PURCHASES',
      onTap: () => {
        if (!billing.available()) return toast(this, ANDROID_ONLY, CSS.danger);
        void billing.restore().then(() => toast(this, 'Checked your purchases'));
      },
    });
    const base = billing.price(GEM_PACKS[0].id);
    GEM_PACKS.forEach(({ id, gems }, i) => {
      const cy = y + 20 + H / 2 + Math.floor(i / 3) * (H + 30);
      const price = billing.price(id);
      const pct = price && base ? bonusPercent(gems, price.micros, GEM_PACKS[0].gems, base.micros) : null;
      this.put(storeTile(this, X3[i % 3], cy, 480, H, {
        title: ['HANDFUL', 'POUCH', 'BAG', 'CHEST', 'CRATE', 'VAULT'][i],
        contents: `${formatNumber(gems)} gems`,
        art: (c) => this.pile(c, 'gem', i + 1, 100, 64),
        price: price?.text ?? '—',
        onBuy: () => this.buyProduct(id),
        bonus: pct ? `+${pct}%` : undefined,
      }));
    });
    return y + 20 + 2 * (H + 30) - 30 + 72;
  }

  // ── 6. Coins, priced in gems (real money buys gems only) ──
  private coins(y: number): number {
    const H = 410;
    y = this.band(y, 'COINS');
    liveShop().coinPacks.forEach((p, i) => {
      this.put(storeTile(this, X3[i], y + 20 + H / 2, 480, H, {
        title: ['BAG OF COINS', 'VAULT OF COINS', 'TON OF COINS'][i],
        contents: `${formatNumber(p.coins)} coins`,
        art: (c) => this.pile(c, 'coin', [1, 3, 5][i], 120, 80),
        price: formatNumber(p.gems),
        priceIcon: 'gem',
        onBuy: this.buy(() => economy.buyCoinPack(i), `+${formatNumber(p.coins)} coins`),
      }));
    });
    return y + 20 + H + 20;
  }

  /** `n` overlapping copies of an icon in a row: a bigger pack shows a bigger pile. */
  private pile(c: Phaser.GameObjects.Container, icon: string, n: number, size: number, step: number) {
    for (let k = 0; k < n; k++) c.add(this.add.image((k - (n - 1) / 2) * step, 12, icon).fitSize(size));
  }

  /** Daily slot 2: pick the archer to get cards for (coins). 20 archers scroll inside the modal. */
  private pickArcher() {
    // The shop page is a scroll list too and sees the same drags, so its place is kept and put back when this closes.
    const shopAt = this.list.offset();
    const m = makeModal(this, 1500, 760, 'CHOOSE AN ARCHER', () => {
      list.root.destroy();
      if (this.list.content.scene) this.list.scrollTo(shopAt); // not after the shop restarted itself
    });
    // The list lives in world coordinates (the modal is centred at 960, 540), above the modal's own layer.
    const top = 275;
    const list = makeScrollList(this, 240, top, 1440, 615);
    list.root.setDepth(101);
    ARCHER_IDS.forEach((id, i) => {
      const def = ARCHERS[id];
      const rs = RARITY_STYLE[def.rarity];
      const [n, price] = liveShop().pickCards[def.rarity];
      const x = 960 - 540 + (i % 4) * 360;
      const y = 390 + Math.floor(i / 4) * 290;
      const c = list.content;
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
    list.setContentHeight(390 + Math.floor((ARCHER_IDS.length - 1) / 4) * 290 + 96 + 50 - top);
  }

  /** Gear: pick one of the three stacks, then it is paid for in gems. */
  private pickGearStack(item: GearItem) {
    const def = gearDef(item);
    const stacks = liveShop().gearPacks[item.kind][def.rarity as Rarity];
    const m = makeModal(this, 1300, 520, def.name);
    stacks.forEach(([uses, gems], i) => {
      const x = (i - 1) * 400;
      m.content.add(this.add.text(x, -40, `x${uses}`, gameLabel(56, CSS.white)).setOrigin(0.5));
      m.content.add(
        makeButton(this, x, 80, 280, 80, `${gems}`, () => {
          const r = economy.buyGearPack(item.kind, item.id, i);
          if (!r.ok) return toast(this, r.reason, CSS.danger);
          Sfx.coins();
          m.close();
          this.after(`+${r.uses} ${def.name}`);
        }, { skin: 'lime', size: 30, icon: 'gem' }),
      );
    });
  }

  /** Wild card: pick which archer of that rarity gets the cards, then it is paid for. */
  private pickWildArcher(rarity: WildRarity) {
    const { cards, gems } = liveShop().wildCards[rarity];
    const ids = ARCHER_IDS.filter((id) => ARCHERS[id].rarity === rarity);
    this.archerChoice(`CHOOSE A ${RARITY_STYLE[rarity].label} ARCHER`, ids, (id) => `${ARCHERS[id].name}  +${cards}`, { label: () => `${gems}`, icon: 'gem', size: 28 }, (id, close) => {
      const r = economy.buyWildCard(rarity, id);
      if (!r.ok) return toast(this, r.reason, CSS.danger);
      Sfx.coins();
      close();
      this.after(`+${r.cards} ${ARCHERS[id].name} cards`);
    });
  }
}
