import Phaser from 'phaser';
import { GAME_H, GAME_W } from '../config';
import { Sfx } from '../audio/sfx';
import { formatNumber, onProfileChanged, profile } from '../state/save';
import { ARCHERS, ArcherId, Rarity, RARITY_STYLE } from '../economy/data';
import { bodyText, COLORS, CSS, gameLabel, PANEL, plainLabel, RARITY_FRAME, ROYAL, TILE } from './theme';
import { addFlag, addPanel, addRibbon, archerCardTexture, ButtonColors, buttonTexture, CARD_STRIP, loadPhoto, profileTileTexture } from './paint';
import { account } from '../account/account';
import { BLEED_X, BLEED_Y, screenEdges } from './view';
import { buttonCase } from './textCase';
import { addShine, Shine } from './shine';

export type ButtonSkin = 'lime' | 'gold' | 'primary' | 'success' | 'danger';

export interface Button extends Phaser.GameObjects.Container {
  setLabel(text: string): void;
  setEnabled(on: boolean): void;
}

/** Button colours per skin (Cricket League-style flat plates), plus the grey "can't use" state. */
const BUTTON_COLORS: Record<ButtonSkin | 'off', ButtonColors> = {
  lime: { top: '#8fd94d', body: '#6cc02f', lip: '#3f8a1c', line: '#25560f' },
  success: { top: '#62d47f', body: '#36b45a', lip: '#1f7a3a', line: '#124d24' },
  gold: { top: '#ffd45c', body: '#f5ad1f', lip: '#c2760c', line: '#7a4a06' },
  primary: { top: '#57a8ff', body: '#2f80e6', lip: '#1b52a8', line: '#0f3270' },
  danger: { top: '#ff7b6b', body: '#e6432f', lip: '#a82a1b', line: '#6a160c' },
  off: { top: '#c3c8d1', body: '#a6acb7', lip: '#757c89', line: '#4a505b' },
};

/** White, rounded label with a soft outline in the button's own dark colour. */
function buttonLabel(size: number, line: string): Phaser.Types.GameObjects.Text.TextStyle {
  return {
    ...gameLabel(size),
    stroke: line,
    strokeThickness: Math.max(2, Math.round(size * 0.08)),
    shadow: { offsetX: 0, offsetY: Math.max(2, Math.round(size * 0.06)), color: line, blur: 0, fill: true, stroke: true },
  };
}

/**
 * Cricket League-style button: a drawn plate (paint.buttonTexture) with a white rounded label and
 * optional icon. `price` makes it two lines — the label on top, an icon + amount underneath
 * ("Upgrade" / coin 150,000). Disabled buttons turn grey rather than fading. `shine` adds the
 * periodic light sweep (ui/shine.ts).
 */
