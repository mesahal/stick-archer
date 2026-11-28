import Phaser from 'phaser';
import { Sfx } from '../audio/sfx';
import { economy, ChestContents } from '../economy';
import { ARCHERS, ArcherId, CHEST_ODDS_FLAWLESS, CHEST_ODDS_WIN, CHEST_RARITY_SPLIT, CHEST_TIERS, ChestTier, CHESTS, RARITIES, RARITY_STYLE } from '../economy/data';
import { formatCountdown, profile } from '../state/save';
import { bodyText, CSS, gameLabel, INSET, PANEL, plainLabel } from './theme';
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

/** Tapping a chest slot: start it, show the timer + skip, or open it. */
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
  if (state === 'waiting') {
    const r = economy.startChest(i);
    if (r.ok) {
      Sfx.click();
      refresh();
      return;
    }
  }
  chestInfo(scene, i, refresh);
}

function chestInfo(scene: Phaser.Scene, i: number, refresh: () => void) {
  const slot = profile.eco.chests[i]!;
  const def = CHESTS[slot.tier];
  // Refresh the home screen on close — unless we're handing over to the reveal, which refreshes
  // when it closes (a refresh now would wipe the reveal that just opened).
  let revealing = false;
  const m = makeModal(scene, 900, 640, `${def.label} CHEST`, () => !revealing && refresh());
  const c = m.content;
  c.add(chestImage(scene, -250, -40, slot.tier, 220));
  const lines = [
    `${Math.round(def.coins * slot.mult).toLocaleString()} coins`,
    def.gems ? `${def.gems} gems` : null,
    `${def.cards} archer cards`,
  ].filter(Boolean) as string[];
  lines.forEach((l, k) => c.add(scene.add.text(-60, -120 + k * 48, `•  ${l}`, plainLabel(32)).setOrigin(0, 0.5)));
  const state = economy.chestState(i);
  const timer = scene.add.text(-60, 40, '', bodyText(26, CSS.secondary, 800)).setOrigin(0, 0.5);
  c.add(timer);
  const tick = () =>
    timer.setText(
      state === 'waiting' ? `Unlocks in ${formatCountdown(economy.chestRemainingMs(i))} once started — another chest is unlocking` : `Opens in ${formatCountdown(economy.chestRemainingMs(i))}`,
    );
  tick();
  const ev = scene.time.addEvent({ delay: 1000, loop: true, callback: tick });
  m.root.once(Phaser.GameObjects.Events.DESTROY, () => ev.remove());

  const cost = economy.skipCost(i);
  c.add(
    makeButton(scene, -170, 200, 400, 96, `OPEN NOW  ${cost}`, () => {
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
    }, { skin: 'lime', size: 32, icon: 'gem' }),
  );
  c.add(makeButton(scene, 230, 200, 300, 96, 'ODDS', () => showOdds(scene), { skin: 'primary', size: 32 }));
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
        status.setText('TAP TO START').setColor(CSS.gold);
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
