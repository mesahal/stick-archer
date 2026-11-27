import Phaser from 'phaser';
import { GAME_W } from '../config';
import { Sfx } from '../audio/sfx';
import { economy } from '../economy';
import { ARCHER_IDS, ARCHERS, DEALS, RARITY_STYLE } from '../economy/data';
import { formatNumber, profile } from '../state/save';
import { buildShell, untilUtcMidnight } from '../ui/shell';
import { bodyText, COLORS, CSS, gameLabel, plainLabel } from '../ui/theme';
import { archerAvatar, makeButton, makeModal, restartWithToast, toast } from '../ui/widgets';

/** Gem packs (ECONOMY.md §11.2) — real purchases need Google Play, so they're shown, not sold. */
const GEM_PACKS: [string, number, string][] = [
  ['HANDFUL', 80, '$0.99'],
  ['POUCH', 250, '$2.99'],
  ['BAG', 500, '$4.99'],
  ['CHEST', 1200, '$9.99'],
  ['CRATE', 2500, '$19.99'],
  ['VAULT', 6500, '$49.99'],
];

/** SHOP: daily deals and gem packs (docs/ECONOMY.md §9.2, §11). */
export class ShopScene extends Phaser.Scene {
  constructor() {
    super('Shop');
  }

  create() {
    economy.ensureDaily();
    buildShell(this, 'Shop');
    this.add.text(GAME_W / 2, 92, 'SHOP', gameLabel(80, CSS.goldTitle)).setOrigin(0.5);

    // Daily deals
    this.add.text(150, 200, 'DAILY DEALS', gameLabel(36, CSS.gold)).setOrigin(0, 0.5);
    const timer = this.add.text(470, 202, '', bodyText(22, CSS.secondary, 800)).setOrigin(0, 0.5);
    const tick = () => timer.setText(`New deals in ${untilUtcMidnight()}`);
    tick();
    this.time.addEvent({ delay: 30_000, loop: true, callback: tick });
    const refresh = makeButton(this, GAME_W - 300, 200, 320, 70, `REFRESH  ${DEALS.refreshGems}`, () => {
      const r = economy.refreshDeals();
      if (!r.ok) return toast(this, r.reason, CSS.danger);
      Sfx.click();
      this.scene.restart();
    }, { skin: 'primary', size: 26, icon: 'gem' });
    refresh.setEnabled(profile.eco.deals.refreshes < 1);

    const sold = profile.eco.deals.sold;
    const xs = [GAME_W / 2 - 560, GAME_W / 2, GAME_W / 2 + 560];
    const y = 440;

    // 1: coin bundle
    this.dealCard(xs[0], y, sold[0], 'COIN BUNDLE', (c) => {
      c.add(this.add.image(0, -50, 'coin').setDisplaySize(120, 120));
      c.add(this.add.text(0, 40, `${formatNumber(DEALS.coinBundle.coins)} COINS`, gameLabel(36)).setOrigin(0.5));
    }, `${DEALS.coinBundle.gems}`, 'gem', () => economy.buyCoinBundle());

    // 2: cards for an archer you pick (coins) — the antidote to random chests
    this.dealCard(xs[1], y, sold[1], 'CARDS — YOU CHOOSE', (c) => {
      c.add(this.add.image(0, -50, 'star').setDisplaySize(110, 110));
      c.add(this.add.text(0, 30, 'Cards for any archer', gameLabel(30)).setOrigin(0.5));
      c.add(this.add.text(0, 68, 'Common 20 · Rare 6 · Epic 3 · Legendary 1', bodyText(18, CSS.secondary, 800)).setOrigin(0.5));
    }, 'CHOOSE', 'star', () => {
      this.pickArcher();
      return null;
    });

    // 3: gem card bundle for the day's archer
    const g = economy.gemDeal();
    const rs = RARITY_STYLE[ARCHERS[g.id].rarity];
    this.dealCard(xs[2], y, sold[2], `${rs.label} CARDS`, (c) => {
      c.add(this.add.circle(0, -50, 64, rs.color));
      c.add(archerAvatar(this, 0, -50, g.id, 112));
      c.add(this.add.text(0, 40, `+${g.cards} ${ARCHERS[g.id].name}`, gameLabel(32, rs.css)).setOrigin(0.5));
    }, `${g.gems}`, 'gem', () => economy.buyGemCards());

    // Gem packs
    this.add.text(150, 680, 'GEMS', gameLabel(36, CSS.gold)).setOrigin(0, 0.5);
    this.add.text(290, 682, 'Available in the Google Play version', bodyText(22, CSS.secondary, 800)).setOrigin(0, 0.5);
    GEM_PACKS.forEach(([name, gems, price], i) => {
      const x = GAME_W / 2 - 5 * 145 + i * 290;
      const gr = this.add.graphics();
      gr.fillStyle(COLORS.ink, 0.9).fillRoundedRect(x - 130, 720, 260, 200, 24);
      gr.lineStyle(3, COLORS.gem, 0.6).strokeRoundedRect(x - 130, 720, 260, 200, 24);
      this.add.text(x, 750, name, gameLabel(24, CSS.gem)).setOrigin(0.5);
      this.add.image(x, 810, 'gem').setDisplaySize(64 + i * 6, 64 + i * 6);
      this.add.text(x, 862, formatNumber(gems), gameLabel(34)).setOrigin(0.5);
      this.add.text(x, 900, price, plainLabel(24, CSS.secondary)).setOrigin(0.5);
      this.add
        .rectangle(x, 820, 260, 200, 0xffffff, 0.001)
        .setInteractive({ useHandCursor: true })
        .on('pointerup', () => toast(this, 'Gem purchases come with the Google Play release'));
    });
  }

  private dealCard(
    x: number,
    y: number,
    isSold: boolean,
    title: string,
    body: (c: Phaser.GameObjects.Container) => void,
    price: string,
    icon: string,
    buy: () => { ok: boolean; reason?: string } | null,
  ) {
    const w = 500;
    const h = 380;
    const c = this.add.container(x, y);
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.35).fillRoundedRect(-w / 2, -h / 2 + 8, w, h, 28);
    g.fillStyle(COLORS.ink, 0.92).fillRoundedRect(-w / 2, -h / 2, w, h, 28);
    g.lineStyle(4, COLORS.gold, 0.6).strokeRoundedRect(-w / 2, -h / 2, w, h, 28);
    c.add(g);
    c.add(this.add.text(0, -h / 2 + 34, title, gameLabel(28, CSS.gold)).setOrigin(0.5));
    body(c);
    if (isSold) {
      c.add(this.add.rectangle(0, 0, w, h, 0x000000, 0.55));
      c.add(this.add.text(0, 0, 'SOLD', gameLabel(64, CSS.secondary)).setOrigin(0.5).setAngle(-10));
      return;
    }
    c.add(
      makeButton(this, 0, h / 2 - 60, 300, 84, price, () => {
        const r = buy();
        if (!r) return;
        if (!r.ok) return toast(this, r.reason ?? 'Not possible', CSS.danger);
        Sfx.coins();
        restartWithToast(this, 'Purchased!', CSS.gold);
      }, { skin: 'lime', size: 32, icon }),
    );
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
