import Phaser from 'phaser';
import { Sfx } from '../audio/sfx';
import { economy, ChestContents } from '../economy';
import { liveTunables } from '../economy/tunables';
import { CHEST_GEAR, CHEST_ODDS_FLAWLESS, CHEST_PLATE, CHEST_ODDS_WIN, CHEST_PACK_ODDS, CHEST_TIERS, ChestTier, CHESTS, RARITIES, RARITY_STYLE } from '../economy/data';
import { formatCountdown, profile } from '../state/save';
import { bodyText, CSS, gameLabel, INSET, PANEL, plainLabel } from './theme';
import { buttonCase } from './textCase';
import { addPanel, tierChestTexture } from './paint';
import { makeButton, makeModal, toast } from './widgets';
import { playChestReveal } from './chestReveal';
import { addShine } from './shine';
import { watchAd } from './watchAd';

/**
 * Chest art: two painted chests recoloured per tier (gold / platinum / epic). Silver ('basic') has
 * its own painted art — a recolour of the wooden chest never read as metal.
 */
function chestKey(scene: Phaser.Scene, tier: ChestTier, open: boolean) {
  if (tier === 'basic' && scene.textures.exists(open ? 'chest_silver_open' : 'chest_silver')) return open ? 'chest_silver_open' : 'chest_silver';
  const big = tier === 'gold' || tier === 'epic';
  const base = `${big ? 'chest_mega' : 'chest_hourly'}${open ? '_open' : ''}`;
  return tierChestTexture(scene, base, tier, CHESTS[tier].color);
}

export function chestImage(scene: Phaser.Scene, x: number, y: number, tier: ChestTier, w: number) {
  return scene.add.image(x, y, chestKey(scene, tier, false)).setDisplaySize(w, w * 0.86);
}

/** The same tier chest with its lid thrown open, for the reveal (same recolour as the closed art). */
export function chestOpenTexture(scene: Phaser.Scene, tier: ChestTier) {
  return chestKey(scene, tier, true);
}

/** A chest open waiting on the server — a second tap mustn't send another. */
let opening = false;

/** Tapping a chest slot: open it when ready, otherwise the chest info popup (Unlock, then wait or watch an ad). */
export function onChestSlot(scene: Phaser.Scene, i: number, refresh: () => void) {
  const state = economy.chestState(i);
  if (state === 'empty') {
    toast(scene, 'Win a duel to earn a chest');
    return;
  }
  if (state === 'ready') {
    if (opening) return;
    opening = true;
    const tier = profile.eco.chests[i]!.tier; // read before opening empties the slot
    void economy.openChest(i).then((r) => {
      opening = false;
      if (!scene.sys.isActive()) return;
      if (r.ok) showChestReveal(scene, tier, r.contents, refresh);
      else toast(scene, r.reason, CSS.danger);
    });
    return;
  }
  Sfx.click();
  chestInfo(scene, i, refresh);
}

/** "15m" / "3h" — a chest's full unlock time. */
const unlockTime = (minutes: number) => (minutes >= 60 ? `${Math.round((minutes / 60) * 10) / 10}h` : `${minutes}m`);

/** A small fanned pair of cards, for "x8 Cards". */
function cardsIcon(scene: Phaser.Scene, x: number, y: number, h: number) {
  const g = scene.add.graphics({ x, y });
  const w = h * 0.7;
  const card = (angle: number, dx: number, fill: number) => {
    const c = Math.cos(angle);
    const sn = Math.sin(angle);
    const pts = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([px, py]) => new Phaser.Math.Vector2(dx + px * c - py * sn, px * sn + py * c));
    g.fillStyle(fill, 1).fillPoints(pts, true);
    g.lineStyle(3, 0xffffff, 1).strokePoints(pts, true);
  };
  card(-0.22, -w * 0.18, 0x7fb6e8);
  card(0.12, w * 0.18, 0xa9d4ff);
  return g;
}

/**
 * Chest info popup (tap a chest that isn't ready): the chest sits over the top edge, then what's
 * inside, the best rarity it can hold, and one big action — Unlock, or Open now for gems.
 */
