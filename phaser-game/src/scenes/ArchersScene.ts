import Phaser from 'phaser';
import { GAME_W } from '../config';
import { Sfx } from '../audio/sfx';
import { economy } from '../economy';
import { ARCHER_IDS, ARCHERS, ArcherId, MAX_ARCHER_LEVEL, RARITY_STYLE, UNLOCK_CARDS } from '../economy/data';
import { formatPower, powerOf, statsFor } from '../economy/stats';
import { formatNumber, profile } from '../state/save';
import { buildShell } from '../ui/shell';
import { bodyText, COLORS, CSS, gameLabel, plainLabel } from '../ui/theme';
import { archerAvatar, makeButton, makeModal, queueToast, toast } from '../ui/widgets';

/** ARCHERS: the roster, card progress, upgrades and unlocks (docs/ECONOMY.md §4). */
export class ArchersScene extends Phaser.Scene {
  constructor() {
    super('Archers');
  }

  create() {
    buildShell(this, 'Archers');
    this.add.text(GAME_W / 2, 92, 'ARCHERS', gameLabel(80, CSS.goldTitle)).setOrigin(0.5);
    const colW = 410;
    const x0 = GAME_W / 2 - 1.5 * colW;
    ARCHER_IDS.forEach((id, i) => this.card(id, x0 + (i % 4) * colW, 370 + Math.floor(i / 4) * 380));
    // The 8th slot: roster grows as art lands.
    const g = this.add.graphics();
    g.lineStyle(3, 0xffffff, 0.15).strokeRoundedRect(x0 + 3 * colW - 185, 750 - 170, 370, 340, 28);
    this.add.text(x0 + 3 * colW, 750, 'More archers\ncoming soon', { ...bodyText(26, CSS.tertiary, 800), align: 'center' }).setOrigin(0.5);
  }

  private card(id: ArcherId, x: number, y: number) {
    const def = ARCHERS[id];
    const a = economy.archer(id);
    const rs = RARITY_STYLE[def.rarity];
    const w = 370;
    const h = 340;
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.35).fillRoundedRect(x - w / 2, y - h / 2 + 8, w, h, 28);
    g.fillStyle(rs.color, a.owned ? 0.9 : 0.35).fillRoundedRect(x - w / 2, y - h / 2, w, h, 28);
    g.fillStyle(COLORS.cardInner, 1).fillRoundedRect(x - w / 2 + 6, y - h / 2 + 6, w - 12, h - 12, 24);
    g.fillStyle(rs.color, a.owned ? 1 : 0.5).fillRoundedRect(x - w / 2 + 6, y - h / 2 + 6, w - 12, 44, { tl: 24, tr: 24, bl: 0, br: 0 });
    this.add.text(x, y - h / 2 + 28, rs.label, gameLabel(22)).setOrigin(0.5);

    const av = archerAvatar(this, x, y - 52, id, 130);
    if (!a.owned) av.setAlpha(0.45);
    this.add.text(x, y + 34, def.name, gameLabel(32)).setOrigin(0.5);
    const sub = a.owned ? `LV ${a.level}  ·  POWER ${formatPower(powerOf(id, a.level))}` : 'LOCKED';
    this.add.text(x, y + 70, sub, bodyText(20, a.owned ? CSS.secondary : CSS.tertiary, 800)).setOrigin(0.5);

