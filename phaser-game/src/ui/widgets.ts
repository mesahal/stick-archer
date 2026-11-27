import Phaser from 'phaser';
import { GAME_H, GAME_W } from '../config';
import { Sfx } from '../audio/sfx';
import { formatNumber, onProfileChanged, profile } from '../state/save';
import { ARCHERS, ArcherId } from '../economy/data';
import { bodyText, COLORS, CSS, gameLabel, PANEL, plainLabel, ROYAL, TILE } from './theme';
import { addFlag, addPanel, addRibbon, archerCardTexture, CARD_STRIP } from './paint';

export type ButtonSkin = 'lime' | 'gold' | 'primary' | 'success' | 'danger';

export interface Button extends Phaser.GameObjects.Container {
  setLabel(text: string): void;
  setEnabled(on: boolean): void;
}

/**
 * Painted enamel button. The shell is 3-sliced horizontally (caps kept, middle stretched) and
 * scaled vertically, so the bevel never gets crushed on short buttons.
 */
export function makeButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  onClick: () => void,
  opts: { skin?: ButtonSkin; size?: number; icon?: string } = {},
): Button {
  const skin = opts.skin ?? 'lime';
  const c = scene.add.container(x, y) as Button;
  const srcH = 128;
  const k = h / srcH;
  const plate = scene.add.nineslice(0, 0, `btn_${skin}`, undefined, w / k, srcH, 56, 56, 0, 0).setScale(k);
  const size = opts.size ?? Math.round(h * 0.46);
  const text = scene.add.text(0, -h * 0.04, label, gameLabel(size)).setOrigin(0.5);
  c.add([plate, text]);
  if (opts.icon) {
    const icon = scene.add.image(0, -h * 0.03, opts.icon).setDisplaySize(h * 0.5, h * 0.5);
    c.add(icon);
    const total = h * 0.5 + 12 + text.width;
    icon.x = -total / 2 + h * 0.25;
    text.x = icon.x + h * 0.25 + 12 + text.width / 2;
  }
  c.setSize(w, h);
  let enabled = true;
  plate.setInteractive({ useHandCursor: true });
  plate.on('pointerdown', () => {
    if (!enabled) return;
    scene.tweens.add({ targets: c, scale: 0.94, duration: 60 });
  });
  plate.on('pointerout', () => scene.tweens.add({ targets: c, scale: 1, duration: 80 }));
  plate.on('pointerup', () => {
    if (!enabled) return;
    scene.tweens.add({ targets: c, scale: 1, duration: 90, ease: 'Back.Out' });
    Sfx.click();
    onClick();
  });
  c.setLabel = (t: string) => text.setText(t);
  c.setEnabled = (on: boolean) => {
    enabled = on;
    c.setAlpha(on ? 1 : 0.4);
  };
  return c;
}

/** Round dark disc with an icon — close, settings, pause. */
export function makeIconButton(scene: Phaser.Scene, x: number, y: number, icon: string, size: number, onClick: () => void) {
  const c = scene.add.container(x, y);
  const shadow = scene.add.circle(0, 4, size / 2, 0x000000, 0.35);
  const disc = scene.add.circle(0, 0, size / 2, COLORS.ink, 0.85).setStrokeStyle(3, 0xffffff, 0.12);
  const img = scene.add.image(0, 0, icon).setDisplaySize(size * 0.5, size * 0.5);
  c.add([shadow, disc, img]);
  disc.setInteractive({ useHandCursor: true });
  disc.on('pointerdown', () => scene.tweens.add({ targets: c, scale: 0.9, duration: 60 }));
  disc.on('pointerout', () => scene.tweens.add({ targets: c, scale: 1, duration: 80 }));
  disc.on('pointerup', () => {
    scene.tweens.add({ targets: c, scale: 1, duration: 90 });
    Sfx.click();
    onClick();
  });
  return c;
}

export interface Modal {
  root: Phaser.GameObjects.Container;
  content: Phaser.GameObjects.Container;
  /** Y of the header row (title + close), in content coordinates. */
  headerY: number;
  close: () => void;
}

/**
 * Painted modal shell (panel_modal, 72-unit corner slice) over a 92% scrim. The close disc and
 * title sit inside the corner slice — the Unity ModalChrome rule.
 */
