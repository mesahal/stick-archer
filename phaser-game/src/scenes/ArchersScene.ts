import Phaser from 'phaser';
import { DAMAGE, GAME_H, GAME_W } from '../config';
import { Sfx } from '../audio/sfx';
import { economy } from '../economy';
import { ABILITIES, abilityOf } from '../game/abilities';
import { ARCHER_IDS, ARCHERS, ArcherId, ARROW_IDS, BOW_IDS, MAX_ARCHER_LEVEL, RARITY_STYLE, UPGRADE_POINTS } from '../economy/data';
import { liveArcherCost, liveTunables } from '../economy/tunables';
import { archerPoints, formatPower, skillOf, statsFor } from '../economy/stats';
import { formatNumber, profile } from '../state/save';
import { buildShell, NAV_H } from '../ui/shell';
import { makeScrollList } from '../ui/scrollList';
import { pinToEdge } from '../ui/view';
import { bodyText, COLORS, CSS, gameLabel, INSET, plainLabel } from '../ui/theme';
import { addPanel, archerCardTexture } from '../ui/paint';
import { statFractions } from '../ui/paintMath';
import { archerCard, CardState, makeButton, makeModal, progressPill, queueToast, rarityBarColor, tabStrip, toast } from '../ui/widgets';
import { gearArt, gearCard, gearDef, gearEffects, GearItem, gearRarityLabel } from '../ui/gear';

