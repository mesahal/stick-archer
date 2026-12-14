import Phaser from 'phaser';
import type { ChestContents } from '../economy';
import { ARCHERS, ArcherId, CHESTS, ChestTier, DailyPrize, RARITY_STYLE } from '../economy/data';
import { formatNumber } from '../state/save';
import { chestImage } from './chests';
import { gearArt, gearDef, gearFrame, gearGradient, GearItem } from './gear';
import { addPanel } from './paint';
import { bodyText, CSS, gameLabel } from './theme';
import { makeButton, makeModal } from './widgets';

/** Daily prizes (Spin & Win, Target Smash — ECONOMY.md §9.6, §9.7): icons, labels and the "You won" popup. */

/** Short label for a prize slot before it's rolled, e.g. "500", "RARE ×3", "10 CARDS". */
export function prizeLabel(p: DailyPrize): string {
  switch (p.kind) {
    case 'coins':
      return formatNumber(p.n);
    case 'gems':
      return `${p.n}`;
    case 'cards':
      return `${p.n} CARDS`;
    case 'chest':
      return `${CHESTS[p.tier].label} CHEST`;
    case 'gear':
      return `${RARITY_STYLE[p.rarity].label} ×${p.n}`;
  }
}

/** The prize's icon at (x, y), about `size` px. Gear prizes show a bow tinted by rarity. */
export function prizeIcon(scene: Phaser.Scene, p: DailyPrize, x: number, y: number, size: number): Phaser.GameObjects.Image {
  switch (p.kind) {
    case 'coins':
      return scene.add.image(x, y, 'coin').fitSize(size);
    case 'gems':
      return scene.add.image(x, y, 'gem').fitSize(size);
    case 'cards':
      return scene.add.image(x, y, 'star').fitSize(size);
    case 'chest':
      return chestImage(scene, x, y, p.tier, size * 1.1);
    case 'gear': {
      // The white bow icon in the rarity's colour: the painted bows are dark and thin, unreadable on the wheel and the dark odds panel.
      const tint = RARITY_STYLE[p.rarity].color;
      return scene.add.image(x, y, 'bow').fitSize(size).setTint(0xffffff, 0xffffff, tint, tint);
    }
  }
}

/** One line per thing actually paid: [icon builder, text]. */
export function contentsLines(c: ChestContents, chest: ChestTier | false): { icon: (s: Phaser.Scene, x: number, y: number) => Phaser.GameObjects.GameObject; text: string }[] {
  const out: { icon: (s: Phaser.Scene, x: number, y: number) => Phaser.GameObjects.GameObject; text: string }[] = [];
  if (chest) out.push({ icon: (s, x, y) => chestImage(s, x, y, chest, 170), text: `${CHESTS[chest].label[0]}${CHESTS[chest].label.slice(1).toLowerCase()} chest — in your chest slots` });
  if (c.coins > 0) out.push({ icon: (s, x, y) => s.add.image(x, y, 'coin').fitSize(130), text: `${formatNumber(c.coins)} coins` });
  if (c.gems > 0) out.push({ icon: (s, x, y) => s.add.image(x, y, 'gem').fitSize(130), text: `${c.gems} gems` });
  for (const grant of [...(c.gear ? [c.gear] : []), ...(c.extraGear ?? [])]) {
    const g: GearItem = grant.kind === 'bow' ? { kind: 'bow', id: grant.id } : { kind: 'arrow', id: grant.id };
    // The painted bows and arrows are dark and thin: on a rarity-coloured plate (as on the gear cards) they read on the dark popup.
    out.push({
      icon: (s, x, y) => {
        const def = gearDef(g);
        const [top, bottom] = gearGradient(def.rarity);
        const plate = s.add.container(x, y);
        plate.add(addPanel(s, 0, 0, 170, 170, { top, bottom, radius: 16, border: 4, borderColor: gearFrame(def.rarity) }));
        plate.add(gearArt(s, g, 0, 0, g.kind === 'bow' ? 120 : 72));
        return plate;
      },
      text: `${gearDef(g).name} ×${grant.n}`,
    });
  }
  for (const [id, n] of Object.entries(c.cards) as [ArcherId, number][]) {
    if (n > 0) out.push({ icon: (s, x, y) => s.add.image(x, y, 'star').fitSize(110), text: `${n} ${ARCHERS[id].name} card${n > 1 ? 's' : ''}` });
  }
  if (c.overflowCoins > 0) out.push({ icon: (s, x, y) => s.add.image(x, y, 'coin').fitSize(110), text: `${formatNumber(c.overflowCoins)} bonus coins (maxed archers)` });
  return out;
}

/** "YOU WON" popup listing what was paid. */
export function prizePopup(scene: Phaser.Scene, title: string, bundles: { contents: ChestContents; chest?: ChestTier | null }[], onClose?: () => void) {
  const lines = bundles.flatMap((b) => contentsLines(b.contents, b.chest ?? false));
  // Rows shrink (pitch and art together) so a long list still fits the 1080-high screen.
  const pitch = Math.min(190, Math.max(100, (1000 - 270) / Math.max(1, lines.length)));
  const k = pitch / 190;
  const h = Math.max(520, 270 + lines.length * pitch);
  const m = makeModal(scene, 900, h, title, onClose);
  const c = m.content;
  if (!lines.length) c.add(scene.add.text(0, -20, 'No prizes this time.', bodyText(28, CSS.secondary, 800)).setOrigin(0.5));
  lines.forEach((l, i) => {
    const y = -h / 2 + 200 - (190 - pitch) / 2 + i * pitch;
    const icon = l.icon(scene, -290, y) as Phaser.GameObjects.Image;
    icon.setScale(icon.scaleX * k, icon.scaleY * k);
    c.add(icon);
    c.add(scene.add.text(-170, y, l.text, { ...gameLabel(Math.round(46 * Math.max(k, 0.8))), wordWrap: { width: 520 } }).setOrigin(0, 0.5));
  });
  c.add(makeButton(scene, 0, h / 2 - 70, 320, 90, 'OK', () => m.close(), { skin: 'lime', size: 34 }));
  return m;
}