export function makeButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  onClick: () => void,
  opts: { skin?: ButtonSkin; size?: number; icon?: string; iconScale?: number; price?: { text: string; icon?: string; inline?: boolean }; shine?: boolean } = {},
): Button {
  const skin = opts.skin ?? 'lime';
  const c = scene.add.container(x, y) as Button;
  const lipH = Math.max(4, Math.round(h * 0.1));
  // The label centres on the face, i.e. above the lip.
  const faceY = -lipH / 2;
  const plate = scene.add.image(0, 0, buttonTexture(scene, w, h, BUTTON_COLORS[skin]));
  // Sentence-case labels have short lowercase letters, so they run ~20% larger than the old CAPS.
  const size = Math.min(Math.round((opts.size ?? h * 0.4) * 1.2), Math.round(h * 0.5));
  const text = scene.add.text(0, faceY, buttonCase(label), buttonLabel(opts.price && !opts.price.inline ? Math.round(size * 0.8) : size, BUTTON_COLORS[skin].line)).setOrigin(0.5);
  c.add([plate, text]);
  const extras: Phaser.GameObjects.GameObject[] = [];
  const layoutRow = (icon: Phaser.GameObjects.Image, t: Phaser.GameObjects.Text, rowY: number, iconSize: number) => {
    const total = iconSize + 10 + t.width;
    icon.setPosition(-total / 2 + iconSize / 2, rowY);
    t.setPosition(icon.x + iconSize / 2 + 10 + t.width / 2, rowY);
  };
  if (opts.price?.inline) {
    // One row: label, icon, amount — shrunk to fit the plate.
    const amount = scene.add.text(0, faceY, opts.price.text, buttonLabel(size, BUTTON_COLORS[skin].line)).setOrigin(0.5);
    const iconSize = size * 1.05;
    const icon = opts.price.icon ? scene.add.image(0, faceY, opts.price.icon).fitSize(iconSize) : null;
    c.add(icon ? [amount, icon] : [amount]);
    const gap = 18;
    const parts = [text, ...(icon ? [icon] : []), amount];
    const widths = parts.map((o) => (o === icon ? iconSize : (o as Phaser.GameObjects.Text).width));
    const total = widths.reduce((a, b) => a + b, 0) + gap * (parts.length - 1) * 0.6;
    const k = Math.min(1, (w - 32) / total);
    let left = (-total * k) / 2;
    parts.forEach((o, i) => {
      const wi = widths[i] * k;
      const g = o as Phaser.GameObjects.Image | Phaser.GameObjects.Text;
      g.setScale(g.scaleX * k).setPosition(left + wi / 2, faceY);
      left += wi + gap * 0.6 * k;
    });
  } else if (opts.price) {
    // Two lines: label on top, icon + amount below.
    const lineH = (h - lipH) * 0.26;
    text.setY(faceY - lineH);
    const amount = scene.add.text(0, faceY + lineH, opts.price.text, buttonLabel(size, BUTTON_COLORS[skin].line)).setOrigin(0.5);
    c.add(amount);
    extras.push(amount);
    if (opts.price.icon) {
      const iconSize = size * 1.05;
      const icon = scene.add.image(0, 0, opts.price.icon).fitSize(iconSize);
      c.add(icon);
      extras.push(icon);
      layoutRow(icon, amount, faceY + lineH, iconSize);
    }
  } else if (opts.icon) {
    const iconSize = h * 0.48 * (opts.iconScale ?? 1);
    const icon = scene.add.image(0, 0, opts.icon).fitSize(iconSize);
    c.add(icon);
    extras.push(icon);
    layoutRow(icon, text, faceY, iconSize);
  }
  // Never spill past the plate: shrink a long label (and its icon) to fit.
  const content = opts.price?.inline ? 0 : extras.length && !opts.price ? text.width + h * 0.48 * (opts.iconScale ?? 1) + 10 : text.width;
  const room = w - 32;
  if (content > room) [text, ...(opts.price ? [] : extras)].forEach((o) => {
    const k = room / content;
    const t = o as Phaser.GameObjects.Image | Phaser.GameObjects.Text;
    t.setScale(t.scaleX * k, t.scaleY * k).setX(t.x * k);
  });
  c.setSize(w, h);
  // A glint sweeps across the plate every few seconds (opt-in, for the main calls to action).
  const shine: Shine | null = opts.shine ? addShine(scene, c, w, h, { radius: Math.min(h * 0.22, 22) }) : null;
  let enabled = true;
  plate.setInteractive({ useHandCursor: true });
  plate.on('pointerdown', () => {
    if (!enabled) return;
    scene.tweens.add({ targets: c, scale: 0.95, duration: 60 });
  });
  plate.on('pointerout', () => scene.tweens.add({ targets: c, scale: 1, duration: 80 }));
  plate.on('pointerup', () => {
    if (!enabled) return;
    scene.tweens.add({ targets: c, scale: 1, duration: 90, ease: 'Back.Out' });
    Sfx.click();
    onClick();
  });
  c.setLabel = (t: string) => text.setText(buttonCase(t));
  c.setEnabled = (on: boolean) => {
    enabled = on;
    shine?.setActive(on);
    // Grey plate, like Cricket League's not-ready buttons; the label stays readable.
    const colors = BUTTON_COLORS[on ? skin : 'off'];
    plate.setTexture(buttonTexture(scene, w, h, colors));
    [text, ...extras].forEach((o) => {
      if (o instanceof Phaser.GameObjects.Text) o.setStroke(colors.line, o.style.strokeThickness).setShadowColor(colors.line);
      else (o as Phaser.GameObjects.Image).setAlpha(on ? 1 : 0.6);
    });
  };
  return c;
}

