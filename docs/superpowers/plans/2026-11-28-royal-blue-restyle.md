# Royal-Blue Meta-Screen Restyle Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle Stick Archer's Phaser meta screens to a Cricket League-style royal-blue look (full-portrait archer cards, shop tiles with ribbons, currency pills, raised tabs) without touching gameplay.

**Architecture:** One new painter module (`src/ui/paint.ts`) bakes gradient panels, cards and tiles into cached Phaser canvas textures with the 2D canvas API. Phaser `Graphics.fillGradientStyle` doesn't apply to rounded rects, so we don't use it. Pure maths (texture keys, sprite crop, stat fractions) lives in `src/ui/paintMath.ts` and is unit-tested. Screens keep their logic and swap their hand-drawn boxes for the new widgets.

**Tech Stack:** TypeScript, Phaser 3.90 (canvas textures, containers), Vite, Vitest 2.1.

**Spec:** `docs/superpowers/specs/2026-11-28-royal-blue-restyle-design.md`

## Global Constraints

- Landscape stays at 1920 × 1080 (`GAME_W`, `GAME_H` in `src/config.ts`).
- In-match HUD (`src/scenes/GameScene.ts`), gameplay, economy rules and numbers, and `src/net/` are **not** changed.
- Rarity colours stay as in `RARITY_STYLE` (`src/economy/data.ts`): common steel, rare blue, epic purple, legendary orange.
- Palette tokens are exactly: `bgTop #2456b8`, `bgBottom #10265a`, `panelTop #2a63c4`, `panelBottom #1d4aa0`, `panelBorder #ffffff`, `panelHighlight #6fb0ff`, `inset #16306b`, `navBg #0e1a3d`.
- Rarity card gradients are exactly: common `#a9b8d6 → #5f6f93`, rare `#5aa6ff → #2462c9`, epic `#b878ff → #6a2fc4`, legendary `#ffc04a → #e0701a`.
- Labels keep `gameLabel` (Lilita One, ink stroke) and `bodyText` (Inter) from `src/ui/theme.ts`.
- No Miniclip art, names or layouts are copied. No Cricket League images go into the repo.
- Every task ends with `npm run typecheck` and `npm test` passing in `phaser-game/`.
- All commands run from `phaser-game/` unless stated.
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Browser check recipe (used by every UI task)

The dev server may already be running on port 5173. If not, start it with the `phaser-game` entry in
`.claude/launch.json`. Open `http://localhost:5173/?profile=restyle`. If the browser pane is
hidden, Phaser gets no animation frames, so pump the loop in the page:

```js
window.__pump = setInterval(() => { if (__game.loop.frame === window.__lastFrame) __game.loop.step(performance.now()); window.__lastFrame = __game.loop.frame; }, 30);
```

Jump to a scene with `__game.scene.getScenes(true)[0].scene.start('Archers')`. To give the test
profile resources:

```js
const k = 'stickarcher.profile.v1.restyle';
const p = JSON.parse(localStorage[k]);
p.coins = 200000;
p.gems = 2000;
localStorage[k] = JSON.stringify(p);
location.reload();
```

When finished, run `clearInterval(window.__pump)` and `localStorage.removeItem('stickarcher.profile.v1.restyle')`.

## File map

| File | Status | Responsibility |
|---|---|---|
| `src/ui/paintMath.ts` | create | Pure: `PanelStyle`, `panelKey`, `bustCrop`, `statFractions` |
| `src/ui/paintMath.test.ts` | create | Unit tests for the above |
| `src/ui/theme.ts` | modify | Royal-blue tokens, panel style presets, rarity gradients |
| `src/ui/paint.ts` | create | Canvas painters: `addPanel`, `addRibbon`, `addFlag`, `archerCardTexture` |
| `src/ui/portraits.ts` | create | `PORTRAIT_IDS` list (empty until approved art lands) |
| `src/ui/widgets.ts` | modify | `archerCard`, `shopTile`, `tabStrip`, `currencyBar`, `progressPill`; `makeModal` uses the royal panel; `makeProfileBadge` removed |
| `src/ui/shell.ts` | modify | Royal background, `currencyBar`, raised nav |
| `src/scenes/BootScene.ts` | modify | Load `portraits/<id>.png` for `PORTRAIT_IDS` |
| `src/scenes/ArchersScene.ts` | modify | Card grid + new detail modal |
| `src/scenes/ShopScene.ts` | modify | Tabs, `shopTile`s |
| `src/scenes/GoalsScene.ts` | modify | Tabs, reward rows |
| `src/scenes/MenuScene.ts` | modify | Tour panel, hero glow |
| `src/ui/chests.ts` | modify | Chest slot plates |
| `src/ui/modals.ts` | modify | Daily-reward cards |
| `src/scenes/MatchmakingScene.ts`, `src/scenes/ResultScene.ts` | modify | Royal overlay and panels, `currencyBar` |
| Docs (Task 11) | modify | `designs/DESIGN_CONSISTENCY.md`, `designs/moodboard_cl/README.md`, `Documentation/DECISIONS.md`, `phaser-game/README.md`, `Documentation/PROJECT_DOCUMENTATION.md` §3 |

---

### Task 1: Pure paint maths + theme tokens

**Files:**
- Create: `src/ui/paintMath.ts`
- Create: `src/ui/paintMath.test.ts`
- Modify: `src/ui/theme.ts` (append after `CSS`)

**Interfaces:**
- Produces: `PanelStyle`, `panelKey(w, h, s)`, `bustCrop(texW, texH)`, `statFractions(cur, top)` from `paintMath.ts`; `ROYAL`, `PANEL`, `INSET`, `TILE`, `RARITY_GRADIENT` from `theme.ts`.

- [ ] **Step 1: Write the failing test**

Create `src/ui/paintMath.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { bustCrop, panelKey, statFractions, type PanelStyle } from './paintMath';

const S: PanelStyle = { top: '#2a63c4', bottom: '#1d4aa0', radius: 24, border: 3, borderColor: '#ffffff' };

describe('panelKey', () => {
  it('is stable for the same size and style', () => {
    expect(panelKey(300, 200, S)).toBe(panelKey(300, 200, { ...S }));
  });
  it('rounds sizes so fractional layouts share a texture', () => {
    expect(panelKey(300.4, 199.6, S)).toBe(panelKey(300, 200, S));
  });
  it('differs when any style field differs', () => {
    expect(panelKey(300, 200, S)).not.toBe(panelKey(300, 200, { ...S, top: '#000000' }));
    expect(panelKey(300, 200, S)).not.toBe(panelKey(300, 200, { ...S, gloss: true }));
    expect(panelKey(300, 200, S)).not.toBe(panelKey(300, 200, { ...S, shadow: false }));
  });
});

describe('bustCrop', () => {
  it('takes a centred square from the top 45% of a sprite', () => {
    expect(bustCrop(360, 480)).toEqual({ sx: 72, sy: 0, sw: 216, sh: 216 });
  });
  it('never crops wider than the sprite', () => {
    expect(bustCrop(100, 480)).toEqual({ sx: 0, sy: 0, sw: 100, sh: 100 });
  });
});

describe('statFractions', () => {
  const top = { maxHp: 200, dmg: 2, drawTime: 1 };
  it('is 1 for the strongest archer', () => {
    expect(statFractions(top, top)).toEqual({ health: 1, damage: 1, speed: 1 });
  });
  it('scales health and damage linearly and speed by inverse draw time', () => {
    expect(statFractions({ maxHp: 100, dmg: 1, drawTime: 2 }, top)).toEqual({ health: 0.5, damage: 0.5, speed: 0.5 });
  });
  it('clamps to 0..1', () => {
    expect(statFractions({ maxHp: 400, dmg: 4, drawTime: 0.5 }, top)).toEqual({ health: 1, damage: 1, speed: 1 });
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/ui/paintMath.test.ts`
Expected: FAIL, "Failed to resolve import ./paintMath".

- [ ] **Step 3: Write the implementation**

Create `src/ui/paintMath.ts`:

