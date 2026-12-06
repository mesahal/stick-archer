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

/** Colours of a drawn button: lighter top half, body, darker bottom lip, outline. */
export interface ButtonColors {
  top: string;
  body: string;
  lip: string;
  line: string;
}

/**
 * Cricket League-style button plate: a rounded rectangle (small corners, not a pill), flat colour
 * with a lighter top half, a darker "lip" along the bottom that reads as thickness, a thin dark
 * outline and a faint highlight under the top edge. The lip is part of `h`.
 */
export function buttonTexture(scene: Phaser.Scene, w: number, h: number, c: ButtonColors) {
  const W = Math.round(w);
  const H = Math.round(h);
  const key = `btnv_${W}x${H}_${c.body}`;
  return canvasTexture(scene, key, W, H, (ctx) => {
    const r = Math.min(H * 0.22, 22);
    const lip = Math.max(4, Math.round(H * 0.1));
    const o = 3;
    // outline + lip (the whole shape in the dark colours)
    ctx.fillStyle = c.line;
    rr(ctx, 0, 0, W, H, r);
    ctx.fill();
    ctx.fillStyle = c.lip;
    rr(ctx, o, o, W - 2 * o, H - 2 * o, r - o);
    ctx.fill();
    // body sits on the lip
    const bodyH = H - 2 * o - lip;
    ctx.save();
    rr(ctx, o, o, W - 2 * o, bodyH, r - o);
    ctx.clip();
    ctx.fillStyle = c.body;
    ctx.fillRect(o, o, W - 2 * o, bodyH);
    ctx.fillStyle = c.top;
    ctx.fillRect(o, o, W - 2 * o, bodyH * 0.5);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(o, o + 2, W - 2 * o, 3);
    ctx.restore();
  });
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
/** `bare`: no name strip — the portrait fills the plate (the detail popup puts its own progress bar on it). */
export function archerCardTexture(scene: Phaser.Scene, id: ArcherId, w: number, h: number, locked: boolean, bare = false) {
  const W = Math.round(w);
  const H = Math.round(h);
  const key = `card_${id}_${W}x${H}_${locked ? 'L' : 'O'}${bare ? 'B' : ''}`;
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
    if (!bare) {
      ctx.fillStyle = 'rgba(14,26,61,0.88)';
      ctx.fillRect(0, H - CARD_STRIP, W, CARD_STRIP);
    }
    ctx.restore();
  });
}

/**
 * Square profile tile (rounded, white border): the player's photo when given, else their archer's
 * portrait. Cached per archer / per photo URL.
 */
export function profileTileTexture(scene: Phaser.Scene, size: number, id: ArcherId, photo: { url: string; img: HTMLImageElement } | null) {
  const S = Math.round(size);
  const key = photo ? `ptile_photo_${S}_${photo.url}` : `ptile_${id}_${S}`;
  return canvasTexture(scene, key, S, S + SHADOW, (ctx) => {
    const r = Math.round(S * 0.2);
    const b = 4;
    paintPanel(ctx, S, S, { top: '#2b5fd9', bottom: '#173a8f', radius: r, border: b, borderColor: '#ffffff' });
    ctx.save();
    rr(ctx, b, b, S - 2 * b, S - 2 * b, r - b);
    ctx.clip();
    const inner = S - 2 * b;
    if (photo) {
      // Cover-crop the photo into the square.
      const { width: w, height: h } = photo.img;
      const k = Math.max(inner / w, inner / h);
      ctx.drawImage(photo.img, b + (inner - w * k) / 2, b + (inner - h * k) / 2, w * k, h * k);
    } else {
      const src = portraitSource(scene, id);
      // Painted portraits are square busts with their own background: they fill the tile.
      drawTinted(ctx, src, b, b, inner);
    }
    ctx.restore();
  });
}

const photoLoads = new Map<string, Promise<HTMLImageElement | null>>();

