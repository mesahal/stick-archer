import Phaser from 'phaser';
import { Difficulty, GAME_W } from '../config';
import { Sfx } from '../audio/sfx';
import { economy } from '../economy';
import { ADS } from '../economy/ads';
import { ARCHERS, CHEST_SLOTS } from '../economy/data';
import { ads } from '../native/ads';
import { canClaim, commitProfile, hasClaimableChest, profile } from '../state/save';
import { featureOn } from '../state/features';
import { drawChestSlot, showOdds, SLOT_H, SLOT_W } from '../ui/chests';
import { openDailyRewards } from '../ui/modals';
import { addPanel, coinStackTexture } from '../ui/paint';
import { buildShell, goTo } from '../ui/shell';
import { bodyText, COLORS, CSS, gameLabel, plainLabel } from '../ui/theme';
import { pinToEdge, screenEdges } from '../ui/view';
import { makeButton, makeModal, toast } from '../ui/widgets';
import type { GameSceneData } from './GameScene';

let dailyShownThisSession = false;

/** HOME: your archer behind PLAY (→ tour picker), Practice and Challenges under the profile tile, and the chest bar (docs/ECONOMY.md). */
export class MenuScene extends Phaser.Scene {
  constructor() {
    super('Menu');
  }

  create() {
    economy.ensureDaily();
    buildShell(this, 'Menu');

    const edge = screenEdges(this);
    const daily = makeButton(this, edge.right - 200, 156, 300, 72, 'FREE COINS', () => openDailyRewards(this), { skin: 'gold', size: 28, icon: coinStackTexture(this), iconScale: 1.45, shine: true });
    pinToEdge(this, 'right', daily);
    pinToEdge(this, 'top', daily);
    // One count for what can be collected right now: the hourly coins, and the next ad-ladder row.
    const { step } = economy.ladderState();
    const ladderNext = step < ADS.ladderRows && ads.available() && economy.adOffer('ladder', String(step + 1)).ok;
    const freeReady = (canClaim() ? 1 : 0) + (ladderNext ? 1 : 0);
    if (freeReady > 0) {
      const dot = this.add.circle(edge.right - 200 + 136, 156 - 30, 18, COLORS.danger).setStrokeStyle(3, 0xffffff).setDepth(42);
      const num = this.add.text(dot.x, dot.y - 1, String(freeReady), gameLabel(20)).setOrigin(0.5).setDepth(43);
      this.tweens.add({ targets: [dot, num], scale: 1.2, duration: 500, yoyo: true, repeat: -1 });
      pinToEdge(this, 'right', dot, num);
      pinToEdge(this, 'top', dot, num);
    }
    // The title sits in the header row, so it moves up with it on screens narrower than 16:9.
    pinToEdge(this, 'top', this.add.text(GAME_W / 2, 92, 'STICK ARCHER', gameLabel(92, CSS.goldTitle)).setOrigin(0.5));

    this.drawHero();
    this.drawPlayCard();
    this.drawChests();

    this.input.keyboard?.on('keydown-ENTER', () => this.playOnline());

    if (this.registry.get('abandonedLoss')) {
      this.registry.set('abandonedLoss', false);
      this.time.delayedCall(600, () => toast(this, 'Your last online match was left unfinished — counted as a loss'));
    }
    if (!dailyShownThisSession && hasClaimableChest()) {
      dailyShownThisSession = true;
      this.time.delayedCall(450, () => openDailyRewards(this));
    }
  }

