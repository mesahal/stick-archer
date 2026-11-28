import Phaser from 'phaser';
import { ARCHERS, ArcherId } from '../economy/data';
import { bustCrop, panelKey, PanelStyle } from './paintMath';
import { gameLabel, RARITY_FRAME, RARITY_GRADIENT } from './theme';

/** Pixels of drop shadow baked under a panel. */
const SHADOW = 10;
/** Height of the dark name strip at the bottom of an archer card. */
export const CARD_STRIP = 96;

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.max(0, r));
}

function paintPanel(ctx: CanvasRenderingContext2D, w: number, h: number, s: PanelStyle) {
  const b = s.border;
  if (s.shadow !== false) {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    rr(ctx, 0, SHADOW, w, h, s.radius);
    ctx.fill();
  }
  ctx.fillStyle = s.borderColor;
  rr(ctx, 0, 0, w, h, s.radius);
  ctx.fill();
  const g = ctx.createLinearGradient(0, b, 0, h - b);
  g.addColorStop(0, s.top);
  g.addColorStop(1, s.bottom);
  ctx.save();
  rr(ctx, b, b, w - 2 * b, h - 2 * b, s.radius - b);
  ctx.clip();
  // An opaque gradient over a translucent border would leave the border showing through.
  ctx.clearRect(b, b, w - 2 * b, h - 2 * b);
  ctx.fillStyle = g;
  ctx.fillRect(b, b, w - 2 * b, h - 2 * b);
  if (s.gloss) {
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(b, b, w - 2 * b, (h - 2 * b) / 2);
  }
  if (s.highlight) {
    ctx.fillStyle = s.highlight;
    ctx.fillRect(b, b, w - 2 * b, 3);
  }
  ctx.restore();
}

function canvasTexture(scene: Phaser.Scene, key: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  if (scene.textures.exists(key)) return key;
  const tex = scene.textures.createCanvas(key, w, h);
  if (!tex) throw new Error(`could not create canvas texture ${key}`);
  draw(tex.context);
  tex.refresh();
  return key;
}

/** A baked gradient panel, centred at (x, y). Cached: same size + style = same texture. */
export function addPanel(scene: Phaser.Scene, x: number, y: number, w: number, h: number, s: PanelStyle) {
  const W = Math.round(w);
  const H = Math.round(h);
  const pad = s.shadow === false ? 0 : SHADOW;
  const key = canvasTexture(scene, panelKey(W, H, s), W, H + pad, (ctx) => paintPanel(ctx, W, H, s));
  return scene.add.image(x, y, key).setOrigin(0.5, H / 2 / (H + pad));
}

/** Corner ribbon ("+60%", "NEW"). */
export function addRibbon(scene: Phaser.Scene, x: number, y: number, text: string, color = '#ff8a1a') {
  const c = scene.add.container(x, y);
  const t = scene.add.text(0, 0, text, gameLabel(22)).setOrigin(0.5);
  const w = Math.max(70, t.width + 24);
  c.add([addPanel(scene, 0, 0, w, 40, { top: color, bottom: color, radius: 10, border: 2, borderColor: '#ffffff', shadow: false }), t]);
  return c;
}

/** Angled red flag ("2X VALUE"). */
export function addFlag(scene: Phaser.Scene, x: number, y: number, text: string) {
  const c = scene.add.container(x, y).setAngle(-8);
  const t = scene.add.text(0, 0, text, gameLabel(24)).setOrigin(0.5);
  const w = t.width + 36;
  const g = scene.add.graphics();
  g.fillStyle(0xe0301e, 1).fillPoints(
    [new Phaser.Math.Vector2(-w / 2, -24), new Phaser.Math.Vector2(w / 2, -24), new Phaser.Math.Vector2(w / 2 - 14, 0), new Phaser.Math.Vector2(w / 2, 24), new Phaser.Math.Vector2(-w / 2, 24)],
    true,
  );
  c.add([g, t]);
  return c;
}

