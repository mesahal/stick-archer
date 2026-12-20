import { DAMAGE } from '../config';
import { liveTunables } from './tunables';
import { ARCHER_IDS, ARCHERS, ArcherId, ARROWS, BASE_DRAW_TIME, BOWS, Gear, MAX_ARCHER_LEVEL, RARITY_BASE, Rarity, STARTER_GEAR } from './data';

export interface ArcherStats {
  maxHp: number;
  /** Multiplies body (30) and leg (15) damage. Headshots always kill (ECONOMY.md §4.2). */
  dmg: number;
  /** Seconds to reach full power. */
  drawTime: number;
  /** Multiplies the arrow speed range (the bow, ECONOMY.md §4.6). 1 with the Starter bow. */
  speedMul: number;
  /** Multiplies the wind's push on the arrow (the arrow, ECONOMY.md §4.6). 1 with the Starter arrow. */
  windMul: number;
}

/** ECONOMY.md §4.2: whole-number steps per level, then the gear's factors (§4.6). */
export function statsFor(id: ArcherId, level: number, gear: Gear = STARTER_GEAR): ArcherStats {
  // The owner's numbers (config/economy) override the base and the gear factors; the per-level steps stay in data.ts.
  const live = liveTunables().stats;
  const mine = liveTunables().archers[id];
  const b = { ...RARITY_BASE[ARCHERS[id].rarity], ...(mine && { hp: mine.hp, body: mine.body, speed: mine.speed, hpStep: mine.hpStep, bodyStep: mine.bodyStep, speedStep: mine.speedStep }) };
  const k = Math.max(0, Math.min(MAX_ARCHER_LEVEL, level) - 1);
  const bow = { ...(BOWS[gear.bow] ?? BOWS.training), ...live.bows[gear.bow] };
  const arrow = { ...(ARROWS[gear.arrow] ?? ARROWS.wooden), ...live.arrows[gear.arrow] };
  return {
    maxHp: b.hp + b.hpStep * k + bow.hp,
    // The archer's body-hit damage as a multiplier of the base 30, so Math.round(30 × dmg) is the whole number shown.
    dmg: ((b.body + b.bodyStep * k) / DAMAGE.body) * arrow.dmg,
    drawTime: BASE_DRAW_TIME,
    speedMul: ((b.speed + b.speedStep * k) / 100) * bow.speed,
    windMul: arrow.wind,
  };
}

/** The three whole numbers the Archers screen shows (archer only, no gear). */
export function archerPoints(id: ArcherId, level: number) {
  const s = statsFor(id, level);
  return { health: s.maxHp, damage: Math.round(DAMAGE.body * s.dmg), speed: Math.round(s.speedMul * 100) };
}

/** Wind resistance is worth a little Skill: a quarter of the share of wind it removes. */
const windValue = (gear: Gear) => 1 + 0.25 * (1 - (liveTunables().stats.arrows[gear.arrow]?.wind ?? (ARROWS[gear.arrow] ?? ARROWS.wooden).wind));

/**
 * ECONOMY.md §4.3 — "Skill": the geometric mean of Health, Damage and Arrow speed (each as a
 * multiple of the Common level-1 archer) × 100, so a level-1 Common with Starter gear is 100.
 * The gear counts too: a bow's extra health and speed, an arrow's damage and wind resistance. A geometric mean keeps the old product's ordering.
 */
export function powerOf(id: ArcherId, level: number, gear: Gear = STARTER_GEAR): number {
  const s = statsFor(id, level, gear);
  return Math.round(100 * Math.cbrt((s.maxHp / 100) * s.dmg * s.speedMul * windValue(gear)));
}

/**
 * A loadout whose Power is within ±band of `target` (ECONOMY.md §5: bots are generated at the
 * player's Power). Falls back to the closest one when nothing is inside the band. Bots carry
 * Starter gear; the gear is already counted in the player's Power target.
 */
export function loadoutNearPower(target: number, rng: () => number = Math.random, band = 0.02): { id: ArcherId; level: number } {
  const all: { id: ArcherId; level: number; p: number }[] = [];
  for (const id of ARCHER_IDS) for (let level = 1; level <= MAX_ARCHER_LEVEL; level++) all.push({ id, level, p: powerOf(id, level) });
  const inBand = all.filter((x) => Math.abs(x.p - target) / target <= band);
  if (inBand.length) {
    const pick = inBand[Math.floor(rng() * inBand.length)];
    return { id: pick.id, level: pick.level };
  }
  const best = all.reduce((a, b) => (Math.abs(b.p - target) < Math.abs(a.p - target) ? b : a));
  return { id: best.id, level: best.level };
}

/**
 * The number the Archers screen shows as SKILL, on Cricket League's small linear scale (ECONOMY.md §4.3):
 * Common 1 → 45, Rare 10 → 68, Epic 20 → 99, Legendary 30 → 120 (est.) over levels 1–10, plus a few points
 * for gear. It is for reading, not matching: it orders archers like `powerOf` (the real strength that
 * matchmaking, bots and presence use) but spaces them differently, so the matching bands stay on `powerOf`.
 */
export const SKILL_RANGE: Record<Rarity, [number, number]> = { common: [1, 45], rare: [10, 68], epic: [20, 99], legendary: [30, 120] };
export function skillOf(id: ArcherId, level: number, gear: Gear = STARTER_GEAR): number {
  const [lo, hi] = SKILL_RANGE[ARCHERS[id].rarity];
  const k = Math.max(0, Math.min(MAX_ARCHER_LEVEL, level) - 1) / (MAX_ARCHER_LEVEL - 1);
  const base = Math.round(lo + (hi - lo) * k);
  return base + Math.round((powerOf(id, level, gear) - powerOf(id, level)) / 3);
}

export const formatPower = (p: number) => p.toLocaleString('en-US');