function chestInfo(scene: Phaser.Scene, i: number, refresh: () => void) {
  const slot = profile.eco.chests[i]!;
  const def = { ...CHESTS[slot.tier], ...liveTunables().chests[slot.tier] };
  const W = 900;
  const H = 680;
  // Refresh the home screen on close — unless we're handing over to the reveal, which refreshes
  // when it closes (a refresh now would wipe the reveal that just opened).
  const m = makeModal(scene, W, H, '', () => refresh(), 100, true);
  const c = m.content;
  const top = -H / 2;

  // Chest over the top edge, bobbing gently.
  const chest = chestImage(scene, 0, top - 10, slot.tier, 300);
  c.addAt(chest, 1);
  scene.tweens.add({ targets: chest, y: chest.y - 10, duration: 1100, yoyo: true, repeat: -1, ease: 'Sine.InOut' });

  c.add(scene.add.text(0, top + 170, `${buttonCase(def.label)} chest`, gameLabel(52)).setOrigin(0.5));

  // Contains: cards · coins · gems
  const rowW = W - 100;
  const row1Y = top + 280;
  c.add(addPanel(scene, 0, row1Y, rowW, 100, INSET));
  c.add(scene.add.text(-rowW / 2 + 32, row1Y, 'Contains:', plainLabel(30)).setOrigin(0, 0.5));
  const items: { icon: (x: number) => Phaser.GameObjects.GameObject; n: string }[] = [
    { icon: (x) => cardsIcon(scene, x, row1Y, 46), n: `x${def.cards} Cards` },
    { icon: (x) => scene.add.image(x, row1Y, 'coin').fitSize(44), n: `x${Math.round(def.coins * slot.mult).toLocaleString()}` },
  ];
  if (def.gems) items.push({ icon: (x) => scene.add.image(x, row1Y, 'gem').fitSize(44), n: def.gemsMax && def.gemsMax > def.gems ? `x${def.gems}–${def.gemsMax}` : `x${def.gems}` });
  // Bows and arrows (ECONOMY.md §8): Basic has none; the others hold the guaranteed items (+ more by chance).
  const gearRows = CHEST_GEAR[slot.tier];
  if (gearRows.length) items.push({ icon: (x) => scene.add.image(x, row1Y, 'bow').fitSize(44), n: 'Gear' });
  const size = items.length > 3 ? 24 : 30;
  let x = -rowW / 2 + (items.length > 3 ? 235 : 260);
  items.forEach((it) => {
    c.add(it.icon(x));
    const t = scene.add.text(x + 28, row1Y, it.n, plainLabel(size)).setOrigin(0, 0.5);
    c.add(t);
    x += 28 + t.width + (items.length > 3 ? 30 : 48);
  });

  // Best rarity it can hold, in that rarity's colour.
  const row2Y = row1Y + 116;
  c.add(addPanel(scene, 0, row2Y, rowW, 92, INSET));
  const odds = CHEST_PACK_ODDS[slot.tier];
  const held = RARITIES.filter((r) => odds.guaranteed[r] || odds.chance[r]);
  const best = held[held.length - 1];
  const parts: [string, string][] =
    held.length > 1 ? [['Chance to find ', CSS.white], [buttonCase(RARITY_STYLE[best].label), RARITY_STYLE[best].css], [' cards!', CSS.white]] : [['All ', CSS.white], [buttonCase(RARITY_STYLE[best].label), RARITY_STYLE[best].css], [' cards', CSS.white]];
  let px = -rowW / 2 + 32;
  parts.forEach(([txt, col]) => {
    const t = scene.add.text(px, row2Y, txt, plainLabel(30, col)).setOrigin(0, 0.5);
    c.add(t);
    px += t.width;
  });

  // The action, and the line under it.
  const btnY = row2Y + 140;
  const noteY = btnY + 88;
  const state = economy.chestState(i);
  const canStart = state === 'waiting' && profile.eco.chests.every((_, j) => j === i || economy.chestState(j) !== 'unlocking');
  const note = scene.add.text(0, noteY, '', plainLabel(26, CSS.secondary)).setOrigin(0.5);
  c.add(note);
  if (canStart) {
    c.add(makeButton(scene, 0, btnY, 380, 110, 'UNLOCK', () => {
      const r = economy.startChest(i);
      if (!r.ok) return toast(scene, r.reason, CSS.danger);
      Sfx.click();
      m.close();
    }, { skin: 'lime', size: 40 }));
    note.setText(`Unlocking takes: ${unlockTime(liveTunables().chestMinutes[slot.tier])}`);
  } else {
    // No gem skip (halal rule 2). The one free skip a day comes from a rewarded ad (ECONOMY.md §11.3).
    const offer = state === 'unlocking' ? economy.adOffer('skip', String(i)) : null;
    const speed = makeButton(scene, 0, btnY, 380, 110, !offer || offer.ok ? 'WATCH AD' : 'NO ADS LEFT', () => {
      void watchAd(scene, 'skip', String(i)).then((r) => {
        if (r.ok) m.close();
      });
    }, { skin: 'primary', size: 34 });
    speed.setEnabled(!!offer?.ok);
    c.add(speed);
    const tick = () =>
      note.setText(state === 'waiting' ? 'Another chest is unlocking — this one waits its turn' : `Opens in ${formatCountdown(economy.chestRemainingMs(i))}`);
    tick();
    const ev = scene.time.addEvent({ delay: 1000, loop: true, callback: tick });
    m.root.once(Phaser.GameObjects.Events.DESTROY, () => ev.remove());
  }

  // "?" → published odds.
  const q = scene.add.container(rowW / 2 - 24, noteY);
  q.add(scene.add.circle(0, 0, 24).setStrokeStyle(4, 0xffffff));
  q.add(scene.add.text(0, 1, '?', gameLabel(30)).setOrigin(0.5));
  q.setSize(56, 56).setInteractive({ useHandCursor: true }).on('pointerup', () => {
    Sfx.click();
    showOdds(scene);
  });
  c.add(q);
}

