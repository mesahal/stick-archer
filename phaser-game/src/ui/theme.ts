import Phaser from 'phaser';
import type { PanelStyle } from './paintMath';
import type { Rarity } from '../economy/data';

/** Design tokens — mirrors Assets/Scripts/UI/UIDesignSystem.cs. */
export const COLORS = {
  bgDark: 0x141a29,
  panel: 0x1f2438,
  cardInner: 0x171c30,
  ink: 0x0e1428,
  gold: 0xffd933,
  goldDark: 0xc9990a,
  gem: 0x6b8cff,
  success: 0x33b859,
  danger: 0xf23f3f,
  warning: 0xf28c1a,
  primary: 0x268cf2,
  slate: 0x2e3550,
  track: 0x2b3350,
  toggleOff: 0x4a5270,
  hpFull: 0x33b859,
  hpMid: 0xf28c1a,
  hpLow: 0xf23f3f,
};

export const CSS = {
  white: '#ffffff',
  gold: '#ffd933',
  goldTitle: '#fff3a0',
  ink: '#0e1428',
  secondary: 'rgba(255,255,255,0.85)',
  tertiary: 'rgba(255,255,255,0.6)',
  danger: '#ff7070',
  gem: '#8ba8ff',
  success: '#5bd980',
};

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

/** Card frame, rarity tab and progress-bar colour per rarity (common has no frame colour). */
export const RARITY_FRAME: Record<Rarity, string> = {
  common: '#8fa0c4',
  rare: '#4f9bff',
  epic: '#b06bff',
  legendary: '#ffb02e',
};

/** Rounded display font (Fredoka, OFL) for titles, labels and buttons — Cricket League-style softness. */
export const FONT_DISPLAY = '"Fredoka", "Arial Rounded MT Bold", "Arial Black", sans-serif';
export const FONT_BODY = 'Inter, "Helvetica Neue", Arial, sans-serif';

type Style = Phaser.Types.GameObjects.Text.TextStyle;

/** White display text with a dark outline and hard drop shadow — the casual-game label. */
export function gameLabel(size: number, color = CSS.white): Style {
  return {
    fontFamily: FONT_DISPLAY,
    fontStyle: '700',
    fontSize: `${size}px`,
    color,
    // A thinner outline than the old Lilita One style: Fredoka is already heavy and rounded.
    stroke: CSS.ink,
    strokeThickness: Math.max(3, Math.round(size * 0.11)),
    shadow: { offsetX: 0, offsetY: Math.max(2, Math.round(size * 0.06)), color: CSS.ink, blur: 0, fill: true, stroke: true },
    padding: { x: 4, y: 4 },
  };
}

/** The display font without outline — secondary copy on the same card. */
export function plainLabel(size: number, color = CSS.white): Style {
  return { fontFamily: FONT_DISPLAY, fontStyle: '600', fontSize: `${size}px`, color, padding: { x: 2, y: 2 } };
}

/** Inter for small body copy, subtitles and timers. */
export function bodyText(size: number, color = CSS.secondary, weight = 700): Style {
  return { fontFamily: FONT_BODY, fontSize: `${size}px`, fontStyle: String(weight), color, padding: { x: 2, y: 2 } };
}

export function hpColor(pct: number): number {
  if (pct > 0.6) return COLORS.hpFull;
  if (pct > 0.3) return COLORS.hpMid;
  return COLORS.hpLow;
}
