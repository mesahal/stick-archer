/**
 * Wood-creak synthesis for the bow draw. Real creaks are stick-slip friction: a train of tiny
 * irregular clicks, each ringing the wood's body resonances. As the limbs bend the clicks come
 * faster and the resonances rise slightly — that's what makes it read as "tension building".
 *
 * Pure (no Web Audio) so it can be unit-tested; sfx.ts copies the samples into an AudioBuffer.
 */

export interface CreakOptions {
  sampleRate: number;
  /** Seconds; normally the archer's draw time, so the creak stops at full draw. */
  duration: number;
  /** Random source, injectable for tests. */
  rand?: () => number;
}

/** Body resonances of a wooden bow limb: [Hz, decay per sample, mix]. */
const MODES: [number, number, number][] = [
  [310, 0.9965, 1.0],
  [690, 0.9945, 0.7],
  [1480, 0.991, 0.35],
  [2900, 0.985, 0.12],
];

export function creakSamples({ sampleRate: sr, duration, rand = Math.random }: CreakOptions): Float32Array {
  const n = Math.max(1, Math.floor(sr * duration));
  const excite = new Float32Array(n);

  // 1. Stick-slip clicks: rate climbs ~18 → 75 per second, with jitter and the odd stall.
  let t = 0.015 + rand() * 0.02;
  while (t < duration) {
    const p = t / duration;
    const i0 = Math.floor(t * sr);
    const amp = (0.45 + rand() * 0.55) * (0.6 + 0.4 * p);
    const len = Math.floor(sr * (0.0008 + rand() * 0.0012));
    for (let k = 0; k < len && i0 + k < n; k++) excite[i0 + k] += amp * (rand() * 2 - 1) * (1 - k / len);
    const rate = 18 + 57 * p * p;
    let gap = (1 / rate) * (0.55 + rand() * 0.9);
    if (rand() < 0.06) gap += 0.03 + rand() * 0.05; // grain catches, then lets go
    t += gap;
  }

  // 2. Ring each click through the wood resonators (two-pole filters), pitch rising with tension.
  const out = new Float32Array(n);
  for (const [f0, r, mix] of MODES) {
    const detune = 0.94 + rand() * 0.12;
    let y1 = 0;
    let y2 = 0;
    for (let i = 0; i < n; i++) {
      const p = i / n;
      const w = (2 * Math.PI * f0 * detune * (1 + 0.18 * p)) / sr;
      const y = (1 - r) * 4 * excite[i] + 2 * r * Math.cos(w) * y1 - r * r * y2;
      y2 = y1;
      y1 = y;
      out[i] += y * mix;
    }
  }

  // 3. Envelope (quick fade in, short fade out at full draw) and normalise.
  const fadeIn = Math.floor(sr * 0.03);
  const fadeOut = Math.floor(sr * Math.min(0.12, duration * 0.2));
  let peak = 0;
  for (let i = 0; i < n; i++) {
    let e = 1;
    if (i < fadeIn) e = i / fadeIn;
    if (i > n - fadeOut) e = Math.min(e, (n - i) / fadeOut);
    out[i] *= e;
    peak = Math.max(peak, Math.abs(out[i]));
  }
  if (peak > 0) for (let i = 0; i < n; i++) out[i] /= peak;
  return out;
}
