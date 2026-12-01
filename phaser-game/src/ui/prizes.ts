import Phaser from 'phaser';
import type { ChestContents } from '../economy';
import { ARCHERS, ArcherId, DailyPrize, RARITY_STYLE } from '../economy/data';
import { formatNumber } from '../state/save';
import { chestImage } from './chests';
import { gearArt, gearDef, GearItem } from './gear';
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
      return 'GOLD CHEST';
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
      return chestImage(scene, x, y, 'silver', size * 1.1);
    case 'gear': {
      // The white bow icon in the rarity's colour: the painted bows are dark and thin, unreadable on the wheel and the dark odds panel.
      const tint = RARITY_STYLE[p.rarity].color;
      return scene.add.image(x, y, 'bow').fitSize(size).setTint(0xffffff, 0xffffff, tint, tint);
    }
  }
}

/** One line per thing actually paid: [icon builder, text]. */
export function contentsLines(c: ChestContents, chest: boolean): { icon: (s: Phaser.Scene, x: number, y: number) => Phaser.GameObjects.GameObject; text: string }[] {
  const out: { icon: (s: Phaser.Scene, x: number, y: number) => Phaser.GameObjects.GameObject; text: string }[] = [];
  if (chest) out.push({ icon: (s, x, y) => chestImage(s, x, y, 'silver', 90), text: 'Gold chest — in your chest slots' });
  if (c.coins > 0) out.push({ icon: (s, x, y) => s.add.image(x, y, 'coin').fitSize(64), text: `${formatNumber(c.coins)} coins` });
  if (c.gems > 0) out.push({ icon: (s, x, y) => s.add.image(x, y, 'gem').fitSize(64), text: `${c.gems} gems` });
  if (c.gear) {
    const g: GearItem = c.gear.kind === 'bow' ? { kind: 'bow', id: c.gear.id } : { kind: 'arrow', id: c.gear.id };
    out.push({ icon: (s, x, y) => gearArt(s, g, x, y, 72), text: `${gearDef(g).name} ×${c.gear.n}` });
  }
  for (const [id, n] of Object.entries(c.cards) as [ArcherId, number][]) {
    if (n > 0) out.push({ icon: (s, x, y) => s.add.image(x, y, 'star').fitSize(56), text: `${n} ${ARCHERS[id].name} card${n > 1 ? 's' : ''}` });
  }
  if (c.overflowCoins > 0) out.push({ icon: (s, x, y) => s.add.image(x, y, 'coin').fitSize(56), text: `${formatNumber(c.overflowCoins)} bonus coins (maxed archers)` });
  return out;
}

/** "YOU WON" popup listing what was paid. */
export function prizePopup(scene: Phaser.Scene, title: string, bundles: { contents: ChestContents; chest?: boolean }[], onClose?: () => void) {
  const lines = bundles.flatMap((b) => contentsLines(b.contents, !!b.chest));
  const h = Math.max(420, 260 + lines.length * 84);
  const m = makeModal(scene, 900, h, title, onClose);
  const c = m.content;
  if (!lines.length) c.add(scene.add.text(0, -20, 'No prizes this time.', bodyText(28, CSS.secondary, 800)).setOrigin(0.5));
  lines.forEach((l, i) => {
    const y = -h / 2 + 170 + i * 84;
    c.add(l.icon(scene, -300, y));
    c.add(scene.add.text(-230, y, l.text, gameLabel(32)).setOrigin(0, 0.5));
  });
  c.add(makeButton(scene, 0, h / 2 - 70, 320, 90, 'OK', () => m.close(), { skin: 'lime', size: 34 }));
  return m;
}