/**
 * Loads a remote profile photo once per URL. Needs CORS (Google's photo host sends it); without
 * it the load fails and this resolves null, so callers keep the archer portrait.
 */
export function loadPhoto(url: string): Promise<HTMLImageElement | null> {
  let p = photoLoads.get(url);
  if (!p) {
    p = new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.referrerPolicy = 'no-referrer';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      // Google serves 96 px by default; ask for a sharper square.
      img.src = url.replace(/=s\d+-c$/, '=s192-c');
    });
    photoLoads.set(url, p);
  }
  return p;
}

/** Arena picture for a tour card: cover-cropped into a rounded rectangle; greyed when locked. */
export function tourArtTexture(scene: Phaser.Scene, bg: string, w: number, h: number, locked: boolean) {
  const W = Math.round(w);
  const H = Math.round(h);
  return canvasTexture(scene, `tourart_${bg}_${W}x${H}_${locked ? 'L' : 'O'}`, W, H, (ctx) => {
    const img = scene.textures.get(bg).getSourceImage() as HTMLImageElement;
    rr(ctx, 0, 0, W, H, 18);
    ctx.clip();
    const k = Math.max(W / img.width, H / img.height);
    if (locked) ctx.filter = 'grayscale(1) brightness(0.5)';
    ctx.drawImage(img, (W - img.width * k) / 2, (H - img.height * k) / 2, img.width * k, img.height * k);
    ctx.filter = 'none';
    // Darken the bottom so the name banner over it reads.
    const g = ctx.createLinearGradient(0, H * 0.55, 0, H);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  });
}

/**
 * Bow with a nocked arrow, in the game's painted style: a dark-wood recurve bow with gold tips and
 * a leather grip, the string drawn back, and the arena's own painted arrow (`arrow`) on it, drawn
 * level, pointing straight right. Used for the FIRE button and the ARCHERS tab. 256×256, cached.
 */
/**
 * Any texture cropped to a circle (cover fit), for round portraits and the tour medallion.
 * `focusY` (0–1) picks which part of a tall image stays in view (0.35 keeps a face near the top).
 */
export function roundTexture(scene: Phaser.Scene, key: string, size: number, focusY = 0.5) {
  const S = Math.round(size);
  return canvasTexture(scene, `round_${key}_${S}_${focusY}`, S, S, (ctx) => {
    const img = scene.textures.get(key).getSourceImage() as HTMLImageElement;
    const k = Math.max(S / img.width, S / img.height);
    const w = img.width * k;
    const h = img.height * k;
    ctx.save();
    ctx.beginPath();
    ctx.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(img, (S - w) / 2, (S - h) * focusY, w, h);
    ctx.restore();
  });
}

/**
 * A small pile of coins built from the `coin` icon: flat coins stacked behind, one standing in front.
 * Every coin gets a dark brown rim so the pile still reads on the gold FREE COINS button.
 */
export function coinStackTexture(scene: Phaser.Scene) {
  const W = 220;
  const H = 200;
  const src = scene.textures.get('coin').getSourceImage() as CanvasImageSource;
  const RIM = '#4a2600';
  const R = 6;
  // One coin with its own rim: a dark silhouette stamped round it, then the coin on top.
  const sil = document.createElement('canvas');
  const coin = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => {
    sil.width = Math.ceil(w);
    sil.height = Math.ceil(h);
    const sctx = sil.getContext('2d')!;
    sctx.drawImage(src, 0, 0, w, h);
    sctx.globalCompositeOperation = 'source-in';
    sctx.fillStyle = RIM;
    sctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      ctx.drawImage(sil, x + Math.cos(a) * R, y + Math.sin(a) * R);
    }
    ctx.drawImage(src, x, y, w, h);
  };
  return canvasTexture(scene, 'coin_stack_art_v2', W, H, (ctx) => {
    const d = 120;
    // Back pile, bottom first: squashed coins, alternately nudged sideways.
    for (let i = 0; i < 4; i++) coin(ctx, 8 + (i % 2) * 8, 120 - i * 30, d, d * 0.6);
    // Front: one full coin leaning on the pile.
    coin(ctx, 92, 72, d, d);
  });
}

