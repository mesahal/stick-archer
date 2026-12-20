import Phaser from 'phaser';
import { DAMAGE } from '../config';
import { ARROWS, ArrowId, BOWS, BowId, GearRarity, RARITY_STYLE } from '../economy/data';
import { liveTunables } from '../economy/tunables';
import { addPanel } from './paint';
import { COLORS, CSS, gameLabel, plainLabel, RARITY_FRAME, RARITY_GRADIENT } from './theme';

/** Bows and arrows (ECONOMY.md §4.6): collectible cards like Cricket League's bats and balls. */

export type GearKind = 'bow' | 'arrow';
export type GearItem = { kind: 'bow'; id: BowId } | { kind: 'arrow'; id: ArrowId };

export const gearDef = (g: GearItem) => (g.kind === 'bow' ? BOWS[g.id] : ARROWS[g.id]);

const STARTER_GRADIENT: [string, string] = ['#7d93c2', '#3f5487'];
export const gearGradient = (r: GearRarity): [string, string] => (r === 'starter' ? STARTER_GRADIENT : RARITY_GRADIENT[r]);
export const gearFrame = (r: GearRarity) => (r === 'starter' ? '#ffffff' : RARITY_FRAME[r]);
export const gearRarityLabel = (r: GearRarity) => (r === 'starter' ? 'STARTER' : RARITY_STYLE[r].label);

/**
 * What the item changes, as whole "more is better" numbers on the archer's scales: extra health
 * in HP, arrow speed in index points (the archer's 100 scale), damage in HP on a body hit (for a
 * 30-damage archer; a stronger archer gains a little more), and wind resistance (+10 = the wind
 * pushes the arrow 10% less). `help` is the plain-words line shown under each.
 */
export function gearEffects(g: GearItem): { label: string; value: string; better: boolean; help: string }[] {
  if (g.kind === 'bow') {
    const b = { ...BOWS[g.id], ...liveTunables().stats.bows[g.id] }; // the owner's numbers, once the server has sent them
    return [
      { label: 'EXTRA HEALTH', value: b.hp === 0 ? '—' : `+${b.hp} HP`, better: b.hp > 0, help: 'adds to your health for the whole match' },
      { label: 'ARROW SPEED', value: b.speed === 1 ? '—' : `+${Math.round((b.speed - 1) * 100)}`, better: b.speed > 1, help: 'your arrows fly faster and flatter' },
    ];
  }
  const a = { ...ARROWS[g.id], ...liveTunables().stats.arrows[g.id] };
  const resist = Math.round((1 - a.wind) * 100);
  return [
    { label: 'DAMAGE', value: a.dmg === 1 ? '—' : `+${Math.round(DAMAGE.body * a.dmg + 1e-9) - DAMAGE.body} HP`, better: a.dmg > 1, help: 'more health lost on a body hit' },
    { label: 'WIND RESISTANCE', value: resist === 0 ? '—' : `+${resist}`, better: resist > 0, help: resist === 0 ? 'wind pushes this arrow fully' : `wind pushes this arrow ${resist}% less` },
  ];
}

/**
 * The item's picture. Until the painted bows and arrows land (plan Phase 3) it is the generic bow
 * icon / arena arrow, tinted lightly by rarity so the cards still read apart.
 */
export function gearArt(scene: Phaser.Scene, g: GearItem, x: number, y: number, size: number) {
  const art = g.kind === 'bow' ? `bowart_${g.id}` : `arrowart_${g.id}`;
  const r = gearDef(g).rarity;
  if (scene.textures.exists(art)) return scene.add.image(x, y, art).fitSize(g.kind === 'arrow' ? size * 2.1 : size * 1.25).setAngle(g.kind === 'arrow' ? -28 : 0);
  const tint = r === 'starter' ? 0xffffff : Phaser.Display.Color.HexStringToColor(RARITY_FRAME[r]).color;
  if (g.kind === 'bow') return scene.add.image(x, y, 'bow').fitSize(size).setTint(0xffffff, 0xffffff, tint, tint);
  return scene.add.image(x, y, 'arrow').setDisplaySize(size * 1.1, (size * 1.1 * 47) / 320).setAngle(-35).setTint(0xffffff, 0xffffff, tint, tint);
}

/** Collectible card: rarity plate, art, name, count (∞ / x12), check when equipped. An item you have none of still shows in full colour (x0), like Cricket League's balls. */
export function gearCard(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  g: GearItem,
  o: { count: number; equipped: boolean },
) {
  const def = gearDef(g);
  const [top, bottom] = gearGradient(def.rarity);
  const c = scene.add.container(x, y) as Phaser.GameObjects.Container & { hit: Phaser.GameObjects.Rectangle };
  c.add(addPanel(scene, 0, 0, w, h, { top, bottom, radius: 26, border: 5, borderColor: o.equipped ? '#7be35a' : gearFrame(def.rarity) }));
  c.add(scene.add.text(0, -h / 2 + 38, def.name.replace(/ (BOW|ARROW)$/, ''), gameLabel(30)).setOrigin(0.5));
  // Bows are tall and thin, arrows long and flat: size each to fill the card's art area.
  const art = gearArt(scene, g, 0, -20, g.kind === 'bow' ? h * 0.45 : w * 0.5);
  c.add(art);
  c.add(scene.add.text(0, h / 2 - 82, gearRarityLabel(def.rarity), plainLabel(20, def.rarity === 'starter' ? CSS.secondary : RARITY_STYLE[def.rarity].css)).setOrigin(0.5));
  c.add(scene.add.text(0, h / 2 - 40, o.count === Infinity ? '∞' : `x${o.count}`, gameLabel(40)).setOrigin(0.5));
  if (o.equipped) {
    const chk = scene.add.graphics();
    chk.fillStyle(COLORS.success, 1).fillRoundedRect(w / 2 - 66, h / 2 - 66, 60, 60, { tl: 18, tr: 0, bl: 0, br: 22 });
    c.add([chk, scene.add.image(w / 2 - 36, h / 2 - 36, 'check').fitSize(38)]);
  }
  c.hit = scene.add.rectangle(0, 0, w, h, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
  c.add(c.hit);
  return c;
}

/** A flying arrow sprite of the given arrow id (painted art; the generic arrow if the art is missing). */
export function arrowSprite(scene: Phaser.Scene, x: number, y: number, id: ArrowId, lengthPx: number) {
  const key = `arrowart_${id}`;
  const k = scene.textures.exists(key) ? key : 'arrow';
  const img = scene.add.image(x, y, k);
  const src = img.texture.getSourceImage() as { width: number; height: number };
  return img.setDisplaySize(lengthPx, (lengthPx * src.height) / src.width);
}

/** "FALCON BOW + OBSIDIAN ARROW" — the two items of a loadout, in one line. */
export function gearLine(g: { bow: BowId; arrow: ArrowId }): string {
  return `${BOWS[g.bow].name} + ${ARROWS[g.arrow].name}`;
}

/** Trail colour of a flying arrow (white for the Starter arrow, then one per rarity). */
export const ARROW_TRAIL: Record<ArrowId, number> = { wooden: 0xffffff, iron: 0xd5dbe3, steel: 0x8fd0ff, obsidian: 0xb06cff, starfire: 0xffb347, flint: 0xc4c9d1, bronze: 0xd9a066, thunder: 0xfff07a };
