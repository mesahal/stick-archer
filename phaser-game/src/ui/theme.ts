import Phaser from 'phaser';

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

export const FONT_DISPLAY = '"Lilita One", "Arial Black", sans-serif';
export const FONT_BODY = 'Inter, "Helvetica Neue", Arial, sans-serif';

type Style = Phaser.Types.GameObjects.Text.TextStyle;

/** White Lilita One with a thick dark outline and hard drop shadow — the casual-game label. */
export function gameLabel(size: number, color = CSS.white): Style {
  return {
    fontFamily: FONT_DISPLAY,
    fontSize: `${size}px`,
    color,
    stroke: CSS.ink,
    strokeThickness: Math.max(3, Math.round(size * 0.16)),
    shadow: { offsetX: 0, offsetY: Math.max(2, Math.round(size * 0.07)), color: CSS.ink, blur: 0, fill: true, stroke: true },
    padding: { x: 4, y: 4 },
  };
}

/** Lilita One without outline — secondary copy on the same card. */
export function plainLabel(size: number, color = CSS.white): Style {
  return { fontFamily: FONT_DISPLAY, fontSize: `${size}px`, color, padding: { x: 2, y: 2 } };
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