export function makeModal(scene: Phaser.Scene, w: number, h: number, title: string, onClosed?: () => void, depth = 100): Modal {
  const root = scene.add.container(0, 0).setDepth(depth);
  const dim = scene.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W, GAME_H, 0x000000, 0.7).setInteractive();
  const content = scene.add.container(GAME_W / 2, GAME_H / 2);
  const panel = addPanel(scene, 0, 0, w, h, { ...PANEL, radius: 36, border: 5 });
  const headerY = -h / 2 + 64;
  const band = addPanel(scene, 0, headerY - 4, w - 10, 84, { top: '#1b3f8f', bottom: '#16306b', radius: 30, border: 0, borderColor: 'rgba(0,0,0,0)', shadow: false });
  const titleText = scene.add.text(0, headerY, title, gameLabel(52, CSS.goldTitle)).setOrigin(0.5);
  content.add([panel, band, titleText]);
  root.add([dim, content]);

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    scene.tweens.add({
      targets: content,
      scale: 0.92,
      alpha: 0,
      duration: 140,
      onComplete: () => {
        root.destroy();
        onClosed?.();
      },
    });
    scene.tweens.add({ targets: dim, alpha: 0, duration: 140 });
  };
  const closeBtn = makeIconButton(scene, w / 2 - 60, headerY, 'close', 64, close);
  content.add(closeBtn);
  dim.on('pointerup', close);

  content.setScale(0.9).setAlpha(0);
  dim.setAlpha(0);
  scene.tweens.add({ targets: content, scale: 1, alpha: 1, duration: 200, ease: 'Back.Out' });
  scene.tweens.add({ targets: dim, alpha: 1, duration: 160 });
  return { root, content, headerY, close };
}

export function makeToggle(scene: Phaser.Scene, x: number, y: number, value: boolean, onChange: (v: boolean) => void) {
  const c = scene.add.container(x, y);
  const w = 96;
  const h = 48;
  const track = scene.add.graphics();
  const knob = scene.add.circle(0, 0, 19, 0xffffff);
  let on = value;
  const draw = () => {
    track.clear();
    track.fillStyle(on ? COLORS.success : COLORS.toggleOff, 1);
    track.fillRoundedRect(-w / 2, -h / 2, w, h, h / 2);
    knob.x = on ? w / 2 - 24 : -w / 2 + 24;
  };
  draw();
  c.add([track, knob]);
  c.setSize(w, h);
  c.setInteractive({ useHandCursor: true });
  c.on('pointerup', () => {
    on = !on;
    Sfx.click();
    scene.tweens.add({ targets: knob, x: on ? w / 2 - 24 : -w / 2 + 24, duration: 120 });
    track.clear();
    track.fillStyle(on ? COLORS.success : COLORS.toggleOff, 1);
    track.fillRoundedRect(-w / 2, -h / 2, w, h, h / 2);
    onChange(on);
  });
  return c;
}