/** The opening moment — the full-screen staged reveal (ui/chestReveal.ts). */
export function showChestReveal(scene: Phaser.Scene, tier: ChestTier, contents: ChestContents, onDone: () => void) {
  playChestReveal(scene, tier, contents, onDone);
}

/** Published odds (ECONOMY.md §8, §17). */
export function showOdds(scene: Phaser.Scene) {
  const m = makeModal(scene, 1300, 860, 'CHEST ODDS', undefined, 160);
  const c = m.content;
  const pct = (v: number) => `${Math.round(v * 1000) / 10}%`;
  c.add(scene.add.text(-560, -250, 'Chest you get for a win', gameLabel(30, CSS.gold)).setOrigin(0, 0.5));
  CHEST_TIERS.forEach((t, k) => {
    const x = -560 + k * 285;
    c.add(chestImage(scene, x + 40, -170, t, 70));
    c.add(scene.add.text(x + 90, -186, CHESTS[t].label, plainLabel(26)).setOrigin(0, 0.5));
    c.add(scene.add.text(x + 90, -154, `${pct(CHEST_ODDS_WIN[t])}  ·  5–0: ${pct(CHEST_ODDS_FLAWLESS[t])}`, bodyText(18, CSS.secondary, 800)).setOrigin(0, 0.5));
  });
  c.add(scene.add.text(-560, -80, 'Rarity per chest: sure cards, then the chance of one more', gameLabel(30, CSS.gold)).setOrigin(0, 0.5));
  RARITIES.forEach((r, k) => c.add(scene.add.text(-230 + k * 215, -30, RARITY_STYLE[r].label, gameLabel(24, RARITY_STYLE[r].css)).setOrigin(0.5)));
  CHEST_TIERS.forEach((t, row) => {
    const y = 30 + row * 56;
    c.add(scene.add.text(-560, y, `${CHESTS[t].label} (${liveTunables().chests[t].cards} cards)`, plainLabel(26)).setOrigin(0, 0.5));
    RARITIES.forEach((r, k) => {
      const g = CHEST_PACK_ODDS[t].guaranteed[r];
      const p = CHEST_PACK_ODDS[t].chance[r];
      const cell = g && p ? `${g} +${pct(p)}` : g ? `${g}` : p ? pct(p) : r === 'common' ? 'rest' : '—';
      c.add(scene.add.text(-230 + k * 215, y, cell, plainLabel(26, cell === '—' ? CSS.tertiary : CSS.white)).setOrigin(0.5));
    });
  });
  c.add(
    scene.add
      .text(0, 300, 'Within a rarity every archer is equally likely, owned or not. Chests are only earned by winning — never sold.', {
        ...bodyText(20, CSS.secondary),
        align: 'center',
        wordWrap: { width: 1100 },
      })
      .setOrigin(0.5),
  );
}

/** Chest slot card size on the home screen (a 2×2 grid — MenuScene.drawChests). */
export const SLOT_W = 164;
export const SLOT_H = 286;

