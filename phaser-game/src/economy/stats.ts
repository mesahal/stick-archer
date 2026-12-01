import { ARCHER_IDS, ARCHERS, ArcherId, ARROWS, BOWS, Gear, MAX_ARCHER_LEVEL, RARITY_BASE, STARTER_GEAR, UPGRADE_STEP } from './data';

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

/** ECONOMY.md §4.2: linear steps from the level-1 value, then the gear's factors (§4.6). */
export function statsFor(id: ArcherId, level: number, gear: Gear = STARTER_GEAR): ArcherStats {
  const b = RARITY_BASE[ARCHERS[id].rarity];
  const k = Math.max(0, Math.min(MAX_ARCHER_LEVEL, level) - 1);
  const bow = BOWS[gear.bow] ?? BOWS.training;
  const arrow = ARROWS[gear.arrow] ?? ARROWS.wooden;
  return {
    maxHp: Math.round(b.hp * (1 + UPGRADE_STEP.hp * k)),
    dmg: b.dmg * (1 + UPGRADE_STEP.dmg * k) * arrow.dmg,
    drawTime: b.draw * (1 - UPGRADE_STEP.draw * k) * bow.draw,
    speedMul: bow.speed,
    windMul: arrow.wind,
  };
}

/** The gear's share of Power (ECONOMY.md §4.6); 1 for Starter gear. */
export function gearPowerFactor(gear: Gear = STARTER_GEAR): number {
  const bow = BOWS[gear.bow] ?? BOWS.training;
  const arrow = ARROWS[gear.arrow] ?? ARROWS.wooden;
  return arrow.dmg * (1 / bow.draw) * bow.speed * (1 + 0.25 * (1 - arrow.wind));
}

/** ECONOMY.md §4.3 — 1,000 for a level-1 Common with Starter gear. */
export function powerOf(id: ArcherId, level: number, gear: Gear = STARTER_GEAR): number {
  const s = statsFor(id, level);
  const b = RARITY_BASE[ARCHERS[id].rarity];
  const exactHp = b.hp * (1 + UPGRADE_STEP.hp * (Math.max(1, Math.min(MAX_ARCHER_LEVEL, level)) - 1)); // unrounded, as in the design tables
  return Math.round(1000 * (exactHp / 100) * s.dmg * (1.5 / s.drawTime) * gearPowerFactor(gear));
}

/**
 * A loadout whose Power is within ±band of `target` (ECONOMY.md §5: bots are generated at the
 * player's Power). Falls back to the closest one when nothing is inside the band. Bots carry
 * Starter gear; the gear is already counted in the player's Power target.
 */
export function loadoutNearPower(target: number, rng: () => number = Math.random, band = 0.05): { id: ArcherId; level: number } {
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

export const formatPower = (p: number) => p.toLocaleString('en-US');