export function bowArrowTexture(scene: Phaser.Scene) {
  const S = 256;
  return canvasTexture(scene, 'bow_arrow_art', S, S, (out) => {
    // Paint the art off-screen, then stamp a white silhouette round it (a sticker outline, so dark
    // wood still reads on the navy tab bar and the dark FIRE disc), then the art on top.
    const off = document.createElement('canvas');
    off.width = S;
    off.height = S;
    const ctx = off.getContext('2d')!;
    ctx.translate(S / 2, S / 2);
    ctx.scale(0.92, 0.92);
    // Level, arrow pointing straight right (owner request); shifted so the whole arrow (x −64…152
    // below) sits centred in the square.
    ctx.translate(-44, 0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Bow limbs: belly faces the arrow tip (+x), tips recurve back.
    const limb = () => {
      ctx.beginPath();
      ctx.moveTo(-6, -112);
      ctx.bezierCurveTo(14, -104, 46, -70, 40, -20);
      ctx.quadraticCurveTo(38, 0, 40, 20);
      ctx.bezierCurveTo(46, 70, 14, 104, -6, 112);
    };
    const nockX = -58;
    // String, drawn back to the nock.
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-6, -112);
    ctx.lineTo(nockX, 0);
    ctx.lineTo(-6, 112);
    ctx.stroke();
    // Limbs: dark outline, wood body, light edge.
    limb();
    ctx.strokeStyle = '#2a170a';
    ctx.lineWidth = 20;
    ctx.stroke();
    limb();
    ctx.strokeStyle = '#7a4a22';
    ctx.lineWidth = 13;
    ctx.stroke();
    limb();
    ctx.strokeStyle = '#c08a4a';
    ctx.lineWidth = 4;
    ctx.stroke();
    // Gold tips and leather grip.
    for (const y of [-112, 112]) {
      ctx.fillStyle = '#2a170a';
      ctx.beginPath();
      ctx.arc(-6, y, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f0c24a';
      ctx.beginPath();
      ctx.arc(-6, y, 7, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#2a170a';
    ctx.fillRect(30, -22, 22, 44);
    ctx.fillStyle = '#5b3418';
    ctx.fillRect(33, -19, 16, 38);
    ctx.fillStyle = '#f0c24a';
    ctx.fillRect(33, -21, 16, 4);
    ctx.fillRect(33, 17, 16, 4);
    // The painted arrow, nock on the string, head past the bow.
    const arrow = scene.textures.get('arrow').getSourceImage() as HTMLImageElement;
    const len = 216;
    const h = (arrow.height / arrow.width) * len;
    ctx.drawImage(arrow, nockX - 6, -h / 2, len, h);

    const sil = document.createElement('canvas');
    sil.width = S;
    sil.height = S;
    const sctx = sil.getContext('2d')!;
    sctx.drawImage(off, 0, 0);
    sctx.globalCompositeOperation = 'source-in';
    sctx.fillStyle = '#ffffff';
    sctx.fillRect(0, 0, S, S);
    const R = 5;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      out.drawImage(sil, Math.cos(a) * R, Math.sin(a) * R);
    }
    out.drawImage(off, 0, 0);
  });
}

/**
 * Chest-reveal reward card: light-blue face (coins, gems) or the deeper-blue back with the bow
 * emblem, both with diagonal glass streaks. No baked shadow — the reveal adds its own glow.
 */
export function rewardCardTexture(scene: Phaser.Scene, w: number, h: number, back: boolean) {
  const W = Math.round(w);
  const H = Math.round(h);
  const emblem = back ? bowArrowTexture(scene) : '';
  return canvasTexture(scene, `rcard_${W}x${H}_${back ? 'b' : 'f'}`, W, H, (ctx) => {
    const r = Math.round(Math.min(W, H) * 0.09);
    const b = 5;
    paintPanel(ctx, W, H, back
      ? { top: '#4f9dff', bottom: '#1f4fc0', radius: r, border: b, borderColor: '#cfe7ff', shadow: false }
      : { top: '#d6ecff', bottom: '#5aa4f2', radius: r, border: b, borderColor: '#ffffff', shadow: false });
    ctx.save();
    rr(ctx, b, b, W - 2 * b, H - 2 * b, r - b);
    ctx.clip();
    // Glass streaks running up-right.
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    const streak = (x0: number, width: number) => {
      ctx.beginPath();
      ctx.moveTo(x0, H);
      ctx.lineTo(x0 + width, H);
      ctx.lineTo(x0 + width + H * 0.7, 0);
      ctx.lineTo(x0 + H * 0.7, 0);
      ctx.closePath();
      ctx.fill();
    };
    streak(-H * 0.55, W * 0.22);
    streak(-H * 0.55 + W * 0.34, W * 0.08);
    if (back) {
      const src = scene.textures.get(emblem).getSourceImage() as CanvasImageSource;
      const s = W * 0.72;
      ctx.globalAlpha = 0.95;
      ctx.drawImage(src, (W - s) / 2, (H - s) / 2, s, s);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  });
}

/** Four-point twinkle star with a soft core — the sparkles around revealed cards. */
export function twinkleTexture(scene: Phaser.Scene) {
  const S = 64;
  return canvasTexture(scene, 'twinkle_star', S, S, (ctx) => {
    const c = S / 2;
    const core = ctx.createRadialGradient(c, c, 0, c, c, c * 0.45);
    core.addColorStop(0, 'rgba(255,255,255,1)');
    core.addColorStop(1, 'rgba(160,210,255,0)');
    ctx.fillStyle = core;
    ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = '#ffffff';
    const ray = (len: number, wid: number) => {
      ctx.beginPath();
      ctx.moveTo(c, c - len);
      ctx.quadraticCurveTo(c, c, c + wid, c);
      ctx.quadraticCurveTo(c, c, c, c + len);
      ctx.quadraticCurveTo(c, c, c - wid, c);
      ctx.quadraticCurveTo(c, c, c, c - len);
      ctx.fill();
    };
    ray(c, c * 0.22);
    ctx.save();
    ctx.translate(c, c);
    ctx.rotate(Math.PI / 2);
    ctx.translate(-c, -c);
    ray(c * 0.8, c * 0.2);
    ctx.restore();
  });
}

/** Soft vertical light band (transparent → white → transparent across) for the button shine. */
export function shineBandTexture(scene: Phaser.Scene) {
  const W = 96;
  const H = 8;
  return canvasTexture(scene, 'shine_band', W, H, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.42, 'rgba(255,255,255,0.55)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.58, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  });
}

/**
 * A chest recoloured for its tier: the painted art greyed out, then multiplied by the tier colour
 * (alpha kept), so a "silver" chest really reads silver rather than tinted brown wood.
 */
export function tierChestTexture(scene: Phaser.Scene, base: string, tier: string, color: number) {
  // Never bake from Phaser's missing-texture placeholder (it would be cached for good).
  if (!scene.textures.exists(base)) return base;
  const src = scene.textures.get(base).getSourceImage() as HTMLImageElement;
  const W = src.width;
  const H = src.height;
  return canvasTexture(scene, `chest_${base}_${tier}`, W, H, (ctx) => {
    ctx.filter = 'grayscale(1) brightness(1.35) contrast(1.15)';
    ctx.drawImage(src, 0, 0);
    ctx.filter = 'none';
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = `#${color.toString(16).padStart(6, '0')}`;
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(src, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
  });
}
