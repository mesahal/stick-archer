import { settings } from '../state/save';

/**
 * Procedural sound — synthesized with Web Audio, no audio files (the Unity build also
 * generated its SFX in code). The context is created lazily on the first user gesture,
 * which browsers require before audio can start.
 */

let ctx: AudioContext | null = null;
let sfxBus: GainNode | null = null;
let musicBus: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let musicTimer: number | null = null;
let drawNode: { osc: OscillatorNode; gain: GainNode } | null = null;

function ensure(): AudioContext | null {
  if (ctx) return ctx;
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new AC();
    sfxBus = ctx.createGain();
    musicBus = ctx.createGain();
    sfxBus.connect(ctx.destination);
    musicBus.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    applyVolumes();
  } catch {
    ctx = null;
  }
  return ctx;
}

export function unlockAudio() {
  const c = ensure();
  if (c && c.state === 'suspended') void c.resume();
}

export function applyVolumes() {
  if (!ctx || !sfxBus || !musicBus) return;
  const mute = settings.muted ? 0 : 1;
  sfxBus.gain.setTargetAtTime(settings.sfx * mute, ctx.currentTime, 0.02);
  musicBus.gain.setTargetAtTime(settings.music * 0.35 * mute, ctx.currentTime, 0.05);
}

function tone(freq: number, dur: number, type: OscillatorType, vol: number, slideTo?: number, delay = 0) {
  const c = ensure();
  if (!c || !sfxBus) return;
  const t = c.currentTime + delay;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(sfxBus);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(dur: number, vol: number, filterFreq: number, type: BiquadFilterType = 'lowpass', delay = 0) {
  const c = ensure();
  if (!c || !sfxBus || !noiseBuf) return;
  const t = c.currentTime + delay;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.value = filterFreq;
  const g = c.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(sfxBus);
  src.start(t);
  src.stop(t + dur + 0.02);
}

export const Sfx = {
  click() { tone(660, 0.06, 'triangle', 0.25, 880); },
  /** Creaking bow-string while charging; stopped by release()/cancelDraw(). */
  startDraw() {
    const c = ensure();
    if (!c || !sfxBus || drawNode) return;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(90, c.currentTime);
    o.frequency.linearRampToValueAtTime(240, c.currentTime + 1.5);
    g.gain.setValueAtTime(0.0001, c.currentTime);
    g.gain.linearRampToValueAtTime(0.05, c.currentTime + 0.2);
    o.connect(g).connect(sfxBus);
    o.start();
    drawNode = { osc: o, gain: g };
  },
  cancelDraw() {
    if (!drawNode || !ctx) return;
    const { osc, gain } = drawNode;
    gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.02);
    osc.stop(ctx.currentTime + 0.1);
    drawNode = null;
  },
  release(power: number) {
    Sfx.cancelDraw();
    noise(0.18, 0.35, 2500 + power * 2500, 'bandpass');
    tone(180 + power * 120, 0.12, 'triangle', 0.3, 70);
  },
  thud() { noise(0.12, 0.4, 600); tone(110, 0.1, 'sine', 0.3, 60); },
  hit() { noise(0.1, 0.5, 1800); tone(240, 0.12, 'square', 0.18, 120); },
  headshot() {
    noise(0.15, 0.6, 3000);
    tone(880, 0.25, 'square', 0.18, 1320);
    tone(1320, 0.3, 'triangle', 0.15, 1760, 0.08);
  },
  bird() { tone(1400, 0.08, 'sine', 0.2, 2200); tone(1800, 0.08, 'sine', 0.15, 2600, 0.07); },
  point() { [523, 659, 784].forEach((f, i) => tone(f, 0.18, 'triangle', 0.22, undefined, i * 0.07)); },
  victory() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.35, 'triangle', 0.25, undefined, i * 0.12)); },
  defeat() { [392, 330, 262].forEach((f, i) => tone(f, 0.4, 'sine', 0.22, undefined, i * 0.18)); },
  coins() { for (let i = 0; i < 6; i++) tone(1200 + i * 120, 0.07, 'square', 0.08, undefined, i * 0.05); },
  vibrate(ms: number) {
    if (!settings.vibration || settings.muted) return;
    // Browsers reject (and log an error for) vibrate() before the first user tap.
    const activation = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
    if (activation && !activation.hasBeenActive) return;
    try { navigator.vibrate?.(ms); } catch { /* unsupported */ }
  },
};

// ── Music: a soft four-chord loop scheduled ahead of time ─────────────────────
const CHORDS = [
  [220, 261.6, 329.6],
  [174.6, 220, 261.6],
  [196, 246.9, 293.7],
  [164.8, 207.7, 246.9],
];

export function startMusic() {
  const c = ensure();
  if (!c || !musicBus || musicTimer !== null) return;
  let bar = 0;
  let next = c.currentTime + 0.1;
  const barLen = 2.4;
  const schedule = () => {
    if (!ctx || !musicBus) return;
    while (next < ctx.currentTime + 1.2) {
      const chord = CHORDS[bar % CHORDS.length];
      chord.forEach((f, i) => {
        const o = ctx!.createOscillator();
        const g = ctx!.createGain();
        o.type = i === 0 ? 'triangle' : 'sine';
        o.frequency.value = i === 0 ? f / 2 : f;
        g.gain.setValueAtTime(0.0001, next);
        g.gain.linearRampToValueAtTime(0.12, next + 0.4);
        g.gain.linearRampToValueAtTime(0.0001, next + barLen);
        o.connect(g).connect(musicBus!);
        o.start(next);
        o.stop(next + barLen + 0.05);
      });
      // light arpeggio on top
      for (let k = 0; k < 4; k++) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'triangle';
        o.frequency.value = chord[k % 3] * 2;
        const t = next + k * (barLen / 4);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.05, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
        o.connect(g).connect(musicBus);
        o.start(t);
        o.stop(t + 0.55);
      }
      next += barLen;
      bar++;
    }
  };
  schedule();
  musicTimer = window.setInterval(schedule, 400);
}