/** 12px track inset by the knob radius, gold fill, white knob. */
export function makeSlider(scene: Phaser.Scene, x: number, y: number, w: number, value: number, onChange: (v: number) => void) {
  const c = scene.add.container(x, y);
  const r = 22;
  const inner = w - r * 2;
  const g = scene.add.graphics();
  const knobShadow = scene.add.circle(0, 3, r, 0x000000, 0.45);
  const knob = scene.add.circle(0, 0, r, 0xffffff);
  let v = value;
  const draw = () => {
    g.clear();
    g.fillStyle(COLORS.track, 1).fillRoundedRect(-inner / 2, -6, inner, 12, 6);
    g.fillStyle(COLORS.gold, 1).fillRoundedRect(-inner / 2, -6, Math.max(12, inner * v), 12, 6);
    knob.x = knobShadow.x = -inner / 2 + inner * v;
  };
  draw();
  c.add([g, knobShadow, knob]);
  const hit = scene.add.rectangle(0, 0, w, 56, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
  c.add(hit);
  const setFromPointer = (p: Phaser.Input.Pointer) => {
    const local = p.x - c.getBounds().centerX;
    const scale = c.parentContainer ? c.parentContainer.scaleX : 1;
    v = Phaser.Math.Clamp(local / scale / inner + 0.5, 0, 1);
    draw();
    onChange(v);
  };
  let dragging = false;
  hit.on('pointerdown', (p: Phaser.Input.Pointer) => {
    dragging = true;
    setFromPointer(p);
  });
  scene.input.on('pointermove', (p: Phaser.Input.Pointer) => dragging && p.isDown && setFromPointer(p));
  scene.input.on('pointerup', () => (dragging = false));
  return c;
}

/** ★ LV · gems · coins pill, top-right of meta screens; re-renders on profile change. */
export function makeProfileBadge(scene: Phaser.Scene, rightX: number, y: number) {
  const c = scene.add.container(0, y);
  const bg = scene.add.graphics();
  const star = scene.add.image(0, 0, 'star').setDisplaySize(40, 40);
  const lv = scene.add.text(0, 0, '', plainLabel(30, CSS.gold)).setOrigin(0, 0.5);
  const gem = scene.add.image(0, 0, 'gem').setDisplaySize(38, 38);
  const gems = scene.add.text(0, 0, '', gameLabel(30)).setOrigin(0, 0.5);
  const coin = scene.add.image(0, 0, 'coin').setDisplaySize(40, 40);
  const coins = scene.add.text(0, 0, '', gameLabel(30)).setOrigin(0, 0.5);
  c.add([bg, star, lv, gem, gems, coin, coins]);
  const render = () => {
    lv.setText(`LV ${profile.level}`);
    gems.setText(formatNumber(profile.gems));
    coins.setText(formatNumber(profile.coins));
    const pad = 28;
    const gap = 36;
    let x = pad;
    const place = (icon: Phaser.GameObjects.Image, text: Phaser.GameObjects.Text) => {
      icon.setPosition(x + 20, 0);
      x += 40 + 10;
      text.setPosition(x, -2);
      x += text.width + gap;
    };
    place(star, lv);
    place(gem, gems);
    place(coin, coins);
    const w = x - gap + pad;
    bg.clear();
    bg.fillStyle(0x000000, 0.35).fillRoundedRect(0, -34 + 5, w, 68, 34);
    bg.fillStyle(COLORS.ink, 0.88).fillRoundedRect(0, -34, w, 68, 34);
    bg.lineStyle(3, COLORS.gold, 0.55).strokeRoundedRect(0, -34, w, 68, 34);
    c.x = rightX - w;
  };
  render();
  const off = onProfileChanged(render);
  c.once(Phaser.GameObjects.Events.DESTROY, off);
  return c;
}

export function toast(scene: Phaser.Scene, text: string, color = CSS.white) {
  const t = scene.add.text(GAME_W / 2, GAME_H * 0.82, text, gameLabel(40, color)).setOrigin(0.5).setDepth(500).setAlpha(0);
  scene.tweens.add({
    targets: t,
    alpha: 1,
    y: GAME_H * 0.78,
    duration: 200,
    yoyo: true,
    hold: 1300,
    onComplete: () => t.destroy(),
  });
}

/** Toasts queued across a scene restart (a restart destroys anything shown before it). */
const queuedToasts = new Map<string, [string, string]>();

/** Show a toast after the scene's next restart (e.g. one a modal's close triggers). */
export function queueToast(scene: Phaser.Scene, text: string, color = CSS.white) {
  queuedToasts.set(scene.sys.settings.key, [text, color]);
}

/** Restart the scene to redraw it, then show the toast on the fresh screen. */
export function restartWithToast(scene: Phaser.Scene, text: string, color = CSS.white) {
  queueToast(scene, text, color);
  scene.scene.restart();
}

/** Called from a scene's create(): shows a toast queued by restartWithToast. */
export function showQueuedToast(scene: Phaser.Scene) {
  const q = queuedToasts.get(scene.sys.settings.key);
  if (!q) return;
  queuedToasts.delete(scene.sys.settings.key);
  toast(scene, q[0], q[1]);
}

/** Small "x / y" Inter caption helper used by cards. */
export const caption = (scene: Phaser.Scene, x: number, y: number, s: string, size = 22, color = CSS.tertiary) =>
  scene.add.text(x, y, s, bodyText(size, color)).setOrigin(0.5);

/** An archer's portrait (placeholder archers are tinted versions of the two painted ones). */
export function archerAvatar(scene: Phaser.Scene, x: number, y: number, id: ArcherId, size: number) {
  const def = ARCHERS[id];
  const img = scene.add.image(x, y, def.avatar).setDisplaySize(size, size);
  if (def.tint !== null) img.setTint(def.tint);
  return img;
}

/** Rounded progress pill with "value / goal" (or MAX) centred on it. */
export function progressPill(scene: Phaser.Scene, x: number, y: number, w: number, h: number, value: number, goal: number | null, label?: string) {
  const c = scene.add.container(x, y);
  const g = scene.add.graphics();
  g.fillStyle(ROYAL.insetHex, 1).fillRoundedRect(-w / 2, -h / 2, w, h, h / 2);
  g.lineStyle(2, 0x000000, 0.35).strokeRoundedRect(-w / 2, -h / 2, w, h, h / 2);
  const pct = goal === null ? 1 : Math.min(1, value / goal);
  const color = goal === null ? COLORS.gold : pct >= 1 ? COLORS.success : COLORS.gem;
  g.fillStyle(color, 1).fillRoundedRect(-w / 2 + 3, -h / 2 + 3, Math.max(h - 6, (w - 6) * pct), h - 6, (h - 6) / 2);
  c.add([g, scene.add.text(0, -1, label ?? (goal === null ? 'MAX' : `${value} / ${goal}`), gameLabel(Math.round(h * 0.7))).setOrigin(0.5)]);
  return c;
}

export type CardState = 'owned' | 'upgradable' | 'locked';

/** Cricket League-style collectible card: baked portrait plate + level badge + name + progress. */
export function archerCard(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  id: ArcherId,
  o: { state: CardState; level: number; cards: number; goal: number | null; inUse: boolean; footer?: string },
) {
  const def = ARCHERS[id];
  const locked = o.state === 'locked';
  const c = scene.add.container(x, y) as Phaser.GameObjects.Container & { hit: Phaser.GameObjects.Rectangle };
  const plate = scene.add.image(0, 0, archerCardTexture(scene, id, w, h, locked)).setOrigin(0.5, h / 2 / (h + 10));
  c.add(plate);
  if (o.inUse) {
    const ring = scene.add.graphics();
    ring.lineStyle(6, COLORS.gold, 1).strokeRoundedRect(-w / 2 - 5, -h / 2 - 5, w + 10, h + 10, 26);
    c.add(ring);
    const tag = addPanel(scene, 0, -h / 2 - 4, 120, 34, { top: '#5bd980', bottom: '#258f44', radius: 10, border: 2, borderColor: '#ffffff', shadow: false });
    c.add([tag, scene.add.text(0, -h / 2 - 5, 'IN USE', gameLabel(20)).setOrigin(0.5)]);
  }
  // level badge, top-right (ink tab)
  if (!locked) {
    const badge = scene.add.graphics();
    badge.fillStyle(COLORS.ink, 0.92).fillRoundedRect(w / 2 - 74, -h / 2 + 4, 70, 52, { tl: 0, tr: 18, bl: 16, br: 0 });
    c.add([badge, scene.add.text(w / 2 - 39, -h / 2 + 30, String(o.level), gameLabel(34)).setOrigin(0.5)]);
  }
  if (def.rarity !== 'common') {
    c.add(scene.add.text(-w / 2 + 16, -h / 2 + 22, def.rarity.toUpperCase(), gameLabel(20)).setOrigin(0, 0.5));
  }
  if (locked) c.add(scene.add.image(0, -h / 2 + (h - CARD_STRIP) / 2, 'lock').setDisplaySize(72, 72).setAlpha(0.9));
  const stripY = h / 2 - CARD_STRIP;
  c.add(scene.add.text(0, stripY + 28, def.name, gameLabel(30)).setOrigin(0.5));
  if (o.state === 'upgradable') {
    const up = addPanel(scene, 0, stripY + 68, w - 40, 34, { top: '#7be35a', bottom: '#2f9e2a', radius: 17, border: 2, borderColor: '#ffffff', shadow: false });
    c.add([up, scene.add.text(0, stripY + 67, 'UPGRADE ▲', gameLabel(22)).setOrigin(0.5)]);
  } else {
    c.add(progressPill(scene, 0, stripY + 68, w - 40, 30, o.cards, o.goal, o.footer));
  }
  c.hit = scene.add.rectangle(0, 0, w, h, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
  c.add(c.hit);
  return c;
}

export interface ShopTileSpec {
  title: string;
  amount?: string;
  art: (c: Phaser.GameObjects.Container) => void;
  price: string;
  priceIcon?: string;
  onBuy: () => void;
  bonus?: string;
  flag?: string;
  sold?: boolean;
  titleColor?: string;
}

/** Bright shop tile: title, optional amount, art, green price button; ribbon/flag/sold states. */
export function shopTile(scene: Phaser.Scene, x: number, y: number, w: number, h: number, s: ShopTileSpec) {
  const c = scene.add.container(x, y);
  c.add(addPanel(scene, 0, 0, w, h, TILE));
  c.add(scene.add.text(0, -h / 2 + 32, s.title, gameLabel(26, s.titleColor ?? CSS.white)).setOrigin(0.5));
  if (s.amount) c.add(scene.add.text(0, -h / 2 + 72, s.amount, gameLabel(36)).setOrigin(0.5));
  s.art(c);
  if (s.bonus) c.add(addRibbon(scene, w / 2 - 44, -h / 2 + 22, s.bonus));
  if (s.flag) c.add(addFlag(scene, -w / 2 + 70, h / 2 - 104, s.flag));
  if (s.sold) {
    c.add(scene.add.rectangle(0, 0, w, h, 0x000000, 0.5));
    c.add(scene.add.text(0, 0, 'SOLD', gameLabel(60, CSS.secondary)).setOrigin(0.5).setAngle(-10));
    return c;
  }
  c.add(makeButton(scene, 0, h / 2 - 48, Math.min(w - 40, 280), 72, s.price, s.onBuy, { skin: 'lime', size: 30, icon: s.priceIcon }));
  return c;
}

/** Raised Cricket League tabs. x = left edge, y = centre. */
export function tabStrip(scene: Phaser.Scene, x: number, y: number, labels: string[], active: number, onPick: (i: number) => void) {
  const c = scene.add.container(x, y);
  let cx = 0;
  labels.forEach((label, i) => {
    const on = i === active;
    const t = scene.add.text(0, 0, label, gameLabel(28, on ? CSS.white : CSS.secondary)).setOrigin(0.5);
    const w = Math.max(220, t.width + 60);
    const h = on ? 70 : 62;
    const tab = addPanel(scene, cx + w / 2, on ? -4 : 0, w, h, on
      ? { ...PANEL, top: '#6fb0ff', bottom: '#2f78e0', radius: 18 }
      : { ...PANEL, top: '#1f4ea8', bottom: '#173d86', radius: 18, borderColor: 'rgba(255,255,255,0.35)', highlight: undefined });
    t.setPosition(cx + w / 2, on ? -6 : -2);
    c.add([tab, t]);
    if (!on) {
      tab.setInteractive({ useHandCursor: true }).on('pointerup', () => {
        Sfx.click();
        onPick(i);
      });
    }
    cx += w + 12;
  });
  return c;
}

/** ★ LV · gems (+) · coins (+) — separate dark pills, top-right of meta screens. */
export function currencyBar(scene: Phaser.Scene, rightX: number, y: number, onPlus?: () => void) {
  const c = scene.add.container(0, y);
  const build = () => {
    c.removeAll(true);
    let x = 0;
    const pill = (icon: string, text: string, color: string, plus: boolean) => {
      const t = scene.add.text(0, 0, text, gameLabel(30, color)).setOrigin(1, 0.5);
      const w = Math.max(150, t.width + 110 + (plus ? 40 : 0));
      const g = scene.add.graphics();
      g.fillStyle(0x000000, 0.3).fillRoundedRect(x, -28 + 4, w, 56, 28);
      g.fillStyle(ROYAL.navBgHex, 0.92).fillRoundedRect(x, -28, w, 56, 28);
      g.lineStyle(2, 0xffffff, 0.18).strokeRoundedRect(x, -28, w, 56, 28);
      const img = scene.add.image(x + 30, 0, icon).setDisplaySize(52, 52);
      t.setPosition(x + w - (plus ? 58 : 22), -2);
      c.add([g, img, t]);
      if (plus) {
        const p = scene.add.graphics();
        p.fillStyle(0x3bb54a, 1).fillRoundedRect(x + w - 48, -22, 44, 44, 10);
        p.fillStyle(0xffffff, 1).fillRect(x + w - 34, -3, 16, 6).fillRect(x + w - 29, -8, 6, 16);
        c.add(p);
        const hit = scene.add.rectangle(x + w - 26, 0, 56, 56, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
        hit.on('pointerup', () => {
          Sfx.click();
          onPlus?.();
        });
        c.add(hit);
      }
      x += w + 16;
    };
    pill('star', `LV ${profile.level}`, CSS.gold, false);
    pill('gem', formatNumber(profile.gems), CSS.white, !!onPlus);
    pill('coin', formatNumber(profile.coins), CSS.white, !!onPlus);
    c.x = rightX - (x - 16);
  };
  build();
  const off = onProfileChanged(build);
  c.once(Phaser.GameObjects.Events.DESTROY, off);
  return c;
}