/** Roster and gear scroll offsets, kept across the scene restarts a popup closing causes. */
const scrollMemory = { roster: 0, bow: 0, arrow: 0 };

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
    if (tab === 0) {
      this.pointsBar();
      this.roster();
    }
    else this.gearTab(tab === 1 ? 'bow' : 'arrow');
  }

  /** Cricket League's upgrade-points bar: every upgrade fills it, a full bar pays the listed reward. */
  private pointsBar() {
    const b = economy.upgradeBar();
    const reward = b.gems > 0 ? `${b.gems} gems` : `${formatNumber(b.coins)} coins`;
    this.add.text(GAME_W - 150 - 640 - 24, 200, 'UPGRADE POINTS', gameLabel(26, CSS.gold)).setOrigin(1, 0.5);
    progressPill(this, GAME_W - 150 - 320, 200, 640, 40, b.points, b.target, `${b.points}/${b.target}  ·  ${reward}`);
  }

  private roster() {
    // 20 archers in four columns: the grid scrolls, like the achievements list.
    const colW = 380;
    const rowH = 360;
    const x0 = GAME_W / 2 - 1.5 * colW;
    const top = 250;
    const list = makeScrollList(this, 0, top, GAME_W, GAME_H - NAV_H - 16 - top);
    ARCHER_IDS.forEach((id, i) => this.card(id, x0 + (i % 4) * colW, 425 + Math.floor(i / 4) * rowH, list, 'roster'));
    list.setContentHeight(425 - 160 - top + Math.ceil(ARCHER_IDS.length / 4) * rowH + 20);
    list.scrollTo(scrollMemory.roster);
  }

  // ── bows and arrows (ECONOMY.md §4.6) ────────────────────────────────────
  private gearTab(kind: 'bow' | 'arrow') {
    const items: GearItem[] = kind === 'bow' ? BOW_IDS.map((id) => ({ kind, id })) : ARROW_IDS.map((id) => ({ kind: 'arrow' as const, id }));
    const equipped = economy.equipped;
    // Up to 8 items in rows of four; the grid scrolls when the second row does not fit.
    const colW = 330;
    const rowH = 430;
    const x0 = GAME_W / 2 - 1.5 * colW;
    const top = 250;
    const list = makeScrollList(this, 0, top, GAME_W, GAME_H - NAV_H - 16 - top);
    this.add
      .text(GAME_W - 150, 200, 'Each match uses 1  ·  Starter is unlimited', bodyText(22, CSS.secondary, 800))
      .setOrigin(1, 0.5);
    items.forEach((g, i) => {
      const count = g.kind === 'bow' ? economy.bowCount(g.id) : economy.arrowCount(g.id);
      const on = g.kind === 'bow' ? equipped.bow === g.id : equipped.arrow === g.id;
      const card = gearCard(this, x0 + (i % 4) * colW, 470 + Math.floor(i / 4) * rowH, 300, 400, g, { count, equipped: on && count > 0 });
      list.content.add(card);
      card.hit.on('pointerup', () => {
        Sfx.click();
        scrollMemory[kind] = list.offset();
        this.gearDetail(g);
      });
    });
    const rows = Math.ceil(items.length / 4);
    const note = this.add
      .text(GAME_W / 2, 470 + (rows - 1) * rowH + 200 + 50, 'Find more in chests, the daily spin, Target Smash and the shop.', bodyText(24, CSS.tertiary, 800))
      .setOrigin(0.5);
    list.content.add(note);
    list.setContentHeight(470 + (rows - 1) * rowH + 200 + 90 - top);
    list.scrollTo(scrollMemory[kind]);
  }

  /** What the item does, how many are left, and Equip. */
  private gearDetail(g: GearItem) {
    const def = gearDef(g);
    const count = g.kind === 'bow' ? economy.bowCount(g.id) : economy.arrowCount(g.id);
    const eq = economy.equipped;
    const on = (g.kind === 'bow' ? eq.bow === g.id : eq.arrow === g.id) && count > 0;
    const m = makeModal(this, 1100, 700, def.name, () => this.scene.restart({ tab: g.kind === 'bow' ? 1 : 2 }));
    const c = m.content;
    c.add(addPanel(this, -300, 50, 360, 420, INSET));
    c.add(gearArt(this, g, -300, 20, g.kind === 'arrow' ? 150 : 260));
    c.add(this.add.text(-300, 210, gearRarityLabel(def.rarity), gameLabel(28, def.rarity === 'starter' ? CSS.secondary : RARITY_STYLE[def.rarity].css)).setOrigin(0.5));
    gearEffects(g).forEach((e, k) => {
      const y = -140 + k * 110;
      c.add(this.add.text(-60, y, e.label, plainLabel(28, CSS.white)).setOrigin(0, 0.5));
      c.add(this.add.text(440, y, e.value, gameLabel(42, e.better ? CSS.success : CSS.white)).setOrigin(1, 0.5));
      c.add(this.add.text(-60, y + 38, e.help, bodyText(20, CSS.tertiary, 700)).setOrigin(0, 0.5));
    });
    c.add(this.add.text(-60, 85, count === Infinity ? 'Unlimited' : `${count} left`, gameLabel(34, count > 0 ? CSS.gold : CSS.tertiary)).setOrigin(0, 0.5));
    c.add(this.add.text(-60, 137, def.rarity === 'starter' ? 'Always available.' : 'Each bot or online match uses 1. Practice and friend duels are free.', { ...bodyText(20, CSS.tertiary, 700), wordWrap: { width: 520 } }).setOrigin(0, 0.5));
    const btn = makeButton(this, 190, 250, 420, 100, on ? 'EQUIPPED' : count > 0 ? 'EQUIP' : 'NONE LEFT', () => {
      const r = g.kind === 'bow' ? economy.equipBow(g.id) : economy.equipArrow(g.id);
      if (!r.ok) return toast(this, r.reason, CSS.danger);
      Sfx.point();
      queueToast(this, `${def.name} equipped`, CSS.gold);
      m.close();
    }, { skin: 'lime', size: 34 });
    btn.setEnabled(!on && count > 0);
    c.add(btn);
  }

  private card(id: ArcherId, x: number, y: number, list: ReturnType<typeof makeScrollList>, memory: 'roster') {
    const a = economy.archer(id);
    const state: CardState = !a.owned ? 'locked' : economy.canUpgrade(id) ? 'upgradable' : 'owned';
    const goal = economy.nextCardGoal(id);
    const card = archerCard(this, x, y, 300, 320, id, {
      state,
      level: a.level,
      cards: a.cards,
      goal,
      inUse: profile.character === id,
      footer: a.owned ? undefined : `Find it in Tour ${ARCHERS[id].unlockTour}`,
    });
    list.content.add(card);
    if (state === 'upgradable') {
      const dot = this.add.circle(x + 150 + 2, y - 160 - 2, 16, COLORS.danger).setStrokeStyle(3, 0xffffff);
      this.tweens.add({ targets: dot, scale: 1.2, duration: 500, yoyo: true, repeat: -1 });
      list.content.add(dot);
    }
    card.hit.on('pointerup', () => {
      Sfx.click();
      scrollMemory[memory] = list.offset();
      this.detail(id);
    });
  }

  /** Stats now → next level, upgrade / unlock / select. Laid out like Cricket League's player popup, rotated for landscape. */
  private detail(id: ArcherId) {
    const def = ARCHERS[id];
    const a = economy.archer(id);
    const rs = RARITY_STYLE[def.rarity];
    const m = makeModal(this, 1300, 760, '', () => this.scene.restart(), 100, true);
    const c = m.content;
    const cur = statsFor(id, a.level);
    const nxt = a.owned && a.level < MAX_ARCHER_LEVEL ? statsFor(id, a.level + 1) : null;
    const goal = economy.nextCardGoal(id);
    const locked = !a.owned;
    const cost = a.owned ? economy.upgradeCost(id) : null;

    // Left: the photo card with only the card count under the photo (like "452/200"), buttons below it.
    const cw = 340;
    const ch = 340;
    const cx = -440;
    const cy = -165;
    c.add(this.add.image(cx, cy, archerCardTexture(this, id, cw, ch, locked, true)).setOrigin(0.5, ch / 2 / (ch + 10)));
    if (profile.character === id) {
      const ring = this.add.graphics();
      ring.lineStyle(6, COLORS.gold, 1).strokeRoundedRect(cx - cw / 2 - 5, cy - ch / 2 - 5, cw + 10, ch + 10, 26);
      c.add(ring);
    }
    if (!locked) {
      const badge = this.add.graphics();
      badge.fillStyle(COLORS.ink, 0.92).fillRoundedRect(cx + cw / 2 - 92, cy - ch / 2 + 6, 86, 64, { tl: 0, tr: 16, bl: 18, br: 0 });
      c.add([badge, this.add.text(cx + cw / 2 - 49, cy - ch / 2 + 37, String(a.level), gameLabel(46)).setOrigin(0.5)]);
    } else {
      c.add(this.add.image(cx, cy - 20, 'lock').fitSize(90));
    }
    if (locked) c.add(this.add.text(cx, cy + ch / 2 - 30, 'LOCKED', gameLabel(30, CSS.gold)).setOrigin(0.5));
    else c.add(progressPill(this, cx, cy + ch / 2 - 30, cw - 40, 40, a.cards, goal, undefined, rarityBarColor(def.rarity)));

    // Right: name, kind, Power (like "SKILL: 35 +5 (out of 45)"), level, upgrade state.
    const x0 = -230;
    c.add(this.add.text(x0, -300, def.name, gameLabel(64)).setOrigin(0, 0.5));
    c.add(this.add.text(x0, -240, `${rs.label[0]}${rs.label.slice(1).toLowerCase()} archer`, bodyText(28, CSS.white, 700)).setOrigin(0, 0.5));
    const power = skillOf(id, a.level);
    const parts: [string, Phaser.Types.GameObjects.Text.TextStyle][] = [
      ['SKILL:', gameLabel(40, CSS.gold)],
      [formatPower(power), gameLabel(40)],
    ];
    if (nxt) parts.push([`+${formatPower(skillOf(id, a.level + 1) - power)}`, gameLabel(36, CSS.success)]);
    parts.push([`(out of ${formatPower(skillOf(id, MAX_ARCHER_LEVEL))})`, bodyText(24, CSS.secondary, 700)]);
    let px = x0;
    for (const [txt, st] of parts) {
      const t = this.add.text(px, -180, txt, st).setOrigin(0, 0.5);
      c.add(t);
      px += t.width + 14;
    }
    c.add(this.add.text(x0, -118, locked ? 'Locked' : `Level ${a.level}`, gameLabel(44)).setOrigin(0, 0.5));
    let status: [string, Phaser.Types.GameObjects.Text.TextStyle];
    if (locked) status = [def.unlockGems === null ? 'Unlock with coins' : 'Unlock with coins or gems', bodyText(28, CSS.secondary, 800)];
    else if (!cost) status = ['Max level', gameLabel(40, CSS.gold)];
    else if (economy.canUpgrade(id)) status = ['Upgrade available', gameLabel(40, CSS.success)];
    else status = [`Needs ${cost.cards} cards + ${formatNumber(cost.coins)} coins`, bodyText(28, CSS.secondary, 800)];
    c.add(this.add.text(x0, -58, status[0], status[1]).setOrigin(0, 0.5));
    c.add(this.add.text(x0 + 600, -58, 'Headshots always kill.', bodyText(20, CSS.tertiary, 700)).setOrigin(0, 0.5));
    const ab = ABILITIES[abilityOf(id)];
    c.add(this.add.text(x0 + 450, -238, ab.name, gameLabel(26, CSS.gold)).setOrigin(0, 0.5));
    c.add(this.add.text(x0 + 450, -214, ab.blurb, { ...bodyText(20, CSS.secondary, 700), wordWrap: { width: 400 } }).setOrigin(0, 0));

    // Stats panel beside the card: icon, name, next-level gain (green) and value, then the bar.
    const top = ARCHER_IDS.map((k) => statsFor(k, MAX_ARCHER_LEVEL)).reduce((acc, st) => ({
      maxHp: Math.max(acc.maxHp, st.maxHp),
      dmg: Math.max(acc.dmg, st.dmg),
      drawTime: acc.drawTime,
      speedMul: Math.max(acc.speedMul, st.speedMul),
      windMul: 1,
    }));
    const f = statFractions(cur, top);
    const fn = nxt ? statFractions(nxt, top) : null;
    const PL = x0;
    const PW = 840;
    c.add(addPanel(this, PL + PW / 2, 162, PW, 380, { top: '#16306b', bottom: '#102552', radius: 18, border: 2, borderColor: 'rgba(255,255,255,0.25)', shadow: false }));
    c.add(addPanel(this, PL + PW / 2, 0, PW, 56, { top: '#4f9bf5', bottom: '#2f78e0', radius: 16, border: 0, borderColor: 'rgba(0,0,0,0)', shadow: false }));
    c.add(this.add.text(PL + PW / 2, -1, 'STATS', gameLabel(32)).setOrigin(0.5));
    const pts = archerPoints(id, a.level);
    // What the equipped bow and arrow add for this archer, in the same whole numbers.
    const withGear = statsFor(id, a.level, economy.gear);
    const plus = (n: number, what: string) => (n > 0 ? `+${n} ${what}` : null);
    const bowBonus = plus(Math.round(withGear.speedMul * 100) - pts.speed, 'bow');
    const bowHealth = plus(withGear.maxHp - pts.health, 'bow');
    const arrowBonus = plus(Math.round(DAMAGE.body * withGear.dmg) - pts.damage, 'arrow');
    const ptsNext = nxt ? archerPoints(id, a.level + 1) : null;
    const gainOf = (now: number, next: number | undefined) => (next === undefined ? null : `+${next - now}`);
    const rows: { label: string; icon: string; value: string; gain: string | null; bonus: string | null; now: number; next: number | null }[] = [
      { label: 'Health', icon: 'heart', value: String(pts.health), gain: gainOf(pts.health, ptsNext?.health), bonus: bowHealth, now: f.health, next: fn?.health ?? null },
      { label: 'Damage', icon: 'target', value: String(pts.damage), gain: gainOf(pts.damage, ptsNext?.damage), bonus: arrowBonus, now: f.damage, next: fn?.damage ?? null },
      { label: 'Arrow speed', icon: 'bow', value: String(pts.speed), gain: gainOf(pts.speed, ptsNext?.speed), bonus: bowBonus, now: f.speed, next: fn?.speed ?? null },
    ];
    const bx = PL + 110;
    const bw = PW - 110 - 36;
    rows.forEach((r, k) => {
      const y = 50 + k * 96;
      const tile = this.add.graphics();
      tile.fillStyle(0x0e1a3d, 1).fillRoundedRect(PL + 28, y + 2, 66, 66, 14);
      tile.lineStyle(2, 0xffffff, 0.35).strokeRoundedRect(PL + 28, y + 2, 66, 66, 14);
      c.add(tile);
      c.add(this.add.image(PL + 61, y + 35, r.icon).fitSize(40));
      const lt = this.add.text(bx, y + 14, r.label, gameLabel(30)).setOrigin(0, 0.5);
      c.add(lt);
      if (r.bonus) c.add(this.add.text(bx + lt.width + 16, y + 15, r.bonus, gameLabel(24, CSS.gold)).setOrigin(0, 0.5));
      const val = this.add.text(bx + bw, y + 14, r.value, gameLabel(32)).setOrigin(1, 0.5);
      c.add(val);
      if (r.gain) c.add(this.add.text(bx + bw - val.width - 24, y + 14, r.gain, gameLabel(30, CSS.success)).setOrigin(1, 0.5));
      const bar = this.add.graphics();
      bar.fillStyle(0x0e1a3d, 1).fillRoundedRect(bx, y + 40, bw, 22, 11);
      if (r.next !== null) bar.fillStyle(COLORS.success, 1).fillRoundedRect(bx, y + 40, Math.max(22, bw * r.next), 22, 11);
      bar.fillStyle(COLORS.gold, 1).fillRoundedRect(bx, y + 40, Math.max(22, bw * r.now), 22, 11);
      c.add(bar);
    });

    // Actions, stacked under the card
    if (a.owned) {
      if (cost) {
        const btn = makeButton(this, cx, 90, cw, 96, 'Upgrade', () => {
          const r = economy.upgrade(id);
          if (!r.ok) return toast(this, r.reason, CSS.danger);
          Sfx.point();
          queueToast(this, `${def.name} is now level ${r.level}!`, CSS.gold);
          if (r.bonus.coins || r.bonus.gems) queueToast(this, `Upgrade bar full: +${r.bonus.gems ? `${r.bonus.gems} gems` : `${formatNumber(r.bonus.coins)} coins`}`, CSS.gold);
          m.close();
        }, { skin: 'lime', size: 38, price: { text: formatNumber(cost.coins), icon: 'coin', inline: true } });
        btn.setEnabled(economy.canUpgrade(id));
        c.add(btn);
        c.add(this.add.text(cx, 150, `+${liveTunables().archers[id]?.upgradePoints ?? UPGRADE_POINTS.perUpgrade[def.rarity]} upgrade points`, bodyText(22, CSS.gold, 800)).setOrigin(0.5));
      }
      const inUse = profile.character === id;
      const sel = makeButton(this, cx, cost ? 205 : 90, cw, 84, inUse ? 'IN USE' : 'USE THIS ARCHER', () => {
        const r = economy.selectArcher(id);
        if (!r.ok) return toast(this, r.reason, CSS.danger);
        Sfx.click();
        m.close();
      }, { skin: 'primary', size: 28 });
      sel.setEnabled(!inUse);
      c.add(sel);
    } else {
      const cost = liveArcherCost(id);
      const routes: [string, 'coins' | 'gems', string][] = [[`${formatNumber(cost.coins)}`, 'coins', 'coin']];
      if (cost.gems !== null) routes.push([`${formatNumber(cost.gems)}`, 'gems', 'gem']);
      routes.forEach(([label, route, icon], k) => {
        const afford =
          route === 'coins' ? profile.coins >= cost.coins : profile.gems >= (cost.gems ?? Infinity);
        const bt = makeButton(this, cx, 70 + k * 100, cw, 84, 'UNLOCK', () => {
          const r = economy.unlock(id, route);
          if (!r.ok) return toast(this, r.reason, CSS.danger);
          Sfx.victory();
          economy.selectArcher(id);
          queueToast(this, `${def.name} unlocked!`, CSS.gold);
          m.close();
        }, { skin: route === 'gems' ? 'primary' : 'lime', size: 28, price: { text: label, icon, inline: true } });
        bt.setEnabled(afford);
        c.add(bt);
      });
    }
  }
}
