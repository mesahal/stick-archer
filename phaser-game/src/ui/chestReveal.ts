import Phaser from 'phaser';
import { GAME_H, GAME_W } from '../config';
import { Sfx } from '../audio/sfx';
import { economy, ChestContents } from '../economy';
import { ARCHERS, ArcherId, CHESTS, ChestTier, RARITIES, RARITY_STYLE } from '../economy/data';
import { formatNumber, profile } from '../state/save';
import { BLEED_X, BLEED_Y, screenEdges } from './view';
import { archerCardTexture, CARD_STRIP, coinStackTexture, rewardCardTexture, twinkleTexture } from './paint';
import { bodyText, CSS, gameLabel, plainLabel } from './theme';
import { buttonCase } from './textCase';
import { makeButton, trackOverlay } from './widgets';
import { chestImage, chestOpenTexture } from './chests';
import { gearArt, gearDef, GearItem } from './gear';

/** One thing that comes out of the chest, revealed on its own tap. */
type Reward =
  | { kind: 'coins'; n: number; bonus: boolean }
  | { kind: 'gems'; n: number }
  | { kind: 'card'; id: ArcherId; n: number }
  /** Bow or arrow uses (ECONOMY.md §8). */
  | { kind: 'gear'; g: GearItem; n: number };

/** Cards shown worst rarity first, so the best one is the last — and biggest — moment. */
export function rewardQueue(c: ChestContents): Reward[] {
  const out: Reward[] = [];
  if (c.coins > 0) out.push({ kind: 'coins', n: c.coins, bonus: false });
  if (c.gems > 0) out.push({ kind: 'gems', n: c.gems });
  for (const grant of [...(c.gear ? [c.gear] : []), ...(c.extraGear ?? [])]) {
    if (grant.n > 0) out.push({ kind: 'gear', g: grant.kind === 'bow' ? { kind: 'bow', id: grant.id } : { kind: 'arrow', id: grant.id }, n: grant.n });
  }
  const cards = (Object.entries(c.cards) as [ArcherId, number][])
    .filter(([, n]) => n > 0)
    .sort((a, b) => RARITIES.indexOf(ARCHERS[a[0]].rarity) - RARITIES.indexOf(ARCHERS[b[0]].rarity));
  for (const [id, n] of cards) out.push({ kind: 'card', id, n });
  if (c.overflowCoins > 0) out.push({ kind: 'coins', n: c.overflowCoins, bonus: true });
  return out;
}

const CARD_W = 260;
const CARD_H = 350;
/** The showcase band across the middle, where each reward sits once flipped. */
const BAND_Y = 430;
const CARD_X = GAME_W / 2 - 230;
const INFO_X = GAME_W / 2 - 40;
/** The opened chest rests low on the screen, its glow spilling up into the band. */
const CHEST_Y = 900;

const rarityOf = (r: Reward) => {
  if (r.kind === 'card') return ARCHERS[r.id].rarity;
  if (r.kind === 'gear') {
    const ra = gearDef(r.g).rarity;
    return ra === 'starter' ? 'common' : ra;
  }
  return 'common';
};
const gearCount = (g: GearItem) => (g.kind === 'bow' ? economy.bowCount(g.id) : economy.arrowCount(g.id));

/**
 * The chest-opening moment, full screen (Cricket League pack style): "Tap to open!", a burst of
 * light, then one reward per tap — a face-down card rises out of the chest, flips with a pulse ring
 * and sparkles, and lands in the showcase band with its total counting up. A summary grid ends it.
 * The economy has already paid out; this is presentation only, so closing early loses nothing.
 */
