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