  // ── your archer, big and standing on the arena floor, behind PLAY ─────────
  private drawHero() {
    const def = ARCHERS[profile.character];
    const x = GAME_W / 2;
    // Feet sit on the floor below the horizon; PLAY (drawn after) covers the legs.
    const feet = 860;
    const scale = 1.45;
    const glow = this.add.image(x, feet - 330, 'glow').setDisplaySize(820, 820).setAlpha(0.35).setTint(0x9fd0ff);
    this.tweens.add({ targets: glow, alpha: 0.5, duration: 1600, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    this.add.ellipse(x, feet - 4, 400, 50, 0x000000, 0.35);
    const hero = this.add.image(x, feet, `${def.art}_idle`).setOrigin(0.52, 0.9375).setScale(scale);
    if (def.tint !== null) hero.setTint(def.tint);
    this.tweens.add({ targets: hero, scaleY: scale * 1.015, duration: 1300, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    // Tapping your archer (above PLAY) opens the roster.
    const hit = this.add.rectangle(x, 440, 420, 400, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    hit.on('pointerup', () => goTo(this, 'Archers'));
  }

  /** One big PLAY in front of your archer (tours are picked on the next screen); Practice
   *  sits just below the profile tile, in the left column, with Challenges under it. */
  private drawPlayCard() {
    makeButton(this, GAME_W / 2, 704, 520, 132, 'PLAY', () => this.playOnline(), { skin: 'lime', size: 64, icon: 'play', shine: true });
    const practice = makeButton(this, screenEdges(this).left + 169, 196, 310, 80, 'PRACTICE', () => this.openPractice(), { skin: 'primary', size: 30, icon: 'target' }).setDepth(40);
    pinToEdge(this, 'left', practice);
    pinToEdge(this, 'top', practice);
    // Laid out from the 16:9 spot, not practice.x: that's already pinned to the edge, and drawEntries() pins again.
    this.drawEntries(screenEdges(this).left + 169);
  }

  /**
   * Challenges, Spin & Win and Target Smash each get their own shape and spot (like Cricket League's
   * HOME): a wide banner with a progress bar, a round gold wheel and a red diamond, staggered
   * down the left column instead of three identical tiles.
   */
  private drawEntries(colX: number) {
    const entry = (x: number, y: number, count: number, go: () => void, hit: { w: number; h: number }, k = 1) => {
      const c = this.add.container(x, y).setDepth(40).setScale(k);
      const zone = this.add.rectangle(0, 0, hit.w, hit.h, 0xffffff, 0.001);
      c.add(zone);
      zone.setInteractive({ useHandCursor: true });
      zone.on('pointerdown', () => this.tweens.add({ targets: c, scale: k * 0.93, duration: 60 }));
      zone.on('pointerout', () => this.tweens.add({ targets: c, scale: k, duration: 80 }));
      zone.on('pointerup', () => {
        this.tweens.add({ targets: c, scale: k, duration: 90 });
        Sfx.click();
        go();
      });
      const badge = (bx: number, by: number) => {
        if (count <= 0) return;
        const dot = this.add.circle(bx, by, 18, COLORS.danger).setStrokeStyle(3, 0xffffff);
        c.add([dot, this.add.text(bx, by - 1, String(count), gameLabel(20)).setOrigin(0.5)]);
      };
      pinToEdge(this, 'left', c);
      pinToEdge(this, 'top', c);
      return { c, badge };
    };
    const caption = (c: Phaser.GameObjects.Container, y: number, label: string, w: number) => {
      c.add(addPanel(this, 0, y, w, 42, { top: '#1b2a63', bottom: '#111c47', radius: 20, border: 3, borderColor: 'rgba(255,255,255,0.85)', shadow: false }));
      const t = this.add.text(0, y, label, gameLabel(22)).setOrigin(0.5);
      if (t.width > w - 20) t.setScale((w - 20) / t.width);
      c.add(t);
    };

    // Each of the three is hidden when the owner switches it off (config/features).
    // CHALLENGES: a blue banner as wide as PRACTICE and lined up under it, the trophy at its left end, a bar of today's progress.
if (featureOn('challenges')) {
    const ch = profile.eco.daily.challenges;
    const frac = ch.length ? ch.reduce((sum, x) => sum + Math.min(1, x.progress / Math.max(1, economy.challengeDef(x.id).target)), 0) / ch.length : 0;
    const chal = entry(colX, 322, economy.pendingCounts().challenges, () => goTo(this, 'Challenges'), { w: 310, h: 92 });
    chal.c.add(addPanel(this, 0, 0, 310, 92, { top: '#2f7de1', bottom: '#1b4fa8', radius: 22, border: 4, borderColor: '#ffffff' }));
    chal.c.add(this.add.image(-112, -4, 'trophy').fitSize(66));
    const title = this.add.text(36, -20, 'CHALLENGES', gameLabel(26)).setOrigin(0.5);
    if (title.width > 190) title.setScale(190 / title.width);
    chal.c.add(title);
    chal.c.add(this.add.rectangle(-52, 14, 176, 18, 0x0e1a44).setOrigin(0, 0.5).setStrokeStyle(2, 0xffffff, 0.5));
    if (frac > 0) chal.c.add(this.add.rectangle(-51, 14, Math.max(8, 174 * frac), 14, COLORS.gold).setOrigin(0, 0.5));
    chal.badge(138, -42);
    }

    // Below it, smaller and stacked: SPIN & WIN as a half wheel, then TARGET SMASH as a red diamond under it.
    const K = 0.8;
if (featureOn('spinWin')) {
    const spin = entry(colX - 76, 425, economy.spinReady ? 1 : 0, () => goTo(this, 'Spin'), { w: 190, h: 140 }, K);
    // A half wheel: the top half of a coloured wheel on a flat base, a hub on the base line.
    const R = 72;
    const base = 56;
    const half = (g: Phaser.GameObjects.Graphics, r: number, color: number, alpha = 1) => {
      g.fillStyle(color, alpha).beginPath().slice(0, 0, r, Math.PI, Math.PI * 2, false).closePath().fillPath();
    };
    const wheel = this.add.graphics().setPosition(0, base);
    const shadow = this.add.graphics().setPosition(0, base + 6);
    half(shadow, R + 2, 0x000000, 0.35);
    half(wheel, R, COLORS.gold);
    const wedges = [0x7b3fe0, 0x2a8cf2, 0xffd933, 0x33b859, 0xe5343c];
    wedges.forEach((col, i) => {
      wheel.fillStyle(col).beginPath().slice(0, 0, R - 12, Math.PI + (i * Math.PI) / wedges.length, Math.PI + ((i + 1) * Math.PI) / wedges.length, false).closePath().fillPath();
    });
    wheel.lineStyle(2, 0xffffff, 0.7);
    for (let i = 0; i <= wedges.length; i++) {
      const ang = Math.PI + (i * Math.PI) / wedges.length;
      wheel.lineBetween(0, 0, Math.cos(ang) * (R - 12), Math.sin(ang) * (R - 12));
    }
    wheel.lineStyle(5, COLORS.goldDark).beginPath().arc(0, 0, R, Math.PI, Math.PI * 2, false).strokePath();
    wheel.fillStyle(0xffffff).fillCircle(0, 0, 13).lineStyle(3, COLORS.goldDark).strokeCircle(0, 0, 13);
    spin.c.add([shadow, wheel]);
    caption(spin.c, 90, 'SPIN & WIN', 190);
    spin.badge(52, 8);
    }

if (featureOn('targetSmash')) {
    const smash = entry(colX - 76, 610, economy.smashState === 'ready' ? 1 : 0, () => goTo(this, 'Smash'), { w: 190, h: 190 }, K);
    smash.c.add(this.add.rectangle(0, 6, 104, 104, 0x000000, 0.35).setAngle(45));
    smash.c.add(this.add.rectangle(0, 0, 100, 100, 0xe5343c).setAngle(45).setStrokeStyle(6, 0xffffff));
    smash.c.add(this.add.rectangle(0, 0, 76, 76, 0x9c1d24).setAngle(45));
    smash.c.add(this.add.image(0, 0, 'target').fitSize(72));
    caption(smash.c, 100, 'TARGET SMASH', 190);
    smash.badge(46, -46);
    }
  }

  /** Practice vs the computer in the current tour's arena — training only, no rewards (ECONOMY.md §7). */
  private openPractice() {
    const m = makeModal(this, 760, 460, 'PRACTICE');
    const c = m.content;
    const y = m.headerY + 110;
    c.add(this.add.text(0, y, `vs the computer in ${economy.tour.name}  ·  training only, no rewards`, bodyText(22, CSS.secondary, 800)).setOrigin(0.5));
    const ids: Difficulty[] = ['easy', 'normal', 'hard'];
    ids.forEach((d, i) => {
      c.add(makeButton(this, -220 + i * 220, y + 110, 200, 90, d.toUpperCase(), () => {
        m.close();
        this.practice(d);
      }, { skin: d === profile.difficulty ? 'gold' : 'primary', size: 30 }));
    });
  }

  // ── chests: a 2×2 grid of portrait cards under FREE COINS on the right ────
  private drawChests() {
    const cx = screenEdges(this).right - 200;
    const gapX = 14;
    const rowTop = [252, 252 + SLOT_H + 54];
    for (let i = 0; i < CHEST_SLOTS; i++) {
      const x = cx + (i % 2 === 0 ? -1 : 1) * (SLOT_W + gapX) / 2;
      const y = rowTop[Math.floor(i / 2)]! + SLOT_H / 2;
      pinToEdge(this, 'right', drawChestSlot(this, x, y, i, () => this.scene.restart()));
    }
    const odds = this.add.text(cx + SLOT_W + gapX / 2, rowTop[1]! + SLOT_H + 26, 'odds', plainLabel(22, CSS.tertiary)).setOrigin(1, 0.5);
    odds.setInteractive({ useHandCursor: true }).on('pointerup', () => showOdds(this));
    pinToEdge(this, 'right', odds);
  }

  private playOnline() {
    goTo(this, 'Tours');
  }

  private practice(d: Difficulty) {
    profile.difficulty = d;
    commitProfile();
    const data: GameSceneData = { mode: 'cpu', difficulty: d, character: profile.character, tour: economy.tourIndex };
    goTo(this, 'Game', data);
  }
}