/** Round dark disc with an icon — close, settings, pause. */
export function makeIconButton(scene: Phaser.Scene, x: number, y: number, icon: string, size: number, onClick: () => void) {
  const c = scene.add.container(x, y);
  const shadow = scene.add.circle(0, 4, size / 2, 0x000000, 0.35);
  const disc = scene.add.circle(0, 0, size / 2, COLORS.ink, 0.85).setStrokeStyle(3, 0xffffff, 0.12);
  const img = scene.add.image(0, 0, icon).fitSize(size * 0.5);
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

/**
 * Popup close button, Cricket League style: a chunky white ✕ with a soft dark outline and drop
 * shadow, no plate. The tap target is larger than the glyph so it's easy to hit on a phone.
 */
export function closeButton(scene: Phaser.Scene, x: number, y: number, onClick: () => void, size = 56) {
  const c = scene.add.container(x, y).setName('close'); // named so the E2E tests (e2e/helpers.ts tapNamed) can find it
  const arm = size;
  const thick = Math.round(size * 0.26);
  // Draw a "+" and rotate the graphics 45° — a plus of rounded bars becomes a clean ✕.
  const plus = (g: Phaser.GameObjects.Graphics, pad: number, color: number, alpha: number, dy = 0) => {
    g.fillStyle(color, alpha);
    const L = arm + pad * 2;
    const T = thick + pad * 2;
    g.fillRoundedRect(-L / 2, -T / 2 + dy, L, T, T / 2);
    g.fillRoundedRect(-T / 2, -L / 2 + dy, T, L, T / 2);
  };
  const shadow = scene.add.graphics().setPosition(0, 5).setAngle(45);
  plus(shadow, 4, 0x000000, 0.35);
  const glyph = scene.add.graphics().setAngle(45);
  plus(glyph, 4, 0x0b1d4a, 0.9);
  plus(glyph, 0, 0xffffff, 1);
  const hit = scene.add.rectangle(0, 0, size * 1.8, size * 1.8, 0x000000, 0.001);
  c.add([shadow, glyph, hit]);
  hit.setInteractive({ useHandCursor: true });
  hit.on('pointerdown', () => scene.tweens.add({ targets: c, scale: 0.85, duration: 60 }));
  hit.on('pointerout', () => scene.tweens.add({ targets: c, scale: 1, duration: 80 }));
  hit.on('pointerup', () => {
    scene.tweens.add({ targets: c, scale: 1, duration: 90 });
    Sfx.click();
    onClick();
  });
  return c;
}

/**
 * Back button, Cricket League style: a blue rounded-square plate (same plate as the buttons)
 * with a white left-pointing triangle. Bottom-left on full-screen pages.
 */
export function backButton(scene: Phaser.Scene, x: number, y: number, onClick: () => void, size = 104) {
  const c = scene.add.container(x, y).setName('back');
  const h = Math.round(size * 0.94);
  const plate = scene.add.image(0, 0, buttonTexture(scene, size, h, BUTTON_COLORS.primary));
  const lip = Math.max(4, Math.round(h * 0.1));
  const r = size * 0.22;
  const cy = -lip / 2;
  const tri = scene.add.graphics();
  // Soft dark outline under the white triangle, like the plate's own outline.
  tri.fillStyle(Phaser.Display.Color.HexStringToColor(BUTTON_COLORS.primary.line).color, 0.6);
  tri.fillTriangle(-r - 4, cy + 3, r + 2, cy - r - 4 + 3, r + 2, cy + r + 4 + 3);
  tri.fillStyle(0xffffff, 1);
  tri.fillTriangle(-r, cy, r, cy - r, r, cy + r);
  c.add([plate, tri]);
  plate.setInteractive({ useHandCursor: true });
  plate.on('pointerdown', () => scene.tweens.add({ targets: c, scale: 0.92, duration: 60 }));
  plate.on('pointerout', () => scene.tweens.add({ targets: c, scale: 1, duration: 80 }));
  plate.on('pointerup', () => {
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
/** Open popups, newest last — the Android back button closes the top one (src/native/back.ts). */
const openModals: (() => void)[] = [];
const forget = (close: () => void) => {
  const i = openModals.indexOf(close);
  if (i >= 0) openModals.splice(i, 1);
};
export const hasOpenModal = () => openModals.length > 0;
/**
 * Register a full-screen overlay that isn't built with makeModal/makeSheet so the Android back
 * button closes it too. Returns the unregister function — call it when the overlay closes.
 */
export function trackOverlay(scene: Phaser.Scene, close: () => void) {
  openModals.push(close);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => forget(close));
  return () => forget(close);
}
/** Closes the most recent popup; false when none is open. */
export function closeTopModal() {
  const close = openModals[openModals.length - 1];
  close?.();
  return !!close;
}

/** `bare` drops the title band, for popups that put their own art and title at the top (chest info). */
export function makeModal(scene: Phaser.Scene, w: number, h: number, title: string, onClosed?: () => void, depth = 100, bare = false): Modal {
  const root = scene.add.container(0, 0).setDepth(depth);
  const dim = scene.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W + 2 * BLEED_X, GAME_H + 2 * BLEED_Y, 0x000000, 0.7).setInteractive();
  const content = scene.add.container(GAME_W / 2, GAME_H / 2);
  const panel = addPanel(scene, 0, 0, w, h, { ...PANEL, radius: 36, border: 5 });
  const headerY = -h / 2 + 64;
  const band = addPanel(scene, 0, headerY - 4, w - 10, 84, { top: '#1b3f8f', bottom: '#16306b', radius: 30, border: 0, borderColor: 'rgba(0,0,0,0)', shadow: false });
  const titleText = scene.add.text(0, headerY, title, gameLabel(52, CSS.goldTitle)).setOrigin(0.5);
  content.add(bare ? [panel] : [panel, band, titleText]);
  if (bare) {
    band.destroy();
    titleText.destroy();
  }
  root.add([dim, content]);

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    forget(close);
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
  openModals.push(close);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => forget(close));
  // Top-right corner, inside the panel — like Cricket League's popups.
  const closeBtn = closeButton(scene, w / 2 - 54, -h / 2 + 54, close, bare ? 52 : 48);
  content.add(closeBtn);
  // A double tap's second tap lands on the dim straight away: don't let it close what just opened.
  const openedAt = scene.time.now;
  dim.on('pointerup', () => scene.time.now - openedAt > 250 && close());

  content.setScale(0.9).setAlpha(0);
  // Not 0: Phaser skips invisible objects when hit-testing, so a fully transparent dim let taps
  // through to the button underneath for the whole fade-in — repeat taps stacked copies of the
  // same popup (QA B16). 0.01 looks the same and blocks from the first frame.
  dim.setAlpha(0.01);
  scene.tweens.add({ targets: content, scale: 1, alpha: 1, duration: 200, ease: 'Back.Out' });
  scene.tweens.add({ targets: dim, alpha: 1, duration: 160 });
  return { root, content, headerY, close };
}

/**
 * Full-screen page over the current scene (Settings): royal-blue backdrop to the real screen
 * edges, gold title at the top, back button bottom-left. Android back / the back button close it.
 * Content is laid out in the 1920×1080 safe area (`content` is at the world origin).
 */
export function makeSheet(scene: Phaser.Scene, title: string, onClosed?: () => void, depth = 100): Modal {
  const root = scene.add.container(0, 0).setDepth(depth);
  const bg = scene.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W + 2 * BLEED_X, GAME_H + 2 * BLEED_Y, 0x173a8f, 1).setInteractive();
  const glow = scene.add.image(GAME_W / 2, -40, 'glow').setDisplaySize(1800, 700).setAlpha(0.25).setTint(0x6fb0ff);
  const content = scene.add.container(0, 0);
  const edge = screenEdges(scene);
  const headerY = edge.top + 80;
  content.add(scene.add.text(GAME_W / 2, headerY, title, gameLabel(60, CSS.goldTitle)).setOrigin(0.5));
  content.add(scene.add.rectangle(GAME_W / 2, headerY + 46, 520, 3, 0xffffff, 0.25));
  root.add([bg, glow, content]);

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    forget(close);
    scene.tweens.add({ targets: root, alpha: 0, duration: 140, onComplete: () => {
      root.destroy();
      onClosed?.();
    } });
  };
  openModals.push(close);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => forget(close));
  root.add(backButton(scene, edge.left + 80, edge.bottom - 80, close));
  root.setAlpha(0.01); // not 0: an invisible page doesn't block taps while it fades in (QA B16)
  scene.tweens.add({ targets: root, alpha: 1, duration: 160 });
  return { root, content, headerY, close };
}