/** Source image for an archer's card: the approved portrait, or a bust crop of the idle sprite. */
function portraitSource(scene: Phaser.Scene, id: ArcherId) {
  const key = `portrait_${id}`;
  if (scene.textures.exists(key)) {
    const img = scene.textures.get(key).getSourceImage() as HTMLImageElement;
    return { img, sx: 0, sy: 0, sw: img.width, sh: img.height, tint: null as number | null };
  }
  const def = ARCHERS[id];
  const img = scene.textures.get(`${def.art}_idle`).getSourceImage() as HTMLImageElement;
  return { img, ...bustCrop(img.width, img.height), tint: def.tint };
}

/** Draws src (optionally tinted, keeping its alpha) into a side×side square at (dx, dy). */
function drawTinted(ctx: CanvasRenderingContext2D, src: ReturnType<typeof portraitSource>, dx: number, dy: number, side: number) {
  if (src.tint === null) {
    ctx.drawImage(src.img, src.sx, src.sy, src.sw, src.sh, dx, dy, side, side);
    return;
  }
  const off = document.createElement('canvas');
  off.width = side;
  off.height = side;
  const o = off.getContext('2d')!;
  o.drawImage(src.img, src.sx, src.sy, src.sw, src.sh, 0, 0, side, side);
  o.globalCompositeOperation = 'multiply';
  o.fillStyle = `#${src.tint.toString(16).padStart(6, '0')}`;
  o.fillRect(0, 0, side, side);
  o.globalCompositeOperation = 'destination-in';
  o.drawImage(src.img, src.sx, src.sy, src.sw, src.sh, 0, 0, side, side);
  ctx.drawImage(off, dx, dy);
}

/**
 * Baked archer card: rarity gradient, portrait filling the top, dark name strip, white border.
 * Text (name, level, progress) is added on top by widgets.archerCard.
 */
export function archerCardTexture(scene: Phaser.Scene, id: ArcherId, w: number, h: number, locked: boolean) {
  const W = Math.round(w);
  const H = Math.round(h);
  const key = `card_${id}_${W}x${H}_${locked ? 'L' : 'O'}`;
  return canvasTexture(scene, key, W, H + SHADOW, (ctx) => {
    const rarity = ARCHERS[id].rarity;
    const [top, bottom] = RARITY_GRADIENT[rarity];
    const r = 22;
    // Rare and above get a thick frame in their rarity colour, locked or not, so the rarity
    // reads at a glance (Cricket League keeps the frame colour on locked cards too).
    const framed = rarity !== 'common';
    const b = framed ? 6 : 4;
    const borderColor = framed ? RARITY_FRAME[rarity] : locked ? '#8a94ac' : '#ffffff';
    paintPanel(ctx, W, H, { top, bottom, radius: r, border: b, borderColor });
    ctx.save();
    rr(ctx, b, b, W - 2 * b, H - 2 * b, r - b);
    ctx.clip();
    // soft light behind the head
    const glow = ctx.createRadialGradient(W / 2, H * 0.32, 10, W / 2, H * 0.32, W * 0.6);
    glow.addColorStop(0, 'rgba(255,255,255,0.35)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    const src = portraitSource(scene, id);
    // Locked: a dark silhouette, so the rarity wash below shows through.
    if (locked) ctx.filter = 'grayscale(1) brightness(0.45)';
    if (src.tint === null && scene.textures.exists(`portrait_${id}`)) {
      // Painted portrait with its own background: cover the whole area above the strip,
      // anchored to the top so the head is never cut; the strip hides the overflow.
      const side = Math.max(W - 2 * b, H - CARD_STRIP - b);
      drawTinted(ctx, src, (W - side) / 2, b, side);
    } else {
      // Transparent sprite crop: a square sitting on the name strip.
      const side = Math.min(W - 2 * b, H - CARD_STRIP);
      drawTinted(ctx, src, (W - side) / 2, H - CARD_STRIP - side, side);
    }
    ctx.filter = 'none';
    if (locked) {
      const wash = ctx.createLinearGradient(0, 0, 0, H - CARD_STRIP);
      wash.addColorStop(0, top);
      wash.addColorStop(1, bottom);
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, W, H - CARD_STRIP);
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = 'rgba(14,26,61,0.88)';
    ctx.fillRect(0, H - CARD_STRIP, W, CARD_STRIP);
    ctx.restore();
  });
}