```ts
/** Pure helpers behind src/ui/paint.ts — no Phaser import, so they're unit-testable. */

export interface PanelStyle {
  top: string;
  bottom: string;
  radius: number;
  border: number;
  borderColor: string;
  /** Thin lighter band along the top inner edge. */
  highlight?: string;
  /** White 12% sheen over the top half. */
  gloss?: boolean;
  /** Soft drop shadow under the panel (default on). */
  shadow?: boolean;
}

/** Texture-cache key: one baked texture per size + style. */
export function panelKey(w: number, h: number, s: PanelStyle): string {
  const parts = [s.top, s.bottom, s.radius, s.border, s.borderColor, s.highlight ?? '', s.gloss ? 1 : 0, s.shadow === false ? 0 : 1];
  return `pnl_${Math.round(w)}x${Math.round(h)}_${parts.join('_')}`;
}

/** Head-and-shoulders square from a standing sprite: centred, from the top 45% of its height. */
export function bustCrop(texW: number, texH: number) {
  const side = Math.min(texW, Math.round(texH * 0.45));
  return { sx: Math.round((texW - side) / 2), sy: 0, sw: side, sh: side };
}

export interface StatLine {
  maxHp: number;
  dmg: number;
  drawTime: number;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Stat-bar fill (0..1) against the strongest archer in the game. Speed = 1 / draw time. */
export function statFractions(cur: StatLine, top: StatLine) {
  return {
    health: clamp01(cur.maxHp / top.maxHp),
    damage: clamp01(cur.dmg / top.dmg),
    speed: clamp01(top.drawTime / cur.drawTime),
  };
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/ui/paintMath.test.ts`
Expected: PASS (8 tests).

- [ ] **Step 5: Add the theme tokens**

Append to `src/ui/theme.ts`, after the `CSS` block (keep every existing export):

```ts
import type { PanelStyle } from './paintMath';
import type { Rarity } from '../economy/data';

/** Royal-blue meta palette (spec 2026-11-28 §2). Strings: these feed the 2D canvas painter. */
export const ROYAL = {
  bgTop: '#2456b8',
  bgBottom: '#10265a',
  panelTop: '#2a63c4',
  panelBottom: '#1d4aa0',
  panelBorder: '#ffffff',
  panelHighlight: '#6fb0ff',
  inset: '#16306b',
  insetDeep: '#102552',
  navBg: '#0e1a3d',
  navBgHex: 0x0e1a3d,
  insetHex: 0x16306b,
} as const;

/** Raised royal panel — modals, cards, the tour panel. */
export const PANEL: PanelStyle = {
  top: ROYAL.panelTop,
  bottom: ROYAL.panelBottom,
  radius: 28,
  border: 4,
  borderColor: 'rgba(255,255,255,0.9)',
  highlight: ROYAL.panelHighlight,
};

/** Recessed plate — empty slots, rows, tracks. */
export const INSET: PanelStyle = {
  top: ROYAL.insetDeep,
  bottom: ROYAL.inset,
  radius: 22,
  border: 2,
  borderColor: 'rgba(111,176,255,0.35)',
  shadow: false,
};

/** Bright shop tile. */
export const TILE: PanelStyle = {
  top: '#4f9bff',
  bottom: '#2b6fd6',
  radius: 24,
  border: 4,
  borderColor: '#ffffff',
  gloss: true,
};

export const RARITY_GRADIENT: Record<Rarity, [string, string]> = {
  common: ['#a9b8d6', '#5f6f93'],
  rare: ['#5aa6ff', '#2462c9'],
  epic: ['#b878ff', '#6a2fc4'],
  legendary: ['#ffc04a', '#e0701a'],
};
```

Put the two `import type` lines at the top of the file, under `import Phaser from 'phaser';`.
Both are type-only, so they create no runtime import cycle.

- [ ] **Step 6: Typecheck and run all tests**

Run: `npm run typecheck && npm test`
Expected: no type errors; all tests pass (66 existing + 8 new).

- [ ] **Step 7: Commit**

```bash
git add src/ui/paintMath.ts src/ui/paintMath.test.ts src/ui/theme.ts
git commit -m "Add royal-blue theme tokens and pure paint helpers

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Canvas painter (`paint.ts`) and portrait list

**Files:**
- Create: `src/ui/paint.ts`
- Create: `src/ui/portraits.ts`
- Modify: `src/scenes/BootScene.ts` (preload)

**Interfaces:**
- Consumes: `PanelStyle`, `panelKey`, `bustCrop` (Task 1); `RARITY_GRADIENT` (Task 1); `ARCHERS`, `ArcherId` from `src/economy/data.ts`.
- Produces:
  - `addPanel(scene, x, y, w, h, style): Phaser.GameObjects.Image`. Centred at x,y; the shadow hangs below.
  - `addRibbon(scene, x, y, text, color?): Phaser.GameObjects.Container`. Corner ribbon centred at x,y.
  - `addFlag(scene, x, y, text): Phaser.GameObjects.Container`. Angled red "2X VALUE"-style flag.
  - `archerCardTexture(scene, id, w, h, locked): string`. Returns a texture key with the rarity gradient, portrait, bottom name strip and border baked in.
  - `PORTRAIT_IDS: ArcherId[]` from `portraits.ts`. Portrait textures are keyed `portrait_<id>`.

- [ ] **Step 1: Create `src/ui/portraits.ts`**

```ts
import type { ArcherId } from '../economy/data';

/**
 * Archers whose approved bust portrait is in public/assets/portraits/<id>.png.
 * Cards for every other archer crop the in-game idle sprite (paintMath.bustCrop).
 * Add an id here only after the owner approves its portrait (spec §5).
 */
