import Phaser from 'phaser';
import { GAME_H, GAME_W } from '../config';
import { Sfx } from '../audio/sfx';
import { formatNumber, onProfileChanged, profile } from '../state/save';
import { ARCHERS, ArcherId } from '../economy/data';
import { bodyText, COLORS, CSS, gameLabel, plainLabel } from './theme';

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
  const dim = scene.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W, GAME_H, 0x000000, 0.92).setInteractive();
  const content = scene.add.container(GAME_W / 2, GAME_H / 2);
  const panel = scene.add.nineslice(0, 0, 'panel_modal', undefined, w, h, 72, 72, 72, 72);
  const headerY = -h / 2 + 72 + 30;
  const titleText = scene.add.text(0, headerY, title, gameLabel(52)).setOrigin(0.5);
  content.add([panel, titleText]);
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
  const closeBtn = makeIconButton(scene, w / 2 - 72 - 30, headerY, 'close', 60, close);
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
