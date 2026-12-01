import Phaser from 'phaser';
import { GAME_W } from '../config';
import { Sfx } from '../audio/sfx';
import { economy } from '../economy';
import { ARCHER_IDS, ARCHERS, ArcherId, ARROW_IDS, BOW_IDS, MAX_ARCHER_LEVEL, RARITY_STYLE, UNLOCK_CARDS } from '../economy/data';
import { formatPower, powerOf, statsFor } from '../economy/stats';
import { formatNumber, profile } from '../state/save';
import { buildShell } from '../ui/shell';
import { pinToEdge } from '../ui/view';
import { bodyText, COLORS, CSS, gameLabel, INSET, plainLabel } from '../ui/theme';
import { addPanel, archerCardTexture } from '../ui/paint';
import { statFractions } from '../ui/paintMath';
import { archerCard, CardState, makeButton, makeModal, progressPill, queueToast, rarityBarColor, tabStrip, toast } from '../ui/widgets';
import { gearArt, gearCard, gearDef, gearEffects, GearItem, gearRarityLabel } from '../ui/gear';

/** ARCHERS: the roster, card progress, upgrades and unlocks (docs/ECONOMY.md §4), plus the Bows and Arrows tabs (§4.6). */
export class ArchersScene extends Phaser.Scene {
  constructor() {
    super('Archers');
  }

  create(data?: { tab?: number }) {
    buildShell(this, 'Archers');
    const tab = data?.tab ?? 0;
    // Header-row title: moves up with the header on screens narrower than 16:9.
    pinToEdge(this, 'top', this.add.text(GAME_W / 2, 92, 'ARCHERS', gameLabel(80, CSS.goldTitle)).setOrigin(0.5));
    tabStrip(this, 150, 200, ['ARCHERS', 'BOWS', 'ARROWS'], tab, (i) => this.scene.restart({ tab: i }));
    if (tab === 0) this.roster();
    else this.gearTab(tab === 1 ? 'bow' : 'arrow');
  }

  private roster() {
    const colW = 380;
    const x0 = GAME_W / 2 - 1.5 * colW;
    ARCHER_IDS.forEach((id, i) => this.card(id, x0 + (i % 4) * colW, 425 + Math.floor(i / 4) * 360));
    // The 8th slot: roster grows as art lands.
    addPanel(this, x0 + 3 * colW, 785, 300, 320, INSET);
    this.add.text(x0 + 3 * colW, 785, 'More archers\ncoming soon', { ...bodyText(26, CSS.tertiary, 800), align: 'center' }).setOrigin(0.5);
  }

  // ── bows and arrows (ECONOMY.md §4.6) ────────────────────────────────────
  private gearTab(kind: 'bow' | 'arrow') {
    const items: GearItem[] = kind === 'bow' ? BOW_IDS.map((id) => ({ kind, id })) : ARROW_IDS.map((id) => ({ kind: 'arrow' as const, id }));
    const equipped = economy.equipped;
    const colW = 330;
    const x0 = GAME_W / 2 - 2 * colW;
    this.add
      .text(GAME_W - 150, 200, 'Each match uses 1  ·  Starter is unlimited', bodyText(22, CSS.secondary, 800))
      .setOrigin(1, 0.5);
    items.forEach((g, i) => {
      const count = g.kind === 'bow' ? economy.bowCount(g.id) : economy.arrowCount(g.id);
      const on = g.kind === 'bow' ? equipped.bow === g.id : equipped.arrow === g.id;
      const card = gearCard(this, x0 + i * colW, 540, 300, 400, g, { count, equipped: on && count > 0 });
      card.hit.on('pointerup', () => {
        Sfx.click();
        this.gearDetail(g);
      });
    });
    this.add
      .text(GAME_W / 2, 820, 'Find more in chests, the daily spin, Target Smash and the shop.', bodyText(24, CSS.tertiary, 800))
      .setOrigin(0.5);
  }

  /** What the item does, how many are left, and Equip. */
  private gearDetail(g: GearItem) {
    const def = gearDef(g);
    const count = g.kind === 'bow' ? economy.bowCount(g.id) : economy.arrowCount(g.id);
    const eq = economy.equipped;
    const on = (g.kind === 'bow' ? eq.bow === g.id : eq.arrow === g.id) && count > 0;
    const m = makeModal(this, 1100, 700, def.name, () => this.scene.restart({ tab: g.kind === 'bow' ? 1 : 2 }));
    const c = m.content;
    c.add(addPanel(this, -300, 0, 360, 420, INSET));
    c.add(gearArt(this, g, -300, -30, 260));
    c.add(this.add.text(-300, 160, gearRarityLabel(def.rarity), gameLabel(28, def.rarity === 'starter' ? CSS.secondary : RARITY_STYLE[def.rarity].css)).setOrigin(0.5));
    gearEffects(g).forEach((e, k) => {
      const y = -170 + k * 90;
      c.add(this.add.text(-60, y, e.label, plainLabel(26, CSS.secondary)).setOrigin(0, 0.5));
      c.add(this.add.text(440, y, e.value, gameLabel(40, e.better ? CSS.success : CSS.white)).setOrigin(1, 0.5));
    });
    c.add(this.add.text(-60, 20, count === Infinity ? 'Unlimited' : `${count} left`, gameLabel(34, count > 0 ? CSS.gold : CSS.tertiary)).setOrigin(0, 0.5));
    c.add(this.add.text(-60, 70, def.rarity === 'starter' ? 'Always available.' : 'Each bot or online match uses 1. Practice and friend duels are free.', { ...bodyText(20, CSS.tertiary, 700), wordWrap: { width: 520 } }).setOrigin(0, 0.5));
    const btn = makeButton(this, 190, 220, 420, 100, on ? 'EQUIPPED' : count > 0 ? 'EQUIP' : 'NONE LEFT', () => {
      const r = g.kind === 'bow' ? economy.equipBow(g.id) : economy.equipArrow(g.id);
      if (!r.ok) return toast(this, r.reason, CSS.danger);
      Sfx.point();
      queueToast(this, `${def.name} equipped`, CSS.gold);
      m.close();
    }, { skin: 'lime', size: 34 });
    btn.setEnabled(!on && count > 0);
    c.add(btn);
  }

  private card(id: ArcherId, x: number, y: number) {
    const def = ARCHERS[id];
    const a = economy.archer(id);
    const unlockReady = !a.owned && a.cards >= UNLOCK_CARDS[def.rarity];
    const state: CardState = !a.owned ? 'locked' : economy.canUpgrade(id) ? 'upgradable' : 'owned';
    const goal = economy.nextCardGoal(id);
    const card = archerCard(this, x, y, 300, 320, id, {
      state,
      level: a.level,
      cards: a.cards,
      goal,
      inUse: profile.character === id,
      footer: !a.owned && unlockReady ? 'UNLOCK!' : undefined,
    });
    if (state === 'upgradable' || unlockReady) {
      const dot = this.add.circle(x + 150 + 2, y - 160 - 2, 16, COLORS.danger).setStrokeStyle(3, 0xffffff);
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
      speedMul: 1,
      windMul: 1,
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