/** A settings-style row: dark rounded bar with a label on the left; put the control on the right. */
export function listRow(scene: Phaser.Scene, x: number, y: number, w: number, label: string, h = 72) {
  const c = scene.add.container(x, y);
  const g = scene.add.graphics();
  g.fillStyle(0x0e1f4f, 0.75).fillRoundedRect(-w / 2, -h / 2, w, h, 14);
  c.add([g, scene.add.text(-w / 2 + 24, 0, label, plainLabel(28)).setOrigin(0, 0.5)]);
  return c;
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
  // The slider drags on its own, so a scroll list must not take its presses.
  const hit = scene.add.rectangle(0, 0, w, 56, 0xffffff, 0.001).setInteractive({ useHandCursor: true }).setData('noScroll', true);
  c.add(hit);
  const setFromPointer = (p: Phaser.Input.Pointer) => {
    const local = p.worldX - c.getBounds().centerX;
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

/** A short message near the bottom, on a dark pill so it stays readable over cards and buttons. */
export function toast(scene: Phaser.Scene, text: string, color = CSS.white) {
  const label = scene.add.text(0, 0, text, gameLabel(40, color)).setOrigin(0.5);
  const w = label.width + 72;
  const h = label.height + 28;
  const pill = scene.add.graphics();
  pill.fillStyle(COLORS.ink, 0.88).fillRoundedRect(-w / 2, -h / 2, w, h, h / 2);
  pill.lineStyle(3, 0xffffff, 0.22).strokeRoundedRect(-w / 2, -h / 2, w, h, h / 2);
  const t = scene.add.container(GAME_W / 2, GAME_H * 0.82, [pill, label]).setDepth(500).setAlpha(0);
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

/**
 * Square profile tile for the header: the Google account photo when signed in with Google, else
 * the current archer's portrait, with the level star on its corner. Swaps to the photo when it
 * arrives (sign-in finishes after HOME is drawn).
 */
export function profileTile(scene: Phaser.Scene, x: number, y: number, size: number, onClick: () => void) {
  const c = scene.add.container(x, y);
  const archerKey = profileTileTexture(scene, size, profile.character, null);
  const img = scene.add.image(0, 0, archerKey);
  img.setOrigin(0.5, size / 2 / img.height);
  const star = scene.add.image(size * 0.38, size * 0.36, 'star').fitSize(50);
  const lv = scene.add.text(size * 0.38, size * 0.36 + 1, String(profile.level), gameLabel(profile.level >= 10 ? 20 : 24)).setOrigin(0.5);
  c.add([img, star, lv]);
  const off = account.on((s) => {
    const url = s.photoURL;
    if (!url) {
      if (img.scene) img.setTexture(archerKey);
      return;
    }
    void loadPhoto(url).then((photo) => {
      // Ignore a late load after the scene left or the account changed.
      if (photo && img.scene && account.state.photoURL === url) img.setTexture(profileTileTexture(scene, size, profile.character, { url, img: photo }));
    });
  });
  c.once(Phaser.GameObjects.Events.DESTROY, off);
  img.setInteractive({ useHandCursor: true });
  img.on('pointerdown', () => scene.tweens.add({ targets: c, scale: 0.92, duration: 60 }));
  img.on('pointerout', () => scene.tweens.add({ targets: c, scale: 1, duration: 80 }));
  img.on('pointerup', () => {
    scene.tweens.add({ targets: c, scale: 1, duration: 90 });
    Sfx.click();
    onClick();
  });
  return c;
}

/** Rounded progress pill with "value / goal" (or MAX) centred on it. */
export function progressPill(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  value: number,
  goal: number | null,
  label?: string,
  fill: number = COLORS.gem,
) {
  const c = scene.add.container(x, y);
  const g = scene.add.graphics();
  g.fillStyle(ROYAL.insetHex, 1).fillRoundedRect(-w / 2, -h / 2, w, h, h / 2);
  g.lineStyle(2, 0x000000, 0.35).strokeRoundedRect(-w / 2, -h / 2, w, h, h / 2);
  const pct = goal === null ? 1 : Math.min(1, value / goal);
  const color = goal === null ? COLORS.gold : pct >= 1 ? COLORS.success : fill;
  g.fillStyle(color, 1).fillRoundedRect(-w / 2 + 3, -h / 2 + 3, Math.max(h - 6, (w - 6) * pct), h - 6, (h - 6) / 2);
  c.add([g, scene.add.text(0, -1, label ?? (goal === null ? 'MAX' : `${value} / ${goal}`), gameLabel(Math.round(h * 0.7))).setOrigin(0.5)]);
  return c;
}

export type CardState = 'owned' | 'upgradable' | 'locked';

/** Card-progress fill: the rarity colour, except Common keeps the brighter gem blue (its steel reads as empty). */
export function rarityBarColor(r: Rarity): number {
  return r === 'common' ? COLORS.gem : Phaser.Display.Color.HexStringToColor(RARITY_FRAME[r]).color;
}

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
  const rarityHex = rarityBarColor(def.rarity);
  // level badge, top-right (ink tab) — big and bold, like the reference cards
  if (!locked) {
    const badge = scene.add.graphics();
    badge.fillStyle(COLORS.ink, 0.92).fillRoundedRect(w / 2 - 92, -h / 2 + 6, 86, 64, { tl: 0, tr: 16, bl: 18, br: 0 });
    c.add([badge, scene.add.text(w / 2 - 49, -h / 2 + 37, String(o.level), gameLabel(46)).setOrigin(0.5)]);
  }
  // rarity tab, top-left, in the rarity colour (Rare and above)
  if (def.rarity !== 'common') {
    const t = scene.add.text(0, 0, RARITY_STYLE[def.rarity].label, gameLabel(20)).setOrigin(0, 0.5);
    const tw = t.width + 26;
    const tab = scene.add.graphics();
    tab.fillStyle(rarityHex, 1).fillRoundedRect(-w / 2 + 6, -h / 2 + 6, tw, 36, { tl: 16, tr: 0, bl: 0, br: 14 });
    t.setPosition(-w / 2 + 19, -h / 2 + 23);
    c.add([tab, t]);
  }
  if (locked) c.add(scene.add.image(0, -h / 2 + (h - CARD_STRIP) / 2, 'lock').fitSize(80));
  const stripY = h / 2 - CARD_STRIP;
  c.add(scene.add.text(0, stripY + 28, def.name, gameLabel(30)).setOrigin(0.5));
  if (o.state === 'upgradable') {
    const up = addPanel(scene, 0, stripY + 68, w - 40, 34, { top: '#7be35a', bottom: '#2f9e2a', radius: 17, border: 2, borderColor: '#ffffff', shadow: false });
    c.add([up, scene.add.text(0, stripY + 67, 'UPGRADE ▲', gameLabel(22)).setOrigin(0.5)]);
  } else if (locked) {
    // Locked archers are bought with coins/gems; cards don't unlock them, so there is no progress to show.
    c.add(scene.add.text(0, stripY + 67, o.footer ?? 'LOCKED', gameLabel(22, CSS.gold)).setOrigin(0.5));
  } else {
    // "LV n" on the left, card progress in the rarity colour on the right
    c.add(scene.add.text(-w / 2 + 20, stripY + 67, `LV ${o.level}`, gameLabel(22, CSS.gold)).setOrigin(0, 0.5));
    c.add(progressPill(scene, 30, stripY + 68, w - 100, 30, o.cards, o.goal, o.footer, rarityHex));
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
  /** Background colour of a tab behind the title (hex), e.g. the rarity colour. */
  titleTag?: string;
}

/** Bright shop tile: title, optional amount, art, green price button; ribbon/flag/sold states. */
export function shopTile(scene: Phaser.Scene, x: number, y: number, w: number, h: number, s: ShopTileSpec) {
  const c = scene.add.container(x, y);
  c.add(addPanel(scene, 0, 0, w, h, TILE));
  const title = scene.add.text(0, -h / 2 + 32, s.title, gameLabel(26)).setOrigin(0.5);
  if (s.titleTag) {
    // Coloured tab behind the title (e.g. rarity), so the word stays white and readable.
    const tw = title.width + 36;
    const tag = scene.add.graphics();
    tag.fillStyle(Phaser.Display.Color.HexStringToColor(s.titleTag).color, 1).fillRoundedRect(-tw / 2, -h / 2 + 14, tw, 38, 19);
    c.add(tag);
  }
  c.add(title);
  if (s.amount) {
    const amt = scene.add.text(0, -h / 2 + 72, s.amount, gameLabel(36)).setOrigin(0.5);
    amt.setScale(Math.min(1, (w - 30) / amt.width)); // a long contents line shrinks to fit the tile
    c.add(amt);
  }
  s.art(c);
  if (s.bonus) c.add(addRibbon(scene, w / 2 - 44, -h / 2 + 22, s.bonus));
  // Centred between the art and the price button, so it covers neither.
  if (s.flag) c.add(addFlag(scene, 0, h / 2 - 140, s.flag));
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

/** Gems (+) · coins (+) — separate dark pills, top-right of meta screens. Level lives on the avatar (shell). */
export function currencyBar(scene: Phaser.Scene, rightX: number, y: number, onPlus?: () => void) {
  const c = scene.add.container(0, y);
  let width = 0;
  const build = () => {
    // Keep the bar's current right edge, which pinToEdge may have moved since it was first built.
    const right = width ? c.x + width : rightX;
    c.removeAll(true);
    let x = 0;
    const pill = (icon: string, text: string, color: string, plus: boolean) => {
      const t = scene.add.text(0, 0, text, gameLabel(30, color)).setOrigin(1, 0.5);
      const w = Math.max(130, t.width + 84 + (plus ? 48 : 0));
      const g = scene.add.graphics();
      g.fillStyle(0x000000, 0.3).fillRoundedRect(x, -28 + 4, w, 56, 28);
      g.fillStyle(ROYAL.navBgHex, 0.92).fillRoundedRect(x, -28, w, 56, 28);
      g.lineStyle(2, 0xffffff, 0.18).strokeRoundedRect(x, -28, w, 56, 28);
      const img = scene.add.image(x + 28, 0, icon).fitSize(48);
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
    // A refunded purchase can leave gems below zero (blocks gem spending until play earns it back).
    pill('gem', formatNumber(profile.gems), profile.gems < 0 ? CSS.danger : CSS.white, !!onPlus);
    pill('coin', formatNumber(profile.coins), CSS.white, !!onPlus);
    width = x - 16;
    c.x = right - width;
  };
  build();
  const off = onProfileChanged(build);
  c.once(Phaser.GameObjects.Events.DESTROY, off);
  return c;
}