/** A small clock face for the timer band. */
function clockIcon(scene: Phaser.Scene, x: number, y: number, r: number) {
  const g = scene.add.graphics({ x, y });
  g.lineStyle(r * 0.28, 0xffffff, 1).strokeCircle(0, 0, r);
  g.lineStyle(r * 0.24, 0xffffff, 1).lineBetween(0, 0, 0, -r * 0.6).lineBetween(0, 0, r * 0.45, 0);
  return g;
}

/** A video-ad icon (film frame + play triangle) for the "Speed up!" bubble. */
function videoIcon(scene: Phaser.Scene, x: number, y: number, h: number) {
  const g = scene.add.graphics({ x, y });
  const w = h * 1.3;
  g.fillStyle(0xffffff, 1).fillRoundedRect(-w / 2, -h / 2, w, h, h * 0.16);
  g.fillStyle(0x2f7fe0, 1).fillRect(-w / 2 + h * 0.2, -h / 2 + h * 0.14, w - h * 0.4, h - h * 0.28);
  // Sprocket holes down both edges.
  for (let k = 0; k < 3; k++) {
    const sy = -h / 2 + h * (0.2 + k * 0.3);
    g.fillStyle(0x2f7fe0, 1).fillRect(-w / 2 + h * 0.05, sy, h * 0.1, h * 0.1).fillRect(w / 2 - h * 0.15, sy, h * 0.1, h * 0.1);
  }
  g.fillStyle(0xffffff, 1).fillTriangle(-h * 0.16, -h * 0.24, -h * 0.16, h * 0.24, h * 0.24, 0);
  return g;
}

/**
 * "Speed up!" speech bubble over the unlocking chest — a rewarded ad that finishes its timer
 * (ECONOMY.md §11.3), shown only while the day's free skip is still available.
 */
