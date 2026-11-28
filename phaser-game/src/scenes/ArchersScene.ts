import Phaser from 'phaser';
import { GAME_W } from '../config';
import { Sfx } from '../audio/sfx';
import { economy } from '../economy';
import { ARCHER_IDS, ARCHERS, ArcherId, MAX_ARCHER_LEVEL, RARITY_STYLE, UNLOCK_CARDS } from '../economy/data';
import { formatPower, powerOf, statsFor } from '../economy/stats';
import { formatNumber, profile } from '../state/save';
import { buildShell } from '../ui/shell';
import { pinToEdge } from '../ui/view';
import { bodyText, COLORS, CSS, gameLabel, INSET, plainLabel } from '../ui/theme';
import { addPanel, archerCardTexture } from '../ui/paint';
import { statFractions } from '../ui/paintMath';
import { archerCard, CardState, makeButton, makeModal, progressPill, queueToast, rarityBarColor, toast } from '../ui/widgets';

/** ARCHERS: the roster, card progress, upgrades and unlocks (docs/ECONOMY.md §4). */
export class ArchersScene extends Phaser.Scene {
  constructor() {
    super('Archers');
  }

  create() {
    buildShell(this, 'Archers');
    // Header-row title: moves up with the header on screens narrower than 16:9.
    pinToEdge(this, 'top', this.add.text(GAME_W / 2, 92, 'ARCHERS', gameLabel(80, CSS.goldTitle)).setOrigin(0.5));
    const colW = 400;
    const x0 = GAME_W / 2 - 1.5 * colW;
    ARCHER_IDS.forEach((id, i) => this.card(id, x0 + (i % 4) * colW, 385 + Math.floor(i / 4) * 390));
    // The 8th slot: roster grows as art lands.
    addPanel(this, x0 + 3 * colW, 775, 340, 360, INSET);
    this.add.text(x0 + 3 * colW, 775, 'More archers\ncoming soon', { ...bodyText(26, CSS.tertiary, 800), align: 'center' }).setOrigin(0.5);
  }

  private card(id: ArcherId, x: number, y: number) {
    const def = ARCHERS[id];
    const a = economy.archer(id);
    const unlockReady = !a.owned && a.cards >= UNLOCK_CARDS[def.rarity];
    const state: CardState = !a.owned ? 'locked' : economy.canUpgrade(id) ? 'upgradable' : 'owned';
    const goal = economy.nextCardGoal(id);
    const card = archerCard(this, x, y, 340, 360, id, {
      state,
      level: a.level,
      cards: a.cards,
      goal,
      inUse: profile.character === id,
      footer: !a.owned && unlockReady ? 'UNLOCK!' : undefined,
    });
    if (state === 'upgradable' || unlockReady) {
      const dot = this.add.circle(x + 170 + 2, y - 180 - 2, 16, COLORS.danger).setStrokeStyle(3, 0xffffff);
      this.tweens.add({ targets: dot, scale: 1.2, duration: 500, yoyo: true, repeat: -1 });
    }
    card.hit.on('pointerup', () => {
      Sfx.click();
      this.detail(id);
    });
  }

