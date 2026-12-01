import Phaser from 'phaser';
import { GAME_W } from '../config';
import { Sfx } from '../audio/sfx';
import { economy } from '../economy';
import { ARCHER_IDS, ARCHERS, DEALS, RARITY_STYLE } from '../economy/data';
import { formatNumber, profile } from '../state/save';
import { buildShell, untilUtcMidnight } from '../ui/shell';
import { pinToEdge } from '../ui/view';
import { bodyText, CSS, gameLabel, RARITY_FRAME } from '../ui/theme';
import { gearArt, gearDef, gearEffects, gearFrame, GearItem } from '../ui/gear';
import { archerAvatar, makeButton, makeModal, restartWithToast, shopTile, tabStrip, toast } from '../ui/widgets';

/** Gem packs (ECONOMY.md §11.2) — real purchases need Google Play, so they're shown, not sold. */
const GEM_PACKS: [string, number, string][] = [
  ['HANDFUL', 80, '$0.99'],
  ['POUCH', 250, '$2.99'],
  ['BAG', 500, '$4.99'],
  ['CHEST', 1200, '$9.99'],
  ['CRATE', 2500, '$19.99'],
  ['VAULT', 6500, '$49.99'],
];

/** "+n%" more gems per dollar than the Handful pack; null when under 5%. */
function gemBonus(gems: number, price: string): string | null {
  const base = 80 / 0.99;
  const pct = Math.round((gems / Number(price.slice(1)) / base - 1) * 100);
  return pct >= 5 ? `+${pct}%` : null;
}

/** SHOP: daily deals and gem packs (docs/ECONOMY.md §9.2, §11). */
export class ShopScene extends Phaser.Scene {
  constructor() {
    super('Shop');
  }

  create(data?: { tab?: number }) {
    economy.ensureDaily();
    buildShell(this, 'Shop');
    const tab = data?.tab ?? 0;
    // Header-row title: moves up with the header on screens narrower than 16:9.
    pinToEdge(this, 'top', this.add.text(GAME_W / 2, 92, 'SHOP', gameLabel(80, CSS.goldTitle)).setOrigin(0.5));
    tabStrip(this, 150, 200, ['DAILY DEALS', 'GEMS'], tab, (i) => this.scene.restart({ tab: i }));
    if (tab === 0) this.dailyDeals();
    else this.gems();
  }

  private dailyDeals() {
    const timer = this.add.text(GAME_W - 520, 202, '', bodyText(22, CSS.secondary, 800)).setOrigin(1, 0.5);
    const tick = () => timer.setText(`New deals in ${untilUtcMidnight()}`);
    tick();
    this.time.addEvent({ delay: 30_000, loop: true, callback: tick });
    const refresh = makeButton(this, GAME_W - 300, 200, 320, 70, `REFRESH  ${DEALS.refreshGems}`, () => {
      const r = economy.refreshDeals();
      if (!r.ok) return toast(this, r.reason, CSS.danger);
      Sfx.click();
      this.scene.restart({ tab: 0 });
    }, { skin: 'primary', size: 26, icon: 'gem' });
    refresh.setEnabled(profile.eco.deals.refreshes < 1);

    const sold = profile.eco.deals.sold;
    const xs = [GAME_W / 2 - 660, GAME_W / 2 - 220, GAME_W / 2 + 220, GAME_W / 2 + 660];
    const y = 590;
    const W = 420;
    const H = 560;
    const buy = (fn: () => { ok: boolean; reason?: string }) => () => {
      const r = fn();
      if (!r.ok) return toast(this, r.reason ?? 'Not possible', CSS.danger);
      Sfx.coins();
      restartWithToast(this, 'Purchased!', CSS.gold);
    };

    shopTile(this, xs[0], y, W, H, {
      title: 'COIN BUNDLE',
      amount: `${formatNumber(DEALS.coinBundle.coins)}`,
      art: (c) => c.add(this.add.image(0, 10, 'coin').fitSize(180)),
      price: `${DEALS.coinBundle.gems}`,
      priceIcon: 'gem',
      onBuy: buy(() => economy.buyCoinBundle()),
      sold: sold[0],
    });

    shopTile(this, xs[1], y, W, H, {
      title: 'CARDS — YOU CHOOSE',
      art: (c) => {
        c.add(this.add.image(0, -40, 'star').fitSize(150));
        c.add(this.add.text(0, 70, 'Cards for any archer', gameLabel(30)).setOrigin(0.5));
        c.add(this.add.text(0, 110, 'Common 20 · Rare 6 · Epic 3 · Legendary 1', bodyText(18, CSS.white, 800)).setOrigin(0.5));
      },
      price: 'CHOOSE',
      priceIcon: 'star',
      onBuy: () => this.pickArcher(),
      sold: sold[1],
    });

    const g = economy.gemDeal();
    const rs = RARITY_STYLE[ARCHERS[g.id].rarity];
    shopTile(this, xs[2], y, W, H, {
      title: `${rs.label} CARDS`,
      titleTag: RARITY_FRAME[ARCHERS[g.id].rarity],
      amount: `+${g.cards} ${ARCHERS[g.id].name}`,
      art: (c) => {
        c.add(this.add.circle(0, 20, 96, rs.color));
        c.add(archerAvatar(this, 0, 20, g.id, 170));
      },
      price: `${g.gems}`,
      priceIcon: 'gem',
      onBuy: buy(() => economy.buyGemCards()),
      flag: '2X VALUE',
      sold: sold[2],
    });

    // Slot 4: uses of the day's bow or arrow, coins only (ECONOMY.md §9.2, §4.6).
    const gd = economy.gearDeal();
    const item: GearItem = gd.kind === 'bow' ? { kind: 'bow', id: gd.id } : { kind: 'arrow', id: gd.id };
    const gdef = gearDef(item);
    shopTile(this, xs[3], y, W, H, {
      title: gd.kind === 'bow' ? 'BOW PACK' : 'ARROW PACK',
      titleTag: gearFrame(gdef.rarity),
      amount: `${gdef.name.replace(/ (BOW|ARROW)$/, '')} x${gd.uses}`,
      art: (c) => {
        c.add(gearArt(this, item, 0, 10, 180));
        c.add(this.add.text(0, 120, gearEffects(item).map((e) => `${e.label.toLowerCase()} ${e.value}`).join('  ·  '), bodyText(18, CSS.white, 800)).setOrigin(0.5));
      },
      price: formatNumber(gd.coins),
      priceIcon: 'coin',
      onBuy: buy(() => economy.buyGearDeal()),
      sold: sold[3],
    });
  }

  private gems() {
    this.add.text(GAME_W - 150, 202, 'Available in the Google Play version', bodyText(22, CSS.secondary, 800)).setOrigin(1, 0.5);
    GEM_PACKS.forEach(([name, gems, price], i) => {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const x = GAME_W / 2 - 520 + col * 520;
      const y = 420 + row * 330;
      shopTile(this, x, y, 480, 300, {
        title: name,
        amount: formatNumber(gems),
        art: (c) => c.add(this.add.image(0, 10, 'gem').fitSize(70 + i * 10)),
        price,
        onBuy: () => toast(this, 'Gem purchases come with the Google Play release'),
        bonus: gemBonus(gems, price) ?? undefined,
      });
    });
  }

  /** Deal 2: pick the archer to get cards for. */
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
          restartWithToast(this, `+${r.cards} ${def.name} card${r.cards === 1 ? '' : 's'}`, CSS.gold);
        }, { skin: 'lime', size: 26, icon: 'coin' }),
      );
    });
  }
}