function speedUpBubble(scene: Phaser.Scene, y: number, i: number, refresh: () => void) {
  const b = scene.add.container(0, y);
  const label = scene.add.text(0, 0, 'Speed up!', gameLabel(24)).setOrigin(0, 0.5);
  const iconH = 24;
  const w = label.width + iconH * 1.3 + 30;
  const h = 46;
  const g = scene.add.graphics();
  g.fillStyle(0x000000, 0.25).fillRoundedRect(-w / 2, -h / 2 + 4, w, h, h / 2);
  g.fillStyle(0x3a8cf0, 1).fillRoundedRect(-w / 2, -h / 2, w, h, h / 2);
  g.fillStyle(0x3a8cf0, 1).fillTriangle(-12, h / 2 - 2, 12, h / 2 - 2, 0, h / 2 + 12);
  g.lineStyle(3, 0xffffff, 0.9).strokeRoundedRect(-w / 2, -h / 2, w, h, h / 2);
  label.setX(-w / 2 + 12);
  b.add([g, label, videoIcon(scene, w / 2 - 12 - (iconH * 1.3) / 2, 0, iconH)]);
  b.setSize(w, h + 14).setInteractive({ useHandCursor: true });
  b.on('pointerup', (_p: unknown, _x: unknown, _y: unknown, ev: Phaser.Types.Input.EventData) => {
    ev?.stopPropagation();
    void watchAd(scene, 'skip', String(i)).then((r) => {
      if (r.ok) refresh();
    });
  });
  scene.tweens.add({ targets: b, y: y - 5, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
  return b;
}

/**
 * One chest slot on the home screen, a portrait card: the timer on a band across the top, the
 * chest big in the middle, and the action on a bar at the bottom ("Open 10 💎", "Unlock",
 * "Open!"). The unlocking chest wears a "Speed up!" bubble above it.
 */
export function drawChestSlot(scene: Phaser.Scene, x: number, y: number, i: number, refresh: () => void) {
  const w = SLOT_W;
  const h = SLOT_H;
  const cont = scene.add.container(x, y);
  const slot = profile.eco.chests[i];
  const state = economy.chestState(i);
  const radius = 22;
  const bandH = 50;
  const barH = 56;

  if (!slot) {
    cont.add(addPanel(scene, 0, 0, w, h, { ...INSET, radius }));
    cont.add(scene.add.text(0, 0, 'FREE\nSLOT', { ...gameLabel(26, CSS.tertiary), align: 'center' }).setOrigin(0.5));
  } else {
    const ready = state === 'ready';
    cont.add(
      addPanel(scene, 0, 0, w, h, {
        ...PANEL,
        radius,
        top: CHEST_PLATE[slot.tier][0],
        bottom: CHEST_PLATE[slot.tier][1],
        border: ready ? 6 : 4,
        borderColor: ready ? '#6dff8a' : '#ffffff',
      }),
    );
    const inner = radius - 4;
    const g = scene.add.graphics();
    // A diagonal sheen over the top-right, like light across a foil pack.
    g.fillStyle(0xffffff, 0.2).fillTriangle(-w / 2 + 4, -h / 2 + bandH + 40, w / 2 - 4, -h / 2 + 4, w / 2 - 4, -h / 2 + bandH + 110);
    // Darker bands: the timer across the top, the action across the bottom.
    g.fillStyle(0x0a1230, 0.42).fillRoundedRect(-w / 2 + 4, -h / 2 + 4, w - 8, bandH, { tl: inner, tr: inner, bl: 0, br: 0 });
    const barY = h / 2 - 4 - barH;
    g.fillStyle(ready ? 0x2fae48 : 0x0a1230, ready ? 1 : 0.5).fillRoundedRect(-w / 2 + 4, barY, w - 8, barH, { tl: 0, tr: 0, bl: inner, br: inner });
    g.fillStyle(0xffffff, 0.22).fillRect(-w / 2 + 4, barY, w - 8, 3);
    cont.add(g);

    // The chest, in focus, with its tier name under it.
    const img = chestImage(scene, 0, 2, slot.tier, 152);
    cont.add(img);
    cont.add(scene.add.text(0, barY - 22, CHESTS[slot.tier].label, gameLabel(22)).setOrigin(0.5));

    // Top band: clock + time.
    const bandY = -h / 2 + 4 + bandH / 2;
    const clock = clockIcon(scene, 0, bandY, 13);
    const timer = scene.add.text(0, bandY, '', gameLabel(26)).setOrigin(0, 0.5);
    // Bottom bar: label + (when it costs gems) a gem.
    const barMid = barY + barH / 2;
    const action = scene.add.text(0, barMid, '', gameLabel(26)).setOrigin(0, 0.5);
    const gem = scene.add.image(0, barMid, 'gem').fitSize(30);
    cont.add([clock, timer, action, gem]);

    const room = w - 20;
    const tick = () => {
      const st = economy.chestState(i);
      const others = profile.eco.chests.some((_, j) => j !== i && economy.chestState(j) === 'unlocking');
      if (st === 'ready') {
        timer.setText('Ready!').setColor('#7dff96');
        action.setText('Open!');
      } else if (st === 'unlocking') {
        timer.setText(formatCountdown(economy.chestRemainingMs(i))).setColor(CSS.white);
        action.setText('Unlocking…');
      } else {
        timer.setText(unlockTime(liveTunables().chestMinutes[slot.tier])).setColor(CSS.white);
        action.setText(others ? 'Waiting…' : 'Unlock');
      }
      const showClock = st !== 'ready';
      const showGem = false; // no chest action costs gems any more
      clock.setVisible(showClock);
      gem.setVisible(showGem);
      // Centre "icon + text" groups, shrinking text that would overflow the card.
      timer.setScale(Math.min(1, (room - (showClock ? 34 : 0)) / Math.max(1, timer.width)));
      const tw = (showClock ? 34 : 0) + timer.displayWidth;
      clock.setX(-tw / 2 + 13);
      timer.setX(-tw / 2 + (showClock ? 34 : 0));
      action.setScale(Math.min(1, (room - (showGem ? 36 : 0)) / Math.max(1, action.width)));
      const aw = action.displayWidth + (showGem ? 36 : 0);
      action.setX(-aw / 2);
      gem.setX(aw / 2 - 15);
    };
    tick();
    const ev = scene.time.addEvent({ delay: 1000, loop: true, callback: () => {
      tick();
      if (state !== 'ready' && economy.chestState(i) === 'ready') refresh();
    } });
    cont.once(Phaser.GameObjects.Events.DESTROY, () => ev.remove());
    if (ready) scene.tweens.add({ targets: img, scale: img.scale * 1.1, duration: 450, yoyo: true, repeat: -1 });
    // Every chest card glints now and then, like Cricket League's pack slots.
    addShine(scene, cont, w, h, { radius, index: i });
  }
  const hit = scene.add.rectangle(0, 0, w, h, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
  hit.on('pointerup', () => onChestSlot(scene, i, refresh));
  cont.add(hit);
  if (state === 'unlocking' && economy.adOffer('skip', String(i)).ok) cont.add(speedUpBubble(scene, -h / 2 - 30, i, refresh));
  return cont;
}