export function playChestReveal(scene: Phaser.Scene, tier: ChestTier, contents: ChestContents, onDone: () => void) {
  const queue = rewardQueue(contents);
  const edge = screenEdges(scene);
  const root = scene.add.container(0, 0).setDepth(150);
  const star = twinkleTexture(scene);

  // Totals before this chest, so the counters can run up to today's numbers.
  const coinsAll = contents.coins + contents.overflowCoins;
  let shownCoins = profile.coins - coinsAll;
  let shownGems = profile.gems - contents.gems;

  // ── Backdrop: deep royal blue, two drifting light beams, a soft top glow ──
  const bg = scene.add
    .rectangle(GAME_W / 2, GAME_H / 2, GAME_W + 2 * BLEED_X, GAME_H + 2 * BLEED_Y, 0x16288a, 1)
    .setInteractive();
  const topGlow = scene.add.image(GAME_W / 2, GAME_H * 0.55, 'glow').setDisplaySize(2200, 1500).setTint(0x3f6fe0).setAlpha(0.55);
  const beams = [0, 1].map((k) =>
    scene.add
      .rectangle(GAME_W * (0.3 + k * 0.42), GAME_H / 2, k ? 90 : 220, GAME_H * 2.4, 0xffffff, k ? 0.05 : 0.07)
      .setRotation(-0.5)
      .setBlendMode(Phaser.BlendModes.ADD),
  );
  beams.forEach((b, k) =>
    scene.tweens.add({ targets: b, x: b.x + 160, duration: 5200 + k * 1300, yoyo: true, repeat: -1, ease: 'Sine.InOut' }),
  );
  root.add([bg, topGlow, ...beams]);

  // Showcase band (hidden until the first reward).
  const band = scene.add.rectangle(GAME_W / 2, BAND_Y, GAME_W + 2 * BLEED_X, 420, 0x0b1650, 0.72).setAlpha(0);
  root.add(band);

  // Light pouring out of the chest's mouth once it's open.
  const mouthGlow = scene.add.image(GAME_W / 2, CHEST_Y - 120, 'glow').setDisplaySize(520, 420).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0);
  const chest = chestImage(scene, GAME_W / 2, 610, tier, 400);
  root.add([mouthGlow, chest]);
  const bob = scene.tweens.add({ targets: chest, y: chest.y - 16, duration: 1000, yoyo: true, repeat: -1, ease: 'Sine.InOut' });

  const hint = scene.add.text(GAME_W / 2, 300, 'Tap to open!', gameLabel(64)).setOrigin(0.5);
  scene.tweens.add({ targets: hint, scale: 1.06, duration: 650, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
  const title = scene.add.text(GAME_W / 2, edge.top + 70, `${buttonCase(CHESTS[tier].label)} chest`, gameLabel(44, CSS.goldTitle)).setOrigin(0.5);
  root.add([hint, title]);

  // Rewards-left counter, bottom right: a little fanned card stack with a number.
  const counter = scene.add.container(edge.right - 120, edge.bottom - 120);
  const cardShape = (dx: number, ang: number, fill: number) => {
    const g = scene.add.graphics({ x: dx, y: 0 }).setAngle(ang);
    g.fillStyle(0x0b1d4a, 0.6).fillRoundedRect(-44, -56 + 6, 88, 112, 12);
    g.fillStyle(fill, 1).fillRoundedRect(-44, -56, 88, 112, 12);
    g.lineStyle(4, 0xffffff, 1).strokeRoundedRect(-44, -56, 88, 112, 12);
    return g;
  };
  const countText = scene.add.text(6, -2, `${queue.length}`, gameLabel(58)).setOrigin(0.5).setStroke('#0b1d4a', 8);
  counter.add([cardShape(-16, -12, 0x5d97e8), cardShape(6, 0, 0x8cc2ff), countText]);
  root.add(counter);
  const setCount = (n: number) => {
    countText.setText(`${n}`);
    scene.tweens.add({ targets: counter, scale: { from: 1.25, to: 1 }, duration: 260, ease: 'Back.Out' });
  };

  const stage = scene.add.container(0, 0);
  root.add(stage);

  // ── Effects ──
  const sparkleBurst = (x: number, y: number, n: number, tint = 0xffffff, spread = 360) => {
    const p = scene.add.particles(x, y, star, {
      speed: { min: 120, max: spread },
      scale: { start: 0.9, end: 0 },
      alpha: { start: 1, end: 0 },
      rotate: { min: 0, max: 90 },
      lifespan: { min: 600, max: 1100 },
      tint,
      blendMode: Phaser.BlendModes.ADD,
      emitting: false,
    });
    root.add(p);
    p.explode(n);
    scene.time.delayedCall(1300, () => p.destroy());
  };
  /** Stars that keep twinkling around the card while it's on show. */
  const twinkleAround = (x: number, y: number, w: number, h: number, tint: number) => {
    const p = scene.add.particles(0, 0, star, {
      emitZone: { type: 'random', source: new Phaser.Geom.Rectangle(x - w / 2 - 70, y - h / 2 - 60, w + 140, h + 120) },
      scale: { values: [0, 0.55, 0], interpolation: 'linear' },
      speed: 6,
      lifespan: 900,
      frequency: 70,
      tint,
      blendMode: Phaser.BlendModes.ADD,
    } as Phaser.Types.GameObjects.Particles.ParticleEmitterConfig);
    stage.add(p);
    return p;
  };
  const pulseRing = (x: number, y: number, tint: number) => {
    const ring = scene.add.image(x, y, 'impact_ring').setTint(tint).setBlendMode(Phaser.BlendModes.ADD).setScale(1).setAlpha(0.9);
    stage.add(ring);
    scene.tweens.add({ targets: ring, scale: 9, alpha: 0, duration: 700, ease: 'Cubic.Out', onComplete: () => ring.destroy() });
  };
  const flash = (alpha: number) => {
    const f = scene.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W + 2 * BLEED_X, GAME_H + 2 * BLEED_Y, 0xffffff, alpha).setBlendMode(Phaser.BlendModes.ADD);
    root.add(f);
    scene.tweens.add({ targets: f, alpha: 0, duration: 380, onComplete: () => f.destroy() });
  };

  // ── Flow ──
  let phase: 'closed' | 'opening' | 'busy' | 'showing' | 'summary' | 'done' = 'closed';
  let index = -1;
  let showing: Phaser.GameObjects.GameObject[] = [];
  let ticking: Phaser.Tweens.Tween[] = [];

  const open = () => {
    phase = 'opening';
    hint.destroy();
    bob.stop();
    Sfx.release(0.6);
    // Shake, then settle low with light pouring out.
    scene.tweens.add({
      targets: chest,
      angle: { from: -7, to: 7 },
      duration: 70,
      yoyo: true,
      repeat: 5,
      onComplete: () => {
        chest.setAngle(0);
        // Lid flies open under the flash: swap to the opened art, keeping its own proportions.
        const openKey = chestOpenTexture(scene, tier);
        chest.setTexture(openKey);
        const openRatio = chest.height / chest.width;
        chest.setDisplaySize(400, 400 * openRatio);
        flash(0.55);
        Sfx.headshot();
        Sfx.vibrate(40);
        sparkleBurst(chest.x, chest.y - 40, 40, 0xbfe0ff, 520);
        scene.tweens.add({ targets: chest, y: CHEST_Y, displayWidth: 340, displayHeight: 340 * openRatio, duration: 420, ease: 'Back.Out' });
        scene.tweens.add({ targets: mouthGlow, alpha: 0.95, duration: 420 });
        scene.tweens.add({ targets: mouthGlow, scale: mouthGlow.scale * 1.12, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.InOut', delay: 420 });
        scene.time.delayedCall(460, next);
      },
    });
  };

  const clearShowing = () => {
    ticking.forEach((t) => t.stop());
    ticking = [];
    const old = showing;
    showing = [];
    old.forEach((o) => {
      if (o instanceof Phaser.GameObjects.Particles.ParticleEmitter) o.stop();
      scene.tweens.add({ targets: o, x: '-=260', alpha: 0, duration: 200, onComplete: () => o.destroy() });
    });
  };

  const next = () => {
    clearShowing();
    index++;
    if (index >= queue.length) return summary();
    phase = 'busy';
    reveal(queue[index]);
  };

  const reveal = (r: Reward) => {
    const rarity = rarityOf(r);
    const rs = RARITY_STYLE[rarity];
    const glowTint = (r.kind === 'card' || r.kind === 'gear') && rarity !== 'common' ? rs.color : 0x7fc0ff;
    const big = r.kind === 'card' && (rarity === 'epic' || rarity === 'legendary');
    scene.tweens.add({ targets: band, alpha: 1, duration: 200 });

    // Card glow sits behind the card and follows it.
    const cardGlow = scene.add.image(CARD_X, BAND_Y, 'glow').setDisplaySize(CARD_W * 3.2, CARD_H * 2.6).setTint(glowTint).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0);
    const card = scene.add.container(GAME_W / 2, CHEST_Y - 120);
    const back = scene.add.image(0, 0, rewardCardTexture(scene, CARD_W, CARD_H, true));
    card.add(back);
    card.setScale(0.25).setAngle(-10);
    stage.add([cardGlow, card]);
    showing.push(cardGlow, card);
    sparkleBurst(GAME_W / 2, CHEST_Y - 140, 18, 0xbfe0ff, 300);
    setCount(queue.length - index - 1);

    // Rise out of the chest into the band…
    scene.tweens.add({
      targets: card,
      x: CARD_X,
      y: BAND_Y,
      scale: 1,
      angle: 0,
      duration: 420,
      ease: 'Back.Out',
      onComplete: () => {
        // …then flip: squash to an edge, swap to the face, spring back.
        scene.tweens.add({
          targets: card,
          scaleX: 0,
          duration: big ? 220 : 120,
          ease: 'Quad.In',
          onComplete: () => {
            back.destroy();
            buildFace(card, r);
            flash(big ? 0.5 : 0.25);
            pulseRing(CARD_X, BAND_Y, glowTint);
            sparkleBurst(CARD_X, BAND_Y, big ? 46 : 24, glowTint === 0x7fc0ff ? 0xffffff : glowTint, big ? 620 : 420);
            if (big) Sfx.victory();
            else Sfx.point();
            scene.tweens.add({ targets: card, scaleX: 1, duration: 200, ease: 'Back.Out' });
            scene.tweens.add({ targets: cardGlow, alpha: 0.9, duration: 220 });
            // Bright rim hugging the card, like a light-box edge.
            const rim = scene.add.graphics({ x: CARD_X, y: BAND_Y }).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0);
            const rimTint = glowTint === 0x7fc0ff ? 0x6fb8ff : glowTint;
            [[34, 0.12], [22, 0.22], [12, 0.45], [5, 0.9]].forEach(([wd, al]) =>
              rim.lineStyle(wd, rimTint, al).strokeRoundedRect(-CARD_W / 2 - 4, -CARD_H / 2 - 4, CARD_W + 8, CARD_H + 8, 26));
            stage.addAt(rim, stage.getIndex(card));
            showing.push(rim);
            scene.tweens.add({ targets: rim, alpha: 1, duration: 220 });
            scene.tweens.add({ targets: rim, alpha: 0.7, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.InOut', delay: 220 });
            scene.tweens.add({ targets: cardGlow, scale: cardGlow.scale * 1.08, duration: 800, yoyo: true, repeat: -1, ease: 'Sine.InOut', delay: 220 });
            showing.push(twinkleAround(CARD_X, BAND_Y, CARD_W, CARD_H, glowTint === 0x7fc0ff ? 0xdff0ff : glowTint));
            showInfo(r);
            scene.time.delayedCall(320, () => {
              if (phase === 'busy') phase = 'showing';
            });
          },
        });
      },
    });
  };

  /** The card's face: coins / gems art on light blue, or the archer's own card. */
  const buildFace = (card: Phaser.GameObjects.Container, r: Reward) => {
    if (r.kind === 'card') {
      card.add(scene.add.image(0, 5, archerCardTexture(scene, r.id, CARD_W, CARD_H, false)));
      card.add(scene.add.text(0, CARD_H / 2 - CARD_STRIP / 2, ARCHERS[r.id].name, gameLabel(34)).setOrigin(0.5));
      return;
    }
    card.add(scene.add.image(0, 0, rewardCardTexture(scene, CARD_W, CARD_H, false)));
    if (r.kind === 'gear') {
      card.add(gearArt(scene, r.g, 0, 0, r.g.kind === 'arrow' ? 115 : 190));
      return;
    }
    const icon = r.kind === 'coins' ? scene.add.image(0, 10, coinStackTexture(scene)).fitSize(190) : scene.add.image(0, 10, 'gem').fitSize(150);
    card.add(icon);
  };

  /** Right of the card: what it is, how many, and the total it just went into. */
  const showInfo = (r: Reward) => {
    const items: Phaser.GameObjects.GameObject[] = [];
    const amount = scene.add.text(CARD_X, BAND_Y + CARD_H / 2 + 46, `x${formatNumber(r.n)}`, gameLabel(60)).setOrigin(0.5);
    items.push(amount);
    const nameY = BAND_Y - 120;
    if (r.kind === 'card') {
      const def = ARCHERS[r.id];
      const rs = RARITY_STYLE[def.rarity];
      items.push(scene.add.text(INFO_X, nameY, def.name.toUpperCase(), gameLabel(60)).setOrigin(0, 0.5));
      items.push(scene.add.text(INFO_X, nameY + 56, rs.label, gameLabel(32, rs.css)).setOrigin(0, 0.5));
      // Progress toward unlocking / the next level, filling up by the cards just won.
      const a = economy.archer(r.id);
      const cost = economy.upgradeCost(r.id);
      const need = !a.owned ? 0 : cost ? cost.cards : 0;
      const lbl = !a.owned ? 'Unlock with coins' : need ? 'Cards to upgrade:' : 'Max level';
      items.push(scene.add.text(INFO_X, BAND_Y + 20, lbl, plainLabel(34)).setOrigin(0, 0.5));
      if (need) {
        const barW = 460;
        const barY = BAND_Y + 84;
        const track = scene.add.graphics();
        track.fillStyle(0x060d33, 0.9).fillRoundedRect(INFO_X, barY - 22, barW, 44, 22);
        const fill = scene.add.graphics();
        const txt = scene.add.text(INFO_X + barW / 2, barY, '', gameLabel(28)).setOrigin(0.5);
        const draw = (v: number) => {
          const k = Math.min(1, v / need);
          fill.clear();
          fill.fillStyle(k >= 1 ? 0x5bd980 : 0xffd933, 1).fillRoundedRect(INFO_X + 4, barY - 18, Math.max(36, (barW - 8) * k), 36, 18);
          txt.setText(`${Math.round(v)}/${need}`);
        };
        const start = Math.max(0, a.cards - r.n);
        draw(start);
        items.push(track, fill, txt);
        ticking.push(scene.tweens.addCounter({ from: start, to: Math.max(start, a.cards), duration: 700, delay: 150, ease: 'Cubic.Out', onUpdate: (t) => fill.active && draw(t.getValue() ?? 0) }));
      }
    } else if (r.kind === 'gear') {
      const def = gearDef(r.g);
      const rs = RARITY_STYLE[rarityOf(r)];
      items.push(scene.add.text(INFO_X, nameY, def.name, gameLabel(60)).setOrigin(0, 0.5));
      items.push(scene.add.text(INFO_X, nameY + 56, def.rarity === 'common' ? 'COMMON' : rs.label, gameLabel(32, rs.css)).setOrigin(0, 0.5));
      items.push(scene.add.text(INFO_X, BAND_Y + 20, 'Matches left:', plainLabel(34)).setOrigin(0, 0.5));
      items.push(scene.add.text(INFO_X, BAND_Y + 84, formatNumber(gearCount(r.g)), gameLabel(48, CSS.gold)).setOrigin(0, 0.5));
    } else {
      const coins = r.kind === 'coins';
      items.push(scene.add.text(INFO_X, nameY, coins ? (r.bonus ? 'BONUS COINS' : 'COINS') : 'GEMS', gameLabel(60)).setOrigin(0, 0.5));
      if (coins && r.bonus) items.push(scene.add.text(INFO_X, nameY + 52, 'For cards on maxed archers', bodyText(24, CSS.secondary)).setOrigin(0, 0.5));
      items.push(scene.add.text(INFO_X, BAND_Y + 10, coins ? 'Your coins:' : 'Your gems:', plainLabel(36)).setOrigin(0, 0.5));
      // Total pill with the icon, counting up as coins fly in from the chest.
      const pillY = BAND_Y + 80;
      const pill = scene.add.graphics();
      pill.fillStyle(0x060d33, 0.85).fillRoundedRect(INFO_X, pillY - 30, 380, 60, 30);
      const iconKey = coins ? 'coin' : 'gem';
      const icon = scene.add.image(INFO_X + 12, pillY, iconKey).fitSize(72);
      const iconScale = icon.scale;
      const from = coins ? shownCoins : shownGems;
      const to = from + r.n;
      if (coins) shownCoins = to;
      else shownGems = to;
      const total = scene.add.text(INFO_X + 360, pillY, formatNumber(from), gameLabel(38)).setOrigin(1, 0.5);
      items.push(pill, icon, total);
      const flyN = Math.min(10, 3 + Math.round(Math.log10(Math.max(10, r.n)) * 2));
      for (let k = 0; k < flyN; k++) {
        const c = scene.add.image(GAME_W / 2 + Phaser.Math.Between(-60, 60), CHEST_Y - 120, iconKey).fitSize(64);
        stage.add(c);
        const arc = Phaser.Math.Between(-180, 60);
        const sx = c.x;
        const sy = c.y;
        scene.tweens.addCounter({
          from: 0,
          to: 1,
          delay: 120 + k * 70,
          duration: 520,
          ease: 'Quad.In',
          onUpdate: (t) => {
            const v = t.getValue() ?? 0;
            c.setPosition(Phaser.Math.Linear(sx, icon.x, v), Phaser.Math.Linear(sy, icon.y, v) + Math.sin(v * Math.PI) * arc);
          },
          onComplete: () => {
            c.destroy();
            if (!icon.active) return;
            scene.tweens.add({ targets: icon, scale: { from: iconScale * 1.3, to: iconScale }, duration: 140 });
            if (k % 2 === 0) Sfx.coins();
          },
        });
      }
      ticking.push(
        scene.tweens.addCounter({
          from,
          to,
          delay: 400,
          duration: 300 + flyN * 70,
          ease: 'Cubic.Out',
          onUpdate: (t) => total.active && total.setText(formatNumber(Math.round(t.getValue() ?? to))),
          onStop: () => total.active && total.setText(formatNumber(to)),
        }),
      );
    }
    items.forEach((o, k) => {
      const it = o as unknown as Phaser.GameObjects.Components.Alpha & Phaser.GameObjects.Components.Transform;
      it.setAlpha(0);
      const x0 = it.x;
      it.x = x0 + 60;
      scene.tweens.add({ targets: it, alpha: 1, x: x0, duration: 220, delay: k * 40, ease: 'Cubic.Out' });
    });
    stage.add(items);
    showing.push(...items);
  };

  const summary = () => {
    phase = 'summary';
    Sfx.coins();
    scene.tweens.add({ targets: [band, chest, mouthGlow, counter], alpha: 0, duration: 260 });
    const w = 200;
    const h = 270;
    // With 20 archers a big chest can hold a dozen or more different rewards: shrink the cards so every row fits.
    const crowded = queue.length > 12;
    const k0 = crowded ? 0.68 : 1;
    const perRow = Math.max(1, Math.min(queue.length, crowded ? 8 : 6));
    const rows = Math.max(1, Math.ceil(queue.length / perRow));
    const gap = 30;
    const midY = 500;
    const topY = midY - ((rows - 1) / 2) * (h + 40) * k0 - (h * k0) / 2;
    stage.add(scene.add.text(GAME_W / 2, Math.max(edge.top + 60, topY - 80), 'You got:', gameLabel(64)).setOrigin(0.5));
    queue.forEach((r, k) => {
      const row = Math.floor(k / perRow);
      const inRow = Math.min(perRow, queue.length - row * perRow);
      const x = GAME_W / 2 + ((k % perRow) - (inRow - 1) / 2) * (w + gap) * k0;
      const y = midY + (row - (rows - 1) / 2) * (h + 40) * k0;
      const c = scene.add.container(x, y);
      if (r.kind === 'card') {
        c.add(scene.add.image(0, 5, archerCardTexture(scene, r.id, w, h, false)));
        c.add(scene.add.text(0, h / 2 - CARD_STRIP / 2 - 14, ARCHERS[r.id].name, gameLabel(26)).setOrigin(0.5));
        c.add(scene.add.text(0, h / 2 - CARD_STRIP / 2 + 20, `x${r.n}`, gameLabel(28, RARITY_STYLE[ARCHERS[r.id].rarity].css)).setOrigin(0.5));
      } else if (r.kind === 'gear') {
        c.add(scene.add.image(0, 0, rewardCardTexture(scene, w, h, false)));
        c.add(scene.add.text(0, -h / 2 + 30, gearDef(r.g).name.replace(/ (BOW|ARROW)$/, ''), gameLabel(24)).setOrigin(0.5).setStroke('#1f4fc0', 6));
        c.add(gearArt(scene, r.g, 0, 0, r.g.kind === 'arrow' ? 90 : 120));
        c.add(scene.add.text(0, h / 2 - 34, `x${r.n}`, gameLabel(34)).setOrigin(0.5).setStroke('#1f4fc0', 6));
      } else {
        c.add(scene.add.image(0, 0, rewardCardTexture(scene, w, h, false)));
        c.add(scene.add.text(0, -h / 2 + 30, r.kind === 'coins' ? (r.bonus ? 'BONUS' : 'COINS') : 'GEMS', gameLabel(26)).setOrigin(0.5).setStroke('#1f4fc0', 6));
        c.add(scene.add.image(0, 0, r.kind === 'coins' ? coinStackTexture(scene) : 'gem').fitSize(r.kind === 'coins' ? 140 : 110));
        c.add(scene.add.text(0, h / 2 - 34, formatNumber(r.n), gameLabel(34)).setOrigin(0.5).setStroke('#1f4fc0', 6));
      }
      c.setScale(0).setAngle(-8);
      stage.add(c);
      scene.tweens.add({ targets: c, scale: k0, angle: 0, duration: 320, delay: 120 + k * 90, ease: 'Back.Out' });
    });
    const btn = makeButton(scene, GAME_W / 2, Math.min(edge.bottom - 110, 960), 380, 110, 'Continue', finish, { skin: 'primary', size: 40, shine: true });
    btn.setAlpha(0);
    stage.add(btn);
    scene.tweens.add({ targets: btn, alpha: 1, duration: 200, delay: 200 + queue.length * 90 });
  };

  let untrack = () => {};
  const finish = () => {
    if (phase === 'done') return;
    phase = 'done';
    untrack();
    scene.tweens.add({
      targets: root,
      alpha: 0,
      duration: 200,
      onComplete: () => {
        root.destroy();
        onDone();
      },
    });
  };
  untrack = trackOverlay(scene, finish);

  bg.on('pointerup', () => {
    if (phase === 'closed') open();
    else if (phase === 'showing') next();
  });

  // Fade in.
  root.setAlpha(0);
  scene.tweens.add({ targets: root, alpha: 1, duration: 180 });
  chest.setScale(chest.scale * 0.6);
  scene.tweens.add({ targets: chest, scale: chest.scale / 0.6, duration: 380, ease: 'Back.Out' });
}
