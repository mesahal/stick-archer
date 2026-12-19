import { readFileSync, existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ARCHERS, ARROW_IDS, BOW_IDS, TOURS } from './data';
import { BOW_ART, BOW_ANCHORS_BY_ART, BOWLESS_ART } from '../game/geometry';

const A = new URL('../../public/assets/', import.meta.url);
const png = (rel: string) => {
  const f = new URL(rel, A);
  expect(existsSync(f), rel).toBe(true);
  const b = readFileSync(f);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
};

describe('painted art files', () => {
  it('every archer art has four 360×480 poses', () => {
    for (const art of new Set(Object.values(ARCHERS).map((a) => a.art)))
      for (const pose of ['idle', 'charge', 'fire', 'ragdoll', 'duck']) expect(png(`chars/${art}_${pose}.png`), `${art}_${pose}`).toEqual({ w: 360, h: 480 });
  });
  it('every bow-less art has bow anchors (or the Adventurer defaults)', () => {
    for (const art of BOWLESS_ART) expect(art === 'adventurer' || BOW_ANCHORS_BY_ART[art], art).toBeTruthy();
  });
  it('every archer art is bow-less, so the equipped bow is always visible', () => {
    for (const a of Object.values(ARCHERS)) expect(BOWLESS_ART, a.id).toContain(a.art);
  });
  it('every archer has a portrait and every tour its arena background', () => {
    for (const art of new Set(Object.values(ARCHERS).map((a) => a.art))) expect(existsSync(new URL(`portraits/${art}.jpg`, A)), `portraits/${art}.jpg`).toBe(true);
    for (const t of TOURS) expect(existsSync(new URL(`bg/${t.bg}.jpg`, A)), `bg/${t.bg}.jpg`).toBe(true);
  });
  it('every bow and arrow has its image', () => {
    for (const id of BOW_IDS) {
      expect(BOW_ART[id], id).toBeTruthy();
      expect(png(`gear/bow_${id}.png`).h).toBe(538);
    }
    for (const id of ARROW_IDS) expect(png(`gear/arrow_${id}.png`).w).toBe(480);
  });
});