export const PORTRAIT_IDS: ArcherId[] = [];
```

- [ ] **Step 2: Load the portraits in `BootScene.preload`**

In `src/scenes/BootScene.ts`, add the import:

```ts
import { PORTRAIT_IDS } from '../ui/portraits';
```

Then add this line after `for (const k of ICONS) this.load.image(k, \`icons/${k}.png\`);`:

```ts
    for (const id of PORTRAIT_IDS) this.load.image(`portrait_${id}`, `portraits/${id}.png`);
```

- [ ] **Step 3: Create `src/ui/paint.ts`**

```ts
import Phaser from 'phaser';
import { ARCHERS, ArcherId } from '../economy/data';
import { bustCrop, panelKey, PanelStyle } from './paintMath';
import { gameLabel, RARITY_GRADIENT, ROYAL } from './theme';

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

/** Draws src (optionally tinted, keeping its alpha) into a w×w square at (dx, dy). */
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
    const [top, bottom] = RARITY_GRADIENT[ARCHERS[id].rarity];
    const r = 22;
    const b = 4;
    paintPanel(ctx, W, H, { top, bottom, radius: r, border: b, borderColor: locked ? '#6b7590' : '#ffffff' });
    ctx.save();
    rr(ctx, b, b, W - 2 * b, H - 2 * b, r - b);
    ctx.clip();
    // soft light behind the head
    const glow = ctx.createRadialGradient(W / 2, H * 0.32, 10, W / 2, H * 0.32, W * 0.6);
    glow.addColorStop(0, 'rgba(255,255,255,0.35)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    const side = Math.min(W - 2 * b, H - CARD_STRIP);
    if (locked) ctx.filter = 'grayscale(1) brightness(0.55)';
    drawTinted(ctx, portraitSource(scene, id), (W - side) / 2, H - CARD_STRIP - side, side);
    ctx.filter = 'none';
    ctx.fillStyle = 'rgba(14,26,61,0.88)';
    ctx.fillRect(0, H - CARD_STRIP, W, CARD_STRIP);
    ctx.restore();
  });
}

/** Full-screen royal gradient overlay over the menu art. */
export function addRoyalBackdrop(scene: Phaser.Scene, w: number, h: number, alpha = 0.82) {
  const key = canvasTexture(scene, `royal_bg_${w}x${h}`, w, h, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, ROYAL.bgTop);
    g.addColorStop(1, ROYAL.bgBottom);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
  return scene.add.image(w / 2, h / 2, key).setAlpha(alpha);
}
```

- [ ] **Step 4: Typecheck and test**

Run: `npm run typecheck && npm test`
Expected: pass. (`ctx.roundRect` is in TypeScript's DOM lib from TS 5.x. If the check reports
it missing, the project's `lib` lacks `DOM` updates. Check `tsconfig.json` `lib` includes
`"DOM"`; nothing else to change.)

- [ ] **Step 5: Smoke check in the browser**

Follow the browser recipe, then run in the page:

```js
const s = __game.scene.getScenes(true)[0];
const m = await import('/src/ui/paint.ts');
const t = await import('/src/ui/theme.ts');
m.addPanel(s, 960, 540, 600, 300, t.PANEL).setDepth(999);
s.add.image(960, 540, m.archerCardTexture(s, 'shadow', 340, 360, false)).setDepth(1000);
```

Take a screenshot. Expected: a royal-blue rounded panel with a white border, and on top a
purple card with a purple-tinted Soldier bust above a dark strip. Then reload the page.

- [ ] **Step 6: Commit**

```bash
git add src/ui/paint.ts src/ui/portraits.ts src/scenes/BootScene.ts
git commit -m "Add canvas painter for royal panels, ribbons and archer cards

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Widgets — `progressPill`, `archerCard`, `shopTile`, `tabStrip`, `currencyBar`

**Files:**
- Modify: `src/ui/widgets.ts`

**Interfaces:**
- Consumes: `addPanel`, `addRibbon`, `addFlag`, `archerCardTexture`, `CARD_STRIP` (Task 2); `PANEL`, `INSET`, `TILE`, `ROYAL` (Task 1).
- Produces (all exported from `src/ui/widgets.ts`):
  - `progressPill(scene, x, y, w, h, value, goal, label?): Phaser.GameObjects.Container`. `goal` of `null` means MAX.
  - `type CardState = 'owned' | 'upgradable' | 'locked'`
  - `archerCard(scene, x, y, w, h, id, o: { state: CardState; level: number; cards: number; goal: number | null; inUse: boolean; footer?: string }): Phaser.GameObjects.Container & { hit: Phaser.GameObjects.Rectangle }`
  - `shopTile(scene, x, y, w, h, spec: ShopTileSpec): Phaser.GameObjects.Container`, where `ShopTileSpec = { title: string; amount?: string; art: (c: Phaser.GameObjects.Container) => void; price: string; priceIcon?: string; onBuy: () => void; bonus?: string; flag?: string; sold?: boolean; titleColor?: string }`
  - `tabStrip(scene, x, y, labels: string[], active: number, onPick: (i: number) => void): Phaser.GameObjects.Container`. `x` is the strip's left edge and `y` its centre.
  - `currencyBar(scene, rightX, y, onPlus?: () => void): Phaser.GameObjects.Container`. Replaces `makeProfileBadge`; the old function is deleted in Task 5 once its callers move.

- [ ] **Step 1: Add the imports at the top of `src/ui/widgets.ts`**

Replace the theme import line with:

```ts
import { bodyText, COLORS, CSS, gameLabel, PANEL, plainLabel, ROYAL, TILE } from './theme';
import { addFlag, addPanel, addRibbon, archerCardTexture, CARD_STRIP } from './paint';
```

- [ ] **Step 2: Append the widgets to the end of `src/ui/widgets.ts`**

```ts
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
```

- [ ] **Step 3: Typecheck and test**

Run: `npm run typecheck && npm test`
Expected: pass.

- [ ] **Step 4: Commit**

```bash
git add src/ui/widgets.ts
git commit -m "Add archer card, shop tile, tab strip and currency bar widgets

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Royal modal shell

**Files:**
- Modify: `src/ui/widgets.ts` (`makeModal`)

**Interfaces:**
- Consumes: `addPanel`, `PANEL`.
- Produces: same `Modal` interface; `headerY` is now `-h / 2 + 64`.

- [ ] **Step 1: Replace the panel and header in `makeModal`**

In `makeModal`, replace these three lines:

```ts
  const panel = scene.add.nineslice(0, 0, 'panel_modal', undefined, w, h, 72, 72, 72, 72);
  const headerY = -h / 2 + 72 + 30;
  const titleText = scene.add.text(0, headerY, title, gameLabel(52)).setOrigin(0.5);
```

with:

```ts
  const panel = addPanel(scene, 0, 0, w, h, { ...PANEL, radius: 36, border: 5 });
  const headerY = -h / 2 + 64;
  const band = addPanel(scene, 0, headerY, w - 10, 96, { top: '#1b3f8f', bottom: '#16306b', radius: 30, border: 0, borderColor: 'rgba(0,0,0,0)', shadow: false });
  const titleText = scene.add.text(0, headerY, title, gameLabel(52, CSS.goldTitle)).setOrigin(0.5);
```

Then change `content.add([panel, titleText]);` to `content.add([panel, band, titleText]);`, and
the close-button line to:

```ts
  const closeBtn = makeIconButton(scene, w / 2 - 60, headerY, 'close', 64, close);
```

Also change the scrim alpha from `0.92` to `0.7` in the `dim` rectangle. The royal panel reads
better with some of the screen showing through.

- [ ] **Step 2: Fix modal content that hard-codes the old header offset**

Run: `grep -n "headerY\|-h / 2 + 72\|H / 2 + 72" src/ui/*.ts src/scenes/*.ts`
Every use of `m.headerY` keeps working. If any line computes from `-h / 2 + 72`, replace it with
`m.headerY`.

- [ ] **Step 3: Typecheck, test, browser check**

Run: `npm run typecheck && npm test`. Expected: pass.

Follow the browser recipe. On Home, click FREE COINS. Expected: the Daily Rewards modal is royal
blue with a white border, a gold title in a darker band, and a close disc in the top-right
corner. Its inner cards still look dark (Task 9 fixes them). Screenshot it.

- [ ] **Step 4: Commit**

```bash
git add src/ui/widgets.ts
git commit -m "Restyle modals with the royal panel

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Shell — background, currency bar, raised nav

**Files:**
- Modify: `src/ui/shell.ts`
- Modify: `src/scenes/ResultScene.ts:9,30`
- Modify: `src/ui/widgets.ts` (delete `makeProfileBadge`)

**Interfaces:**
- Consumes: `currencyBar` (Task 3), `addRoyalBackdrop` (Task 2), `ROYAL`.
- Produces: `buildShell(scene, active)`, unchanged signature.

- [ ] **Step 1: Update imports in `src/ui/shell.ts`**

```ts
import { COLORS, CSS, gameLabel, ROYAL } from './theme';
import { archerAvatar, currencyBar, makeIconButton, showQueuedToast } from './widgets';
import { addRoyalBackdrop } from './paint';
```

- [ ] **Step 2: Replace the background and wallet lines in `buildShell`**

Replace:

```ts
  scene.add.image(GAME_W / 2, GAME_H / 2, 'menu_bg').setDisplaySize(GAME_W, GAME_H);
  scene.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W, GAME_H, 0x0a0e1c, active === 'Menu' ? 0.25 : 0.55);
```

with:

```ts
  scene.add.image(GAME_W / 2, GAME_H / 2, 'menu_bg').setDisplaySize(GAME_W, GAME_H);
  addRoyalBackdrop(scene, GAME_W, GAME_H, active === 'Menu' ? 0.72 : 0.85);
```

Replace `makeProfileBadge(scene, GAME_W - 40, 66).setDepth(40);` with:

```ts
  currencyBar(scene, GAME_W - 40, 66, () => goTo(scene, 'Shop')).setDepth(40);