    // Card progress toward unlock / next upgrade
    const goal = economy.nextCardGoal(id);
    const bw = 300;
    const by = y + 112;
    const bar = this.add.graphics();
    bar.fillStyle(COLORS.track, 1).fillRoundedRect(x - bw / 2, by - 14, bw, 28, 14);
    if (goal) {
      const pct = Math.min(1, a.cards / goal);
      bar.fillStyle(pct >= 1 ? COLORS.success : COLORS.gem, 1).fillRoundedRect(x - bw / 2, by - 14, Math.max(28, bw * pct), 28, 14);
      this.add.text(x, by, `${a.cards} / ${goal}`, plainLabel(22)).setOrigin(0.5);
    } else {
      bar.fillStyle(COLORS.gold, 1).fillRoundedRect(x - bw / 2, by - 14, bw, 28, 14);
      this.add.text(x, by, 'MAX LEVEL', gameLabel(20)).setOrigin(0.5);
    }
    if (profile.character === id) {
      this.add.text(x, y - h / 2 - 10, 'IN USE', gameLabel(22, CSS.success)).setOrigin(0.5);
    }
    const ready = economy.canUpgrade(id) || (!a.owned && a.cards >= UNLOCK_CARDS[def.rarity]);
    if (ready) {
      const dot = this.add.circle(x + w / 2 - 24, y - h / 2 + 24, 16, COLORS.danger).setStrokeStyle(3, 0xffffff);
      this.tweens.add({ targets: dot, scale: 1.2, duration: 500, yoyo: true, repeat: -1 });
    }
    const hit = this.add.rectangle(x, y, w, h, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    hit.on('pointerup', () => {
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

    const hero = this.add.image(-400, 230, `${def.art}_idle`).setOrigin(0.52, 0.9375).setScale(1.0);
    if (def.tint !== null) hero.setTint(def.tint);
    if (!a.owned) hero.setAlpha(0.5);
    c.add(hero);
    c.add(this.add.text(-400, 270, `${rs.label}${a.owned ? `  ·  LV ${a.level}` : '  ·  LOCKED'}`, gameLabel(28, rs.css)).setOrigin(0.5));

    // Stats table
    const cur = statsFor(id, a.level);
    const nxt = a.owned && a.level < MAX_ARCHER_LEVEL ? statsFor(id, a.level + 1) : null;
    const rows: [string, string, string | null][] = [
      ['POWER', formatPower(powerOf(id, a.level)), nxt ? formatPower(powerOf(id, a.level + 1)) : null],
      ['HEALTH', String(cur.maxHp), nxt ? String(nxt.maxHp) : null],
      ['DAMAGE', `×${cur.dmg.toFixed(2)}`, nxt ? `×${nxt.dmg.toFixed(2)}` : null],
      ['DRAW TIME', `${cur.drawTime.toFixed(2)}s`, nxt ? `${nxt.drawTime.toFixed(2)}s` : null],
    ];
    rows.forEach(([label, v, n], k) => {
      const y = -230 + k * 70;
      c.add(this.add.text(-60, y, label, plainLabel(28, CSS.secondary)).setOrigin(0, 0.5));
      c.add(this.add.text(260, y, v, gameLabel(32)).setOrigin(0, 0.5));
      if (n) c.add(this.add.text(420, y, `→ ${n}`, gameLabel(32, CSS.success)).setOrigin(0, 0.5));
    });
    c.add(
      this.add
        .text(-60, 50, 'Headshots always kill, whatever the health.', bodyText(20, CSS.tertiary, 700))
        .setOrigin(0, 0.5),
    );

    // Cards
    const goal = economy.nextCardGoal(id);
    c.add(this.add.text(-60, 110, a.owned ? 'CARDS FOR NEXT LEVEL' : 'CARDS TO UNLOCK', gameLabel(24, CSS.gold)).setOrigin(0, 0.5));
    const bar = this.add.graphics();
    bar.fillStyle(COLORS.track, 1).fillRoundedRect(-60, 136, 560, 30, 15);
    if (goal) bar.fillStyle(a.cards >= goal ? COLORS.success : COLORS.gem, 1).fillRoundedRect(-60, 136, Math.max(30, 560 * Math.min(1, a.cards / goal)), 30, 15);
    c.add(bar);
    c.add(this.add.text(220, 151, goal ? `${a.cards} / ${goal}` : 'MAX', plainLabel(22)).setOrigin(0.5));

    // Actions
    const by = 300;
    if (a.owned) {
      const cost = economy.upgradeCost(id);
      if (cost) {
        const btn = makeButton(this, -60 + 280, by - 70, 560, 100, `UPGRADE  ${formatNumber(cost.coins)}`, () => {
          const r = economy.upgrade(id);
          if (!r.ok) return toast(this, r.reason, CSS.danger);
          Sfx.point();
          queueToast(this, `${def.name} is now level ${r.level}!`, CSS.gold);
          m.close();
        }, { skin: 'lime', size: 34, icon: 'coin' });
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
      routes.push([`${UNLOCK_CARDS[def.rarity]} CARDS`, 'cards', 'star']);
      const bw = routes.length === 3 ? 260 : 320;
      routes.forEach(([label, route, icon], k) => {
        const x = -60 + bw / 2 + k * (bw + 20);
        const afford =
          route === 'coins' ? profile.coins >= def.unlockCoins : route === 'gems' ? profile.gems >= (def.unlockGems ?? Infinity) : a.cards >= UNLOCK_CARDS[def.rarity];
        const b = makeButton(this, x, by, bw, 96, label, () => {
          const r = economy.unlock(id, route);
          if (!r.ok) return toast(this, r.reason, CSS.danger);
          Sfx.victory();
          economy.selectArcher(id);
          queueToast(this, `${def.name} unlocked!`, CSS.gold);
          m.close();
        }, { skin: route === 'gems' ? 'primary' : 'lime', size: 28, icon });
        b.setEnabled(afford);
        c.add(b);
      });
      c.add(this.add.text(220, by + 72, 'Unlock with any one of these', bodyText(18, CSS.secondary, 800)).setOrigin(0.5));
    }
  }
}
