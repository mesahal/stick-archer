import { GAME_H, GAME_W, PPU } from '../config';

/** Seeded PRNG (mulberry32) — same seed, same arena, which online play will need. */
export function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const rand = (lo: number, hi: number, r: () => number = Math.random) => lo + (hi - lo) * r();
export const DEG = Math.PI / 180;

/**
 * Render transform. Online, the simulation always runs in canonical (host) coordinates — seat 0
 * on the left — and the guest's screen is mirrored so every player sees themselves on the left.
 */
export const view = { mirror: false };
/** +1, or −1 when the view is mirrored: multiply a world-space x direction by this to draw it. */
export const viewSign = () => (view.mirror ? -1 : 1);

/** World units (y up, origin centre) → screen pixels. */
export const sx = (x: number) => GAME_W / 2 + x * viewSign() * PPU;
export const sy = (y: number) => GAME_H / 2 - y * PPU;
export const toWorldX = (px: number) => ((px - GAME_W / 2) / PPU) * viewSign();
export const toWorldY = (py: number) => (GAME_H / 2 - py) / PPU;

export interface Vec { x: number; y: number }

export interface Rect { x: number; y: number; w: number; h: number } // x,y = centre

export function pointInRect(p: Vec, r: Rect): boolean {
  return Math.abs(p.x - r.x) <= r.w / 2 && Math.abs(p.y - r.y) <= r.h / 2;
}

/** Segment a→b against a centred rect (slab test). Returns hit fraction 0..1 or -1. */
export function segmentRect(a: Vec, b: Vec, r: Rect): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  const slabs: [number, number, number][] = [
    [dx, a.x, r.x - r.w / 2],
    [dy, a.y, r.y - r.h / 2],
  ];
  const sizes = [r.w, r.h];
  for (let i = 0; i < 2; i++) {
    const [d, o, lo] = slabs[i];
    const hi = lo + sizes[i];
    if (Math.abs(d) < 1e-9) {
      if (o < lo || o > hi) return -1;
      continue;
    }
    let ta = (lo - o) / d;
    let tb = (hi - o) / d;
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta);
    t1 = Math.min(t1, tb);
    if (t0 > t1) return -1;
  }
  return t0;
}

/** Segment a→b against a circle. Returns hit fraction 0..1 or -1. */
export function segmentCircle(a: Vec, b: Vec, c: Vec, r: number): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const fx = a.x - c.x;
  const fy = a.y - c.y;
  const A = dx * dx + dy * dy;
  const B = 2 * (fx * dx + fy * dy);
  const C = fx * fx + fy * fy - r * r;
  if (C <= 0) return 0;
  if (A < 1e-12) return -1;
  const disc = B * B - 4 * A * C;
  if (disc < 0) return -1;
  const t = (-B - Math.sqrt(disc)) / (2 * A);
  return t >= 0 && t <= 1 ? t : -1;
}