```

- [ ] **Step 3: Replace the nav bar drawing**

Replace the block from `const bar = scene.add.graphics().setDepth(40);` through the end of the
`if (on) { ... }` inside the loop with:

```ts
  const bar = scene.add.graphics().setDepth(40);
  bar.fillStyle(0x000000, 0.4).fillRect(0, GAME_H - NAV_H - 8, GAME_W, 8);
  bar.fillStyle(ROYAL.navBgHex, 1).fillRect(0, GAME_H - NAV_H, GAME_W, NAV_H);
  bar.fillStyle(0xffffff, 0.08).fillRect(0, GAME_H - NAV_H, GAME_W, 3);
  const counts = economy.pendingCounts();
  const badgeFor: Partial<Record<Tab, number>> = { Archers: counts.archers, Goals: counts.goals };
  TABS.forEach((t, i) => {
    const x = w * i + w / 2;
    const on = t.key === active;
    if (on) {
      bar.fillStyle(0x258f44, 1).fillRect(w * i, GAME_H - NAV_H - 10, w, NAV_H + 10);
      bar.fillStyle(COLORS.success, 1).fillRect(w * i + 4, GAME_H - NAV_H - 6, w - 8, NAV_H + 6);
      bar.fillStyle(0x7be39a, 1).fillRect(w * i + 4, GAME_H - NAV_H - 6, w - 8, 6);
    } else if (i > 0) {
      bar.fillStyle(0xffffff, 0.08).fillRect(w * i, GAME_H - NAV_H + 16, 2, NAV_H - 32);
    }
```

Keep the rest of the loop body (icon, label, badge, hit) as it is.

- [ ] **Step 4: Move `ResultScene` to `currencyBar` and delete `makeProfileBadge`**

In `src/scenes/ResultScene.ts` line 9, replace `makeProfileBadge` with `currencyBar` in the
import. On line 30, replace `makeProfileBadge(this, GAME_W - 40, 66);` with
`currencyBar(this, GAME_W - 40, 66);`.

In `src/ui/widgets.ts`, delete the whole `makeProfileBadge` function and its doc comment. Then
run `grep -rn makeProfileBadge src`. Expected: no output.

- [ ] **Step 5: Typecheck, test, browser check**

Run: `npm run typecheck && npm test`. Expected: pass.

Browser recipe → Home, Archers, Shop, Goals. Expected:
- royal-blue screens with the night art faintly visible
- top-right shows three separate pills (LV, gems with "+", coins with "+")
- clicking a "+" opens the Shop
- the active nav tab is a raised green block taller than the bar

Screenshot Home.

- [ ] **Step 6: Commit**

```bash
git add src/ui/shell.ts src/ui/widgets.ts src/scenes/ResultScene.ts
git commit -m "Royal backdrop, currency pills and raised nav in the meta shell

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Archers screen — card grid and detail popup

**Files:**
- Modify: `src/scenes/ArchersScene.ts`

**Interfaces:**
- Consumes: `archerCard`, `CardState`, `progressPill` (Task 3); `addPanel`, `archerCardTexture` (Task 2); `statFractions` (Task 1); `statsFor`, `powerOf`, `formatPower` (`src/economy/stats.ts`).

- [ ] **Step 1: Update imports**

```ts
import { ARCHER_IDS, ARCHERS, ArcherId, MAX_ARCHER_LEVEL, RARITY_STYLE, UNLOCK_CARDS } from '../economy/data';
import { formatPower, powerOf, statsFor } from '../economy/stats';
import { formatNumber, profile } from '../state/save';
import { buildShell } from '../ui/shell';
import { bodyText, COLORS, CSS, gameLabel, INSET, plainLabel } from '../ui/theme';
import { addPanel, archerCardTexture } from '../ui/paint';
import { statFractions } from '../ui/paintMath';
import { archerCard, CardState, makeButton, makeModal, queueToast, toast } from '../ui/widgets';
```

- [ ] **Step 2: Replace `create()` and `card()`**

```ts
  create() {
    buildShell(this, 'Archers');
    this.add.text(GAME_W / 2, 92, 'ARCHERS', gameLabel(80, CSS.goldTitle)).setOrigin(0.5);
    const colW = 400;
    const x0 = GAME_W / 2 - 1.5 * colW;
    ARCHER_IDS.forEach((id, i) => this.card(id, x0 + (i % 4) * colW, 385 + Math.floor(i / 4) * 390));
    // The 8th slot: roster grows as art lands.
    addPanel(this, x0 + 3 * colW, 775, 340, 360, INSET);
    this.add.text(x0 + 3 * colW, 775, 'More archers\ncoming soon', { ...bodyText(26, CSS.tertiary, 800), align: 'center' }).setOrigin(0.5);
  }

  private card(id: ArcherId, x: number, y: number) {
    const def = ARCHERS[id];
    const a = economy.archer(id);
    const unlockReady = !a.owned && a.cards >= UNLOCK_CARDS[def.rarity];
    const state: CardState = !a.owned ? 'locked' : economy.canUpgrade(id) ? 'upgradable' : 'owned';
    const goal = economy.nextCardGoal(id);
    const card = archerCard(this, x, y, 340, 360, id, {
      state,
      level: a.level,
      cards: a.cards,
      goal,
      inUse: profile.character === id,
      footer: !a.owned && unlockReady ? 'UNLOCK!' : undefined,
    });
    if (state === 'upgradable' || unlockReady) {
      const dot = this.add.circle(x + 170 - 8, y - 180 + 8, 16, COLORS.danger).setStrokeStyle(3, 0xffffff);
      this.tweens.add({ targets: dot, scale: 1.2, duration: 500, yoyo: true, repeat: -1 });
    }
    card.hit.on('pointerup', () => {
      Sfx.click();
      this.detail(id);
    });
  }
```

- [ ] **Step 3: Replace the top half of `detail()` (portrait + stats + cards)**

Replace everything in `detail()` from `const hero = ...` down to and including the
`c.add(this.add.text(220, 151, goal ? ...` line with:

```ts
    // Portrait card, left
    const big = this.add.image(-380, 20, archerCardTexture(this, id, 400, 520, !a.owned)).setOrigin(0.5, 260 / 530);
    c.add(big);
    c.add(this.add.text(-380, 20 + 260 - 62, def.name, gameLabel(40)).setOrigin(0.5));
    c.add(this.add.text(-380, 20 + 260 - 22, `${rs.label}${a.owned ? `  ·  LV ${a.level}` : '  ·  LOCKED'}`, gameLabel(24, rs.css)).setOrigin(0.5));

    // Power + stat bars, right
    const cur = statsFor(id, a.level);
    const nxt = a.owned && a.level < MAX_ARCHER_LEVEL ? statsFor(id, a.level + 1) : null;
    const top = ARCHER_IDS.map((k) => statsFor(k, MAX_ARCHER_LEVEL)).reduce((m, s) => ({
      maxHp: Math.max(m.maxHp, s.maxHp),
      dmg: Math.max(m.dmg, s.dmg),
      drawTime: Math.min(m.drawTime, s.drawTime),
    }));
    const f = statFractions(cur, top);
    const fn = nxt ? statFractions(nxt, top) : null;
    c.add(this.add.text(-60, -250, 'POWER', plainLabel(28, CSS.secondary)).setOrigin(0, 0.5));
    c.add(this.add.text(120, -250, formatPower(powerOf(id, a.level)), gameLabel(44, CSS.gold)).setOrigin(0, 0.5));
    if (nxt) c.add(this.add.text(360, -250, `+${formatPower(powerOf(id, a.level + 1) - powerOf(id, a.level))}`, gameLabel(34, CSS.success)).setOrigin(0, 0.5));
    const rows: [string, string, number, number | null, string | null][] = [
      ['HEALTH', String(cur.maxHp), f.health, fn?.health ?? null, nxt ? `+${nxt.maxHp - cur.maxHp}` : null],
      ['DAMAGE', `×${cur.dmg.toFixed(2)}`, f.damage, fn?.damage ?? null, nxt ? `+${(nxt.dmg - cur.dmg).toFixed(2)}` : null],
      ['DRAW SPEED', `${cur.drawTime.toFixed(2)}s`, f.speed, fn?.speed ?? null, nxt ? `−${(cur.drawTime - nxt.drawTime).toFixed(2)}s` : null],
    ];
    rows.forEach(([label, v, now, next, gain], k) => {
      const y = -170 + k * 78;
      const bw = 520;
      c.add(this.add.text(-60, y - 18, label, plainLabel(24, CSS.secondary)).setOrigin(0, 0.5));
      c.add(this.add.text(-60 + bw, y - 18, v, gameLabel(26)).setOrigin(1, 0.5));
      if (gain) c.add(this.add.text(-60 + bw + 14, y - 18, gain, gameLabel(24, CSS.success)).setOrigin(0, 0.5));
      const bar = this.add.graphics();
      bar.fillStyle(0x0e1a3d, 1).fillRoundedRect(-60, y + 4, bw, 24, 12);
      if (next !== null) bar.fillStyle(COLORS.success, 1).fillRoundedRect(-60, y + 4, Math.max(24, bw * next), 24, 12);
      bar.fillStyle(COLORS.gold, 1).fillRoundedRect(-60, y + 4, Math.max(24, bw * now), 24, 12);
      c.add(bar);
    });
    c.add(this.add.text(-60, 60, 'Headshots always kill, whatever the health.', bodyText(20, CSS.tertiary, 700)).setOrigin(0, 0.5));

    // Cards
    const goal = economy.nextCardGoal(id);
    c.add(this.add.text(-60, 110, a.owned ? 'CARDS FOR NEXT LEVEL' : 'CARDS TO UNLOCK', gameLabel(24, CSS.gold)).setOrigin(0, 0.5));
    c.add(progressPill(this, 220, 151, 560, 34, a.cards, goal));
```

Add `progressPill` to the widgets import from Step 1. Keep the `// Actions` section of
`detail()` as it is.

- [ ] **Step 4: Typecheck, test, browser check**

Run: `npm run typecheck && npm test`. Expected: pass.

Browser recipe. Give the profile 200,000 coins, then open Archers. Expected:
- 7 cards with full-bleed busts on rarity gradients (steel, blue, purple, orange), a level badge on owned cards, a name strip and a progress pill
- locked cards greyed with a lock
- Adventurer has a gold ring and an "IN USE" tag

Click Adventurer. The detail popup should show a big portrait card on the left and three stat
bars with green "next level" extensions and gains on the right. Click UPGRADE. The card's level
badge should read 2 after the restart. Screenshot the grid and the detail.

- [ ] **Step 5: Commit**

```bash
git add src/scenes/ArchersScene.ts
git commit -m "Restyle Archers grid and detail with portrait cards and stat bars

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Shop — tabs and tiles

**Files:**
- Modify: `src/scenes/ShopScene.ts`

**Interfaces:**
- Consumes: `shopTile`, `tabStrip` (Task 3); `addPanel` (Task 2).
- Produces: `ShopScene.create(data?: { tab?: number })`. Tab 0 is Daily deals, tab 1 is Gems.

- [ ] **Step 1: Update imports**

```ts
import { bodyText, COLORS, CSS, gameLabel } from '../ui/theme';
import { archerAvatar, makeButton, makeModal, restartWithToast, shopTile, tabStrip, toast } from '../ui/widgets';
```

- [ ] **Step 2: Add a bonus column to `GEM_PACKS`**

These bonus percentages are display copy for this mock-up shop, in the Cricket League style.
They're computed against the 80-gems-per-$0.99 base, so no fake "was" price is shown
(ECONOMY.md §11.2).

```ts
/** Gem packs (ECONOMY.md §11.2) — real purchases need Google Play, so they're shown, not sold. */
const GEM_PACKS: [string, number, string][] = [
  ['HANDFUL', 80, '$0.99'],
  ['POUCH', 250, '$2.99'],
  ['BAG', 500, '$4.99'],
  ['CHEST', 1200, '$9.99'],
  ['CRATE', 2500, '$19.99'],
  ['VAULT', 6500, '$49.99'],
];

/** "+n%" more gems per dollar than the Handful pack; null when under 5%. */
function gemBonus(gems: number, price: string): string | null {
  const base = 80 / 0.99;
  const pct = Math.round(((gems / Number(price.slice(1))) / base - 1) * 100);
  return pct >= 5 ? `+${pct}%` : null;
}
```

- [ ] **Step 3: Replace `create()`**

```ts
  create(data?: { tab?: number }) {
    economy.ensureDaily();
    buildShell(this, 'Shop');
    const tab = data?.tab ?? 0;
    this.add.text(GAME_W / 2, 92, 'SHOP', gameLabel(80, CSS.goldTitle)).setOrigin(0.5);
    tabStrip(this, 150, 200, ['DAILY DEALS', 'GEMS'], tab, (i) => this.scene.restart({ tab: i }));
    if (tab === 0) this.dailyDeals();
    else this.gems();
  }

  private dailyDeals() {
    const timer = this.add.text(GAME_W - 520, 202, '', bodyText(22, CSS.secondary, 800)).setOrigin(1, 0.5);
    const tick = () => timer.setText(`New deals in ${untilUtcMidnight()}`);
    tick();
    this.time.addEvent({ delay: 30_000, loop: true, callback: tick });
    const refresh = makeButton(this, GAME_W - 300, 200, 320, 70, `REFRESH  ${DEALS.refreshGems}`, () => {
      const r = economy.refreshDeals();
      if (!r.ok) return toast(this, r.reason, CSS.danger);
      Sfx.click();
      this.scene.restart({ tab: 0 });
    }, { skin: 'primary', size: 26, icon: 'gem' });
    refresh.setEnabled(profile.eco.deals.refreshes < 1);

    const sold = profile.eco.deals.sold;
    const xs = [GAME_W / 2 - 560, GAME_W / 2, GAME_W / 2 + 560];
    const y = 590;
    const W = 500;
    const H = 560;
    const buy = (fn: () => { ok: boolean; reason?: string }) => () => {
      const r = fn();
      if (!r.ok) return toast(this, r.reason ?? 'Not possible', CSS.danger);
      Sfx.coins();
      restartWithToast(this, 'Purchased!', CSS.gold);
    };

    shopTile(this, xs[0], y, W, H, {
      title: 'COIN BUNDLE',
      amount: `${formatNumber(DEALS.coinBundle.coins)}`,
      art: (c) => c.add(this.add.image(0, 10, 'coin').setDisplaySize(180, 180)),
      price: `${DEALS.coinBundle.gems}`,
      priceIcon: 'gem',
      onBuy: buy(() => economy.buyCoinBundle()),
      sold: sold[0],
    });

    shopTile(this, xs[1], y, W, H, {
      title: 'CARDS — YOU CHOOSE',
      art: (c) => {
        c.add(this.add.image(0, -40, 'star').setDisplaySize(150, 150));
        c.add(this.add.text(0, 70, 'Cards for any archer', gameLabel(30)).setOrigin(0.5));
        c.add(this.add.text(0, 110, 'Common 20 · Rare 6 · Epic 3 · Legendary 1', bodyText(18, CSS.white, 800)).setOrigin(0.5));
      },
      price: 'CHOOSE',
      priceIcon: 'star',
      onBuy: () => this.pickArcher(),
      sold: sold[1],
    });

    const g = economy.gemDeal();
    const rs = RARITY_STYLE[ARCHERS[g.id].rarity];
    shopTile(this, xs[2], y, W, H, {
      title: `${rs.label} CARDS`,
      titleColor: rs.css,
      amount: `+${g.cards} ${ARCHERS[g.id].name}`,
      art: (c) => {
        c.add(this.add.circle(0, 20, 96, rs.color));
        c.add(archerAvatar(this, 0, 20, g.id, 170));
      },
      price: `${g.gems}`,
      priceIcon: 'gem',
      onBuy: buy(() => economy.buyGemCards()),
      flag: '2X VALUE',
      sold: sold[2],
    });
  }

  private gems() {
    this.add.text(GAME_W - 150, 202, 'Available in the Google Play version', bodyText(22, CSS.secondary, 800)).setOrigin(1, 0.5);
    GEM_PACKS.forEach(([name, gems, price], i) => {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const x = GAME_W / 2 - 520 + col * 520;
      const y = 420 + row * 330;
      shopTile(this, x, y, 480, 300, {
        title: name,
        amount: formatNumber(gems),
        art: (c) => c.add(this.add.image(0, 10, 'gem').setDisplaySize(70 + i * 10, 70 + i * 10)),
        price,
        onBuy: () => toast(this, 'Gem purchases come with the Google Play release'),
        bonus: gemBonus(gems, price) ?? undefined,
      });
    });
  }
```

Delete the old `dealCard` method. Keep `pickArcher` as it is. If `COLORS` and `plainLabel` are no
longer used, remove them from the import (`noUnusedLocals`).

- [ ] **Step 4: Typecheck, test, browser check**

Run: `npm run typecheck && npm test`. Expected: pass.

Browser recipe → Shop. Expected:
- raised DAILY DEALS / GEMS tabs
- three bright blue tiles with white borders and green price buttons; the third tile has a red "2X VALUE" flag
- the GEMS tab shows 6 tiles in two rows, with orange ribbons on every pack except Handful

Buy the coin bundle with 2,000 gems on the test profile. The tile should then show SOLD.
Screenshot both tabs.

- [ ] **Step 5: Commit**

```bash
git add src/scenes/ShopScene.ts
git commit -m "Restyle Shop with tabs and bright tiles

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Goals — tabs and reward rows

**Files:**
- Modify: `src/scenes/GoalsScene.ts`

**Interfaces:**
- Consumes: `tabStrip`, `progressPill` (Task 3); `addPanel` (Task 2); `PANEL`, `INSET`.
- Produces: `GoalsScene.create(data?: { tab?: number })`. Tab 0 is Challenges, tab 1 is Achievements.

- [ ] **Step 1: Update imports**

```ts
import { bodyText, COLORS, CSS, gameLabel, INSET, PANEL, plainLabel } from '../ui/theme';
import { addPanel } from '../ui/paint';
import { makeButton, progressPill, restartWithToast, tabStrip, toast } from '../ui/widgets';
```

- [ ] **Step 2: Replace `create()`**

```ts
  create(data?: { tab?: number }) {
    economy.ensureDaily();
    buildShell(this, 'Goals');
    const tab = data?.tab ?? 0;
    this.add.text(GAME_W / 2, 92, 'GOALS', gameLabel(80, CSS.goldTitle)).setOrigin(0.5);
    tabStrip(this, 150, 200, ['CHALLENGES', 'ACHIEVEMENTS'], tab, (i) => this.scene.restart({ tab: i }));
    if (tab === 0) {
      this.add.text(GAME_W - 150, 202, `New in ${untilUtcMidnight()}`, bodyText(22, CSS.secondary, 800)).setOrigin(1, 0.5);
      profile.eco.daily.challenges.forEach((c, i) => this.challengeRow(c, GAME_W / 2 - 700, 260 + i * 160, false));
      this.add.text(GAME_W / 2 - 700, 760, 'WEEKLY', gameLabel(28, CSS.gold)).setOrigin(0, 0.5);
      this.challengeRow(profile.eco.weekly, GAME_W / 2 - 700, 790, true);
    } else {
      this.achievements();
    }
  }

  private achievements() {
    const linked = account.state.status === 'google';
    ACHIEVEMENTS.forEach((a, i) => {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const w = 560;
      const h = 100;
      const x = GAME_W / 2 - 590 + col * 590;
      const y = 300 + row * 110;
      const v = economy.achievementValue(a, linked);
      const done = v >= a.target;
      const claimed = profile.eco.claimedAchievements.includes(a.id);
      addPanel(this, x, y, w, h, claimed ? INSET : { ...PANEL, radius: 20, border: done ? 4 : 3, borderColor: done ? '#5bd980' : 'rgba(255,255,255,0.6)' });
      this.add.image(x - w / 2 + 46, y, a.gems ? 'gem' : 'star').setDisplaySize(52, 52).setAlpha(claimed ? 0.5 : 1);
      this.add.text(x - w / 2 + 84, y - 20, a.text, plainLabel(22, claimed ? CSS.tertiary : CSS.white)).setOrigin(0, 0.5);
      const reward = a.gems ? `${a.gems} gems` : `${a.cards} cards`;
      this.add.text(x - w / 2 + 84, y + 18, claimed ? 'Claimed' : `${Math.min(v, a.target)} / ${a.target}  ·  ${reward}`, bodyText(18, CSS.secondary, 800)).setOrigin(0, 0.5);
      if (done && !claimed) {
        makeButton(this, x + w / 2 - 80, y, 130, 60, 'CLAIM', () => {
          const r = economy.claimAchievement(a.id, linked);
          if (!r.ok) return toast(this, r.reason, CSS.danger);
          Sfx.coins();
          restartWithToast(this, `+${r.gems ? `${r.gems} gems` : `${r.cards} cards`}`, CSS.gold);
        }, { skin: 'lime', size: 22 });
      }
    });
  }
```

Achievements: check how many entries `ACHIEVEMENTS` has with
`grep -c "id:" src/economy/data.ts` around the `ACHIEVEMENTS` block. At 3 per row and a 110 px
pitch from y 300, 6 rows fit above the nav (y ≤ 900). That covers up to 18. If there are more,
change `h` to 84 and the pitch to 92, which fits 21.

- [ ] **Step 3: Replace the plate drawing in `challengeRow`**

Change the row width and plate. Replace:

```ts
    const w = 860;
    const h = 140;
    const done = c.progress >= def.target;
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.3).fillRoundedRect(x, y + 6, w, h, 22);
    g.fillStyle(c.claimed ? 0x1b2236 : COLORS.ink, 0.94).fillRoundedRect(x, y, w, h, 22);
    if (done && !c.claimed) g.lineStyle(3, COLORS.success, 1).strokeRoundedRect(x, y, w, h, 22);
```

with:

```ts
    const w = 1400;
    const h = 140;
    const done = c.progress >= def.target;
    addPanel(this, x + w / 2, y + h / 2, w, h, c.claimed ? INSET : { ...PANEL, borderColor: done ? '#5bd980' : 'rgba(255,255,255,0.6)' });
    this.add.image(x + 70, y + h / 2, def.gems ? 'gem' : def.cards ? 'star' : 'coin').setDisplaySize(84, 84).setAlpha(c.claimed ? 0.5 : 1);
    x += 120;
```

Then replace the progress bar block:

```ts
    const bw = 480;
    const bar = this.add.graphics();
    bar.fillStyle(COLORS.track, 1).fillRoundedRect(x + 28, y + 100, bw, 22, 11);
    bar.fillStyle(done ? COLORS.success : COLORS.gem, 1).fillRoundedRect(x + 28, y + 100, Math.max(22, bw * Math.min(1, c.progress / def.target)), 22, 11);
    this.add.text(x + 28 + bw + 16, y + 111, `${c.progress} / ${def.target}`, plainLabel(22)).setOrigin(0, 0.5);
```

with:

```ts
    progressPill(this, x + 28 + 300, y + 111, 600, 28, c.progress, def.target);
```

(`progressPill` adds itself to the scene.)

`x` is now shifted 120 px right, so the right-hand buttons must move left by 120 px to stay
inside the 1400 px row. In the rest of `challengeRow`, change `x + w - 120` to `x + w - 240`
(CLAIM and SWAP) and `x + w - 110` to `x + w - 230` (DONE). Remove `COLORS` from the import if
the compiler reports it unused.

- [ ] **Step 4: Typecheck, test, browser check**

Run: `npm run typecheck && npm test`. Expected: pass.

Browser recipe → Goals. Expected:
- CHALLENGES tab: three full-width royal reward rows plus the weekly row, each with a reward icon on the left, a progress pill and a SWAP or CLAIM button on the right
- ACHIEVEMENTS tab: a three-column grid of rows, with "First win" etc. showing progress

Screenshot both tabs.

- [ ] **Step 5: Commit**

```bash
git add src/scenes/GoalsScene.ts
git commit -m "Restyle Goals with tabs and reward rows

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: Home, chest slots and daily-reward cards

**Files:**
- Modify: `src/scenes/MenuScene.ts` (`drawHero`, `drawPlayCard`)
- Modify: `src/ui/chests.ts` (`drawChestSlot`)
- Modify: `src/ui/modals.ts` (`openDailyRewards` card)

**Interfaces:**
- Consumes: `addPanel`, `PANEL`, `INSET`, `TILE`.

- [ ] **Step 1: Tour panel**

In `src/scenes/MenuScene.ts`, add the imports:

```ts
import { addPanel } from '../ui/paint';
import { PANEL } from '../ui/theme';
```

Merge `PANEL` into the existing theme import line. In `drawPlayCard`, replace:

```ts
    this.add.nineslice(cx, 470, 'panel_card', undefined, 820, 560, 64, 64, 64, 64).setAlpha(0.97);
```

with:

```ts
    addPanel(this, cx, 470, 820, 560, PANEL);
    addPanel(this, cx, 262, 520, 76, { top: '#ffd24a', bottom: '#e0951a', radius: 20, border: 3, borderColor: '#ffffff', shadow: false });
```

Then change the `'TOUR'` label line to sit inside the banner as the tour name, and drop the
separate name line. Replace:

```ts
    this.add.text(cx, 250, 'TOUR', gameLabel(26, CSS.gold)).setOrigin(0.5);
    this.add.text(cx, 300, t.name, gameLabel(48)).setOrigin(0.5);
    this.add.text(cx, 346, `×${t.mult.toFixed(2)} coins  ·  tour ${idx + 1} of ${TOURS.length}`, bodyText(22, CSS.secondary, 800)).setOrigin(0.5);
```

with:

```ts
    this.add.text(cx, 260, t.name.toUpperCase(), gameLabel(44)).setOrigin(0.5);
    this.add.text(cx, 330, `TOUR ${idx + 1} OF ${TOURS.length}  ·  ×${t.mult.toFixed(2)} COINS`, gameLabel(24, CSS.white)).setOrigin(0.5);
```

Change the arrow `y` from `300` to `262` in the `arrow` helper (`this.add.text(cx + dx, 262, ...`).

- [ ] **Step 2: Hero glow**

In `drawHero`, before the `ellipse` line, add:

```ts
    const glow = this.add.image(x, 520, 'glow').setDisplaySize(520, 520).setAlpha(0.35).setTint(0x9fd0ff);
    this.tweens.add({ targets: glow, alpha: 0.5, duration: 1600, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
```

- [ ] **Step 3: Chest slot plates**

In `src/ui/chests.ts`, add the imports:

```ts
import { addPanel } from './paint';
import { INSET, PANEL } from './theme';
```

Merge `INSET` and `PANEL` into the existing theme import. In `drawChestSlot`, replace:

```ts
  g.fillStyle(0x000000, 0.35).fillRoundedRect(-w / 2, -h / 2 + 6, w, h, 24);
  g.fillStyle(state === 'ready' ? 0x1f5e33 : COLORS.ink, 0.92).fillRoundedRect(-w / 2, -h / 2, w, h, 24);
  g.lineStyle(3, slot ? CHESTS[slot.tier].color : 0xffffff, slot ? 0.8 : 0.15).strokeRoundedRect(-w / 2, -h / 2, w, h, 24);
  cont.add(g);
```

with:

```ts
  const tierHex = slot ? `#${CHESTS[slot.tier].color.toString(16).padStart(6, '0')}` : '';
  const plate = !slot
    ? addPanel(scene, 0, 0, w, h, INSET)
    : state === 'ready'
      ? addPanel(scene, 0, 0, w, h, { ...PANEL, top: '#4fcf6e', bottom: '#1f7a3a', borderColor: '#ffffff' })
      : addPanel(scene, 0, 0, w, h, { ...PANEL, borderColor: tierHex });
  cont.add([plate, g]);
```

Change the empty-slot text from `'Win to earn\na chest'` to `'FREE SLOT'`, in
`gameLabel(30, CSS.tertiary)` instead of `bodyText(...)`. Add `gameLabel` to the import if it's
missing, and remove `COLORS` if the compiler reports it unused.

- [ ] **Step 4: Daily-reward cards**

In `src/ui/modals.ts` `openDailyRewards`, add the imports:

```ts
import { addPanel } from './paint';
import { TILE } from './theme';
```

Then replace:

```ts
    const g = scene.add.graphics();
    g.fillStyle(0x000000, 0.3).fillRoundedRect(x - 150, y - 180 + 8, 300, 360, 24);
    g.fillStyle(accent, 0.55).fillRoundedRect(x - 150, y - 180, 300, 360, 24);
    g.fillStyle(COLORS.cardInner, 1).fillRoundedRect(x - 146, y - 176, 292, 352, 22);
    g.fillStyle(accent, 1).fillRoundedRect(x - 124, y - 161, 248, 42, 21);
    c.add(g);
```

with:

```ts
    c.add(addPanel(scene, x, y, 300, 360, TILE));
    const g = scene.add.graphics();
    g.fillStyle(accent, 1).fillRoundedRect(x - 124, y - 161, 248, 42, 21);
    c.add(g);
```

- [ ] **Step 5: Typecheck, test, browser check**

Run: `npm run typecheck && npm test`. Expected: pass.

Browser recipe → Home. Expected:
- royal tour panel with a gold tour-name banner and arrows beside it
- big green PLAY ONLINE
- four "FREE SLOT" inset plates
- a soft glow behind the archer

FREE COINS should open bright blue reward cards. Screenshot Home and Daily Rewards.

- [ ] **Step 6: Commit**

```bash
git add src/scenes/MenuScene.ts src/ui/chests.ts src/ui/modals.ts
git commit -m "Restyle Home tour panel, chest slots and daily rewards

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: Matchmaking and Result panels

**Files:**
- Modify: `src/scenes/MatchmakingScene.ts:49-50`
- Modify: `src/scenes/ResultScene.ts:44-47,100-101`

**Interfaces:**
- Consumes: `addRoyalBackdrop`, `addPanel`, `PANEL`, `INSET`.

- [ ] **Step 1: Matchmaking backdrop**

In `src/scenes/MatchmakingScene.ts`, import `addRoyalBackdrop` from `'../ui/paint'` and replace:

```ts
    this.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W, GAME_H, 0x0a0e1c, 0.45);
```

with:

```ts
    addRoyalBackdrop(this, GAME_W, GAME_H, 0.8);
```

- [ ] **Step 2: Result score card and reward strip**

In `src/scenes/ResultScene.ts`, import `addPanel` from `'../ui/paint'` and `PANEL`, `INSET` from
`'../ui/theme'`. Replace:

```ts
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.3).fillRoundedRect(GAME_W / 2 - 380, 320 + 8, 760, 220, 32);
    g.fillStyle(COLORS.ink, 0.9).fillRoundedRect(GAME_W / 2 - 380, 320, 760, 220, 32);
    g.lineStyle(4, r.won ? COLORS.gold : COLORS.danger, 0.7).strokeRoundedRect(GAME_W / 2 - 380, 320, 760, 220, 32);
```

with:

```ts
    addPanel(this, GAME_W / 2, 430, 760, 220, { ...PANEL, borderColor: r.won ? '#ffd933' : '#ff7070' });
```

In `rewardsStrip`, replace:

```ts
    const sg = this.add.graphics();
    sg.fillStyle(COLORS.ink, 0.85).fillRoundedRect(-330, -50, 660, 100, 50);
    strip.add(sg);
```

with:

```ts
    strip.add(addPanel(this, 0, 0, 660, 100, { ...INSET, radius: 50 }));
```

Remove `COLORS` from the import only if the compiler reports it unused.

- [ ] **Step 3: Typecheck, test, browser check**

Run: `npm run typecheck && npm test`. Expected: pass.

Browser recipe → Home → EASY practice. Play the match out, or fast-forward it as in the memory
note (`scene.sys.step` plus an AIController for player 1). Expected:
- the in-match HUD looks exactly as before
- the Result screen keeps its victory/defeat art, with a royal score card and an inset reward strip
- top-right currency pills (no "+")

Start ONLINE DUEL from Home. Matchmaking should show the royal backdrop. Screenshot Result and
Matchmaking.

- [ ] **Step 4: Commit**

```bash
git add src/scenes/MatchmakingScene.ts src/scenes/ResultScene.ts
git commit -m "Royal panels on Matchmaking and Result

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 11: Docs and decision record

**Files:**
- Modify: `designs/DESIGN_CONSISTENCY.md` (§1 rule 1 and a new §2.3)
- Modify: `designs/moodboard_cl/README.md` (the "Pack C navy/gold" sentence)
- Modify: `Documentation/DECISIONS.md` (new entry at the top of the list)
- Modify: `phaser-game/README.md` (Layout block, `ui/` line)
- Modify: `Documentation/PROJECT_DOCUMENTATION.md` §3 (UI row)

- [ ] **Step 1: `DESIGN_CONSISTENCY.md`**

Change rule 1's requirement to: `Only tokens from src/ui/theme.ts ROYAL / PANEL / INSET / TILE / RARITY_GRADIENT (royal blue since 2026-11-28) — no orphan hex values`. Add a section:

```markdown
### 2.3 Royal-blue recipes (Phaser build, 2026-11-28)

| Element | Recipe |
|---|---|
| Screen | `menu_bg` + royal gradient `#2456b8 → #10265a` at 0.72 (Home) / 0.85 (others) |
| Panel / modal | `#2a63c4 → #1d4aa0`, 4 px white border at 0.9, 3 px `#6fb0ff` top highlight, soft shadow |
| Inset (slots, done rows) | `#102552 → #16306b`, 2 px `#6fb0ff` at 0.35, no shadow |
| Shop tile | `#4f9bff → #2b6fd6`, 4 px white border, 12% gloss on the top half, green price button |
| Archer card | rarity gradient, bust portrait filling the top, 96 px dark name strip, level badge top-right, progress pill |
| Currency | separate dark pills (LV · gems + · coins +), green "+" opens the Shop |
| Tabs | raised: active `#6fb0ff → #2f78e0`, inactive `#1f4ea8 → #173d86` |

Code: `src/ui/paint.ts` (bakes these into cached canvas textures) and `src/ui/widgets.ts`.
Spec: `docs/superpowers/specs/2026-11-28-royal-blue-restyle-design.md`.
```

- [ ] **Step 2: `moodboard_cl/README.md`**

Replace `Stick Archer keeps its own Pack C navy/gold archery theme.` with
`Stick Archer keeps its own archery art; since 2026-11-28 its meta screens use a royal-blue palette (see DESIGN_CONSISTENCY.md §2.3).`

- [ ] **Step 3: `DECISIONS.md` entry**

Add near the other Phaser entries:

```markdown
## Meta screens: navy/gold → royal blue (2026-11-28)

The owner wants Cricket League-level polish; the dark navy/gold menus read as flat and dark next to
it. Meta screens (Home, Archers, Shop, Goals, modals, Matchmaking, Result) moved to a royal-blue
palette with full-portrait archer cards and bright shop tiles. The in-match HUD keeps its look.
Landscape stays: the duel needs the width. Panels are baked into canvas textures
(`src/ui/paint.ts`) because Phaser's gradient fill doesn't work on rounded rects. Spec:
`docs/superpowers/specs/2026-11-28-royal-blue-restyle-design.md`.
```

- [ ] **Step 4: `phaser-game/README.md`**

Change the Layout line `ui/  theme tokens, widgets, modals, bottom-nav shell, chest slots/reveal/odds` to:

```
  ui/                  theme tokens (royal blue), paint.ts (baked gradient panels/cards), widgets (archer card, shop tile, tabs, currency bar), modals, bottom-nav shell, chest slots/reveal/odds
```

After `public/assets/`, add a note: `public/assets/portraits/ — approved archer bust portraits (listed in src/ui/portraits.ts; cards crop the idle sprite otherwise)`.
Update the test count in the commands table from 66 to the number `npm test` now reports.

- [ ] **Step 5: `PROJECT_DOCUMENTATION.md` §3**

Find the UI / menus row in the status matrix (`grep -n "UI\|menu" Documentation/PROJECT_DOCUMENTATION.md`).
Set it to 🟡 with: `Royal-blue meta restyle done (2026-11-28); archer portraits are sprite crops until generated art is approved`.

- [ ] **Step 6: Commit**

```bash
cd .. && git add designs/DESIGN_CONSISTENCY.md designs/moodboard_cl/README.md Documentation/DECISIONS.md phaser-game/README.md Documentation/PROJECT_DOCUMENTATION.md
git commit -m "Document the royal-blue restyle and the palette decision

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 12: Generated portraits (owner review gate)

**Files:**
- Create: `designs/generated_portraits/<archerId>/*.png` (candidates)
- Create: `phaser-game/public/assets/portraits/<archerId>.png` (approved only)
- Modify: `phaser-game/src/ui/portraits.ts` (`PORTRAIT_IDS`)

**Interfaces:**
- Consumes: `PORTRAIT_IDS`, `portrait_<id>` texture key (Task 2).

- [ ] **Step 1: Generate candidates**

Use the session's image-generation tool. The Figma MCP `generate_image` is available as a
deferred tool, so load it with ToolSearch. Generate 2 candidates per archer. Base prompt (append
the per-archer line):

```
Bust portrait (head and shoulders, three-quarter view facing right) of a stylised fantasy archer
for a mobile game collectible card. Cartoon style with thick dark outlines, cel shading, clean
flat colours, soft rim light. Plain transparent background, character centred, top of head near
the top edge, shoulders cut at the bottom. Square 1:1. No text, no frame, no bow string across
the face.
```

| Archer | Per-archer line |
|---|---|
| adventurer | Young man, brown spiky hair, teal hooded tunic with a green scarf, gold trim, quiver strap over the shoulder (match `public/assets/chars/adventurer_idle.png`) |
| soldier | Light-blue steel helmet with gold trim and a small blue gem, steel pauldrons, stern face (match `public/assets/chars/soldier_idle.png`) |
| ranger | Forest ranger, green hood and leather, leaf-shaped clasp, calm smile |
| hunter | Rugged hunter, brown leather, fur collar, short beard, warm orange tones |
| knight | Archer-knight in gold plate with an open-faced helm, white plume |
| shadow | Mysterious archer in a dark purple hood, face half in shadow, glowing violet eyes, silver trim |
| phoenix | Legendary archer, flame-red and gold armour, feather crest like fire, confident look |

Save each result to `designs/generated_portraits/<id>/<id>_<n>.png`. Check each candidate by
reading the image: the style matches the sprites, it's a head-and-shoulders crop, there's no
text, and the background is transparent or plain. Regenerate any that fail, at most 3 tries per
archer.

- [ ] **Step 2: Stop for owner review**

Show the candidates to the owner. Send them as one contact sheet, or as files grouped by
archer. Ask which to use per archer, or "none". **Don't copy anything into `public/` without
an explicit pick.**

- [ ] **Step 3: Install the approved portraits**

For each approved file, resize it to 512 × 512 and copy it into the game:

```bash
sips -z 512 512 designs/generated_portraits/<id>/<id>_<n>.png --out phaser-game/public/assets/portraits/<id>.png
```

Add each installed id to `PORTRAIT_IDS` in `phaser-game/src/ui/portraits.ts`, for example
`export const PORTRAIT_IDS: ArcherId[] = ['adventurer', 'soldier'];`.

- [ ] **Step 4: Typecheck, test, browser check**

Run: `npm run typecheck && npm test` in `phaser-game/`. Expected: pass.

Browser recipe → Archers. Cards for installed ids show the new portrait, untinted. The others
still show sprite crops. Open one detail popup to confirm the large card too. Screenshot.

- [ ] **Step 5: Update status and commit**

If all 7 are installed, change the §3 row from Task 11 to ✅ and remove the "sprite crops"
note. Otherwise keep 🟡 and list which archers still use crops.

```bash
git add designs/generated_portraits phaser-game/public/assets/portraits phaser-game/src/ui/portraits.ts Documentation/PROJECT_DOCUMENTATION.md
git commit -m "Add approved archer portraits for the collectible cards

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
