import Phaser from 'phaser';
import { Sfx } from '../audio/sfx';
import { economy, ChestContents } from '../economy';
import { ARCHERS, ArcherId, CHEST_ODDS_FLAWLESS, CHEST_ODDS_WIN, CHEST_RARITY_SPLIT, CHEST_TIERS, ChestTier, CHESTS, RARITIES, RARITY_STYLE } from '../economy/data';
import { formatCountdown, profile } from '../state/save';
import { bodyText, CSS, gameLabel, INSET, PANEL, plainLabel } from './theme';
import { buttonCase } from './textCase';
import { addPanel } from './paint';
import { archerAvatar, makeButton, makeModal, toast } from './widgets';

/** Chest art: two painted chests tinted per tier until tier art exists. */
export function chestImage(scene: Phaser.Scene, x: number, y: number, tier: ChestTier, w: number) {
  const big = tier === 'gold' || tier === 'epic';
  const img = scene.add.image(x, y, big ? 'chest_mega' : 'chest_hourly').setDisplaySize(w, w * 0.86);
  if (tier !== 'basic') img.setTint(CHESTS[tier].color);
  return img;
}

/** A chest open waiting on the server — a second tap mustn't send another. */
let opening = false;

/** Tapping a chest slot: open it when ready, otherwise the chest info popup (Unlock / Open now). */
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
  const def = CHESTS[slot.tier];
  const W = 900;
  const H = 680;
  // Refresh the home screen on close — unless we're handing over to the reveal, which refreshes
  // when it closes (a refresh now would wipe the reveal that just opened).
  let revealing = false;
  const m = makeModal(scene, W, H, '', () => !revealing && refresh(), 100, true);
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
  if (def.gems) items.push({ icon: (x) => scene.add.image(x, row1Y, 'gem').fitSize(44), n: `x${def.gems}` });
  let x = -rowW / 2 + 260;
  items.forEach((it) => {
    c.add(it.icon(x));
    const t = scene.add.text(x + 32, row1Y, it.n, plainLabel(30)).setOrigin(0, 0.5);
    c.add(t);
    x += 32 + t.width + 56;
  });

  // Best rarity it can hold, in that rarity's colour.
  const row2Y = row1Y + 116;
  c.add(addPanel(scene, 0, row2Y, rowW, 92, INSET));
  const split = CHEST_RARITY_SPLIT[slot.tier];
  const held = RARITIES.filter((r) => split[r]);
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
    note.setText(`Unlocking takes: ${unlockTime(def.minutes)}`);
  } else {
    c.add(makeButton(scene, 0, btnY, 380, 110, 'OPEN NOW', () => {
      if (opening) return;
      opening = true;
      void economy.skipChest(i).then((r) => {
        opening = false;
        if (!scene.sys.isActive()) return;
        if (!r.ok) return toast(scene, r.reason, CSS.danger);
        revealing = true;
        m.close();
        showChestReveal(scene, slot.tier, r.contents, refresh);
      });
    }, { skin: 'lime', size: 34, price: { text: `${economy.skipCost(i)}`, icon: 'gem' } }));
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

/** The opening moment: chest shakes, then the haul. */
export function showChestReveal(scene: Phaser.Scene, tier: ChestTier, contents: ChestContents, onDone: () => void) {
  Sfx.coins();
  const m = makeModal(scene, 1240, 820, `${CHESTS[tier].label} CHEST`, onDone, 150);
  const c = m.content;
  const chest = chestImage(scene, 0, -150, tier, 200);
  c.add(chest);
  scene.tweens.add({ targets: chest, angle: { from: -6, to: 6 }, duration: 90, yoyo: true, repeat: 4, onComplete: () => chest.setAngle(0) });

  // Currency line
  const parts: string[] = [`+${contents.coins.toLocaleString()} coins`];
  if (contents.gems) parts.push(`+${contents.gems} gems`);
  if (contents.overflowCoins) parts.push(`+${contents.overflowCoins} coins from cards on maxed archers`);
  c.add(scene.add.text(0, -30, parts.join('     '), gameLabel(36, CSS.gold)).setOrigin(0.5));

  // Cards, sorted by rarity
  const entries = (Object.entries(contents.cards) as [ArcherId, number][]).sort(
    (a, b) => RARITIES.indexOf(ARCHERS[b[0]].rarity) - RARITIES.indexOf(ARCHERS[a[0]].rarity),
  );
  const colW = 280;
  const startX = -((Math.min(entries.length, 4) - 1) * colW) / 2;
  entries.forEach(([id, n], k) => {
    const x = startX + (k % 4) * colW;
    const y = 90 + Math.floor(k / 4) * 150;
    const rs = RARITY_STYLE[ARCHERS[id].rarity];
    const ring = scene.add.circle(x - 70, y, 48, rs.color);
    const av = archerAvatar(scene, x - 70, y, id, 84);
    const name = scene.add.text(x - 10, y - 18, ARCHERS[id].name, gameLabel(26, rs.css)).setOrigin(0, 0.5);
    const cnt = scene.add.text(x - 10, y + 20, `+${n} card${n === 1 ? '' : 's'}`, plainLabel(26)).setOrigin(0, 0.5);
    const group = [ring, av, name, cnt];
    group.forEach((o) => (o as unknown as Phaser.GameObjects.Components.Alpha).setAlpha(0));
    c.add(group);
    scene.tweens.add({ targets: group, alpha: 1, delay: 500 + k * 160, duration: 220 });
  });
  c.add(makeButton(scene, 0, 330, 360, 96, 'GREAT!', () => m.close(), { skin: 'lime', size: 36 }));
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
  c.add(scene.add.text(-560, -80, 'Card rarity in each chest', gameLabel(30, CSS.gold)).setOrigin(0, 0.5));
  RARITIES.forEach((r, k) => c.add(scene.add.text(-230 + k * 215, -30, RARITY_STYLE[r].label, gameLabel(24, RARITY_STYLE[r].css)).setOrigin(0.5)));
  CHEST_TIERS.forEach((t, row) => {
    const y = 30 + row * 56;
    c.add(scene.add.text(-560, y, `${CHESTS[t].label} (${CHESTS[t].cards} cards)`, plainLabel(26)).setOrigin(0, 0.5));
    RARITIES.forEach((r, k) => {
      const v = CHEST_RARITY_SPLIT[t][r];
      c.add(scene.add.text(-230 + k * 215, y, v ? pct(v) : '—', plainLabel(26, v ? CSS.white : CSS.tertiary)).setOrigin(0.5));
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

/** One chest slot on the home screen. */
export function drawChestSlot(scene: Phaser.Scene, x: number, y: number, i: number, refresh: () => void) {
  const w = 300;
  const h = 150;
  const cont = scene.add.container(x, y);
  const g = scene.add.graphics();
  const slot = profile.eco.chests[i];
  const state = economy.chestState(i);
  const tierHex = slot ? `#${CHESTS[slot.tier].color.toString(16).padStart(6, '0')}` : '';
  const plate = !slot
    ? addPanel(scene, 0, 0, w, h, INSET)
    : state === 'ready'
      ? addPanel(scene, 0, 0, w, h, { ...PANEL, top: '#4fcf6e', bottom: '#1f7a3a', borderColor: '#ffffff' })
      : addPanel(scene, 0, 0, w, h, { ...PANEL, borderColor: tierHex });
  cont.add([plate, g]);
  if (!slot) {
    cont.add(scene.add.text(0, 0, 'FREE SLOT', gameLabel(30, CSS.tertiary)).setOrigin(0.5));
  } else {
    const img = chestImage(scene, -82, 0, slot.tier, 104);
    cont.add(img);
    // Text column right of the chest; anything wider than the column shrinks to fit the card.
    const textX = -18;
    const room = w / 2 - textX - 14;
    const fit = (t: Phaser.GameObjects.Text) => t.setScale(Math.min(1, room / Math.max(1, t.width)));
    const label = scene.add.text(textX, -38, CHESTS[slot.tier].label, gameLabel(26)).setOrigin(0, 0.5);
    fit(label);
    cont.add(label);
    const status = scene.add.text(textX, 8, '', plainLabel(24)).setOrigin(0, 0.5);
    const sub = scene.add.text(textX, 44, '', bodyText(18, CSS.secondary, 800)).setOrigin(0, 0.5);
    cont.add([status, sub]);
    const tick = () => {
      const st = economy.chestState(i);
      if (st === 'ready') {
        status.setText('OPEN!').setColor(CSS.success);
        sub.setText('Tap to open');
      } else if (st === 'unlocking') {
        status.setText(formatCountdown(economy.chestRemainingMs(i))).setColor(CSS.white);
        sub.setText(`Open now: ${economy.skipCost(i)} gems`);
      } else {
        status.setText('TAP TO UNLOCK').setColor(CSS.gold);
        sub.setText(`${CHESTS[slot.tier].minutes >= 60 ? CHESTS[slot.tier].minutes / 60 + 'h' : CHESTS[slot.tier].minutes + 'm'} to unlock`);
      }
      fit(status);
      fit(sub);
    };
    tick();
    const ev = scene.time.addEvent({ delay: 1000, loop: true, callback: () => {
      const before = state;
      tick();
      if (before !== 'ready' && economy.chestState(i) === 'ready') refresh();
    } });
    cont.once(Phaser.GameObjects.Events.DESTROY, () => ev.remove());
    if (state === 'ready') scene.tweens.add({ targets: img, scale: img.scale * 1.12, duration: 450, yoyo: true, repeat: -1 });
  }
  const hit = scene.add.rectangle(0, 0, w, h, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
  hit.on('pointerup', () => onChestSlot(scene, i, refresh));
  cont.add(hit);
  return cont;
}