  /** Stats now → next level, upgrade / unlock / select. */
  private detail(id: ArcherId) {
    const def = ARCHERS[id];
    const a = economy.archer(id);
    const rs = RARITY_STYLE[def.rarity];
    const m = makeModal(this, 1300, 860, def.name, () => this.scene.restart());
    const c = m.content;

    // Portrait card, left
    const big = this.add.image(-380, 20, archerCardTexture(this, id, 400, 520, !a.owned)).setOrigin(0.5, 260 / 530);
    c.add(big);
    c.add(this.add.text(-380, 20 + 260 - 62, def.name, gameLabel(40)).setOrigin(0.5));
    c.add(this.add.text(-380, 20 + 260 - 22, `${rs.label}${a.owned ? `  ·  LV ${a.level}` : '  ·  LOCKED'}`, gameLabel(24, rs.css)).setOrigin(0.5));

    // Power + stat bars, right
    const cur = statsFor(id, a.level);
    const nxt = a.owned && a.level < MAX_ARCHER_LEVEL ? statsFor(id, a.level + 1) : null;
    const top = ARCHER_IDS.map((k) => statsFor(k, MAX_ARCHER_LEVEL)).reduce((m, s) => ({
      maxHp: Math.max(m.maxHp, s.maxHp),
      dmg: Math.max(m.dmg, s.dmg),
      drawTime: Math.min(m.drawTime, s.drawTime),
    }));
    const f = statFractions(cur, top);
    const fn = nxt ? statFractions(nxt, top) : null;
    c.add(this.add.text(-60, -250, 'POWER', plainLabel(28, CSS.secondary)).setOrigin(0, 0.5));
    c.add(this.add.text(120, -250, formatPower(powerOf(id, a.level)), gameLabel(44, CSS.gold)).setOrigin(0, 0.5));
    if (nxt) c.add(this.add.text(360, -250, `+${formatPower(powerOf(id, a.level + 1) - powerOf(id, a.level))}`, gameLabel(34, CSS.success)).setOrigin(0, 0.5));
    const rows: [string, string, number, number | null, string | null][] = [
      ['HEALTH', String(cur.maxHp), f.health, fn?.health ?? null, nxt ? `+${nxt.maxHp - cur.maxHp}` : null],
      ['DAMAGE', `×${cur.dmg.toFixed(2)}`, f.damage, fn?.damage ?? null, nxt ? `+${(nxt.dmg - cur.dmg).toFixed(2)}` : null],
      ['DRAW SPEED', `${cur.drawTime.toFixed(2)}s`, f.speed, fn?.speed ?? null, nxt ? `−${(cur.drawTime - nxt.drawTime).toFixed(2)}s` : null],
    ];
    rows.forEach(([label, v, now, next, gain], k) => {
      const y = -170 + k * 78;
      const bw = 520;
      c.add(this.add.text(-60, y - 18, label, plainLabel(24, CSS.secondary)).setOrigin(0, 0.5));
      c.add(this.add.text(-60 + bw, y - 18, v, gameLabel(26)).setOrigin(1, 0.5));
      if (gain) c.add(this.add.text(-60 + bw + 14, y - 18, gain, gameLabel(24, CSS.success)).setOrigin(0, 0.5));
      const bar = this.add.graphics();
      bar.fillStyle(0x0e1a3d, 1).fillRoundedRect(-60, y + 4, bw, 24, 12);
      if (next !== null) bar.fillStyle(COLORS.success, 1).fillRoundedRect(-60, y + 4, Math.max(24, bw * next), 24, 12);
      bar.fillStyle(COLORS.gold, 1).fillRoundedRect(-60, y + 4, Math.max(24, bw * now), 24, 12);
      c.add(bar);
    });
    c.add(this.add.text(-60, 60, 'Headshots always kill, whatever the health.', bodyText(20, CSS.tertiary, 700)).setOrigin(0, 0.5));

    // Cards
    const goal = economy.nextCardGoal(id);
    c.add(this.add.text(-60, 110, a.owned ? 'CARDS FOR NEXT LEVEL' : 'CARDS TO UNLOCK', gameLabel(24, CSS.gold)).setOrigin(0, 0.5));
    c.add(progressPill(this, 220, 151, 560, 34, a.cards, goal, undefined, rarityBarColor(def.rarity)));

    // Actions
    const by = 300;
    if (a.owned) {
      const cost = economy.upgradeCost(id);
      if (cost) {
        const btn = makeButton(this, -60 + 280, by - 64, 560, 104, 'UPGRADE', () => {
          const r = economy.upgrade(id);
          if (!r.ok) return toast(this, r.reason, CSS.danger);
          Sfx.point();
          queueToast(this, `${def.name} is now level ${r.level}!`, CSS.gold);
          m.close();
        }, { skin: 'lime', size: 34, price: { text: formatNumber(cost.coins), icon: 'coin' } });
        btn.setEnabled(economy.canUpgrade(id));
        c.add(btn);
        c.add(this.add.text(220, by - 6, `needs ${cost.cards} cards + ${formatNumber(cost.coins)} coins`, bodyText(18, CSS.secondary, 800)).setOrigin(0.5));
      }
      const inUse = profile.character === id;
      const sel = makeButton(this, 220, by + 60, 360, 84, inUse ? 'IN USE' : 'USE THIS ARCHER', () => {
        economy.selectArcher(id);
        Sfx.click();
        m.close();
      }, { skin: 'primary', size: 28 });
      sel.setEnabled(!inUse);
      c.add(sel);
    } else {
      const routes: [string, 'coins' | 'gems' | 'cards', string][] = [[`${formatNumber(def.unlockCoins)}`, 'coins', 'coin']];
      if (def.unlockGems !== null) routes.push([`${formatNumber(def.unlockGems)}`, 'gems', 'gem']);
      routes.push([`${UNLOCK_CARDS[def.rarity]} cards`, 'cards', 'star']);
      const bw = routes.length === 3 ? 260 : 320;
      routes.forEach(([label, route, icon], k) => {
        const x = -60 + bw / 2 + k * (bw + 20);
        const afford =
          route === 'coins' ? profile.coins >= def.unlockCoins : route === 'gems' ? profile.gems >= (def.unlockGems ?? Infinity) : a.cards >= UNLOCK_CARDS[def.rarity];
        const b = makeButton(this, x, by, bw, 108, 'UNLOCK', () => {
          const r = economy.unlock(id, route);
          if (!r.ok) return toast(this, r.reason, CSS.danger);
          Sfx.victory();
          economy.selectArcher(id);
          queueToast(this, `${def.name} unlocked!`, CSS.gold);
          m.close();
        }, { skin: route === 'gems' ? 'primary' : 'lime', size: 28, price: { text: label, icon } });
        b.setEnabled(afford);
        c.add(b);
      });
      c.add(this.add.text(220, by + 72, 'Unlock with any one of these', bodyText(18, CSS.secondary, 800)).setOrigin(0.5));
    }
  }
}
