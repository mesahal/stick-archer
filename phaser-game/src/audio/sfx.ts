import { settings } from '../state/save';
import { creakSamples } from './creak';

/**
 * Procedural sound — synthesized with Web Audio, no audio files (the Unity build also
 * generated its SFX in code). The context is created lazily on the first user gesture,
 * which browsers require before audio can start. There is no music, by owner decision
 * (DECISIONS "No music in the game").
 */

let ctx: AudioContext | null = null;
let sfxBus: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let drawNode: { out: GainNode; stops: AudioScheduledSourceNode[] } | null = null;

function ensure(): AudioContext | null {
  if (ctx) return ctx;
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new AC();
    sfxBus = ctx.createGain();
    sfxBus.connect(ctx.destination);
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
  if (!ctx || !sfxBus) return;
  const mute = settings.muted ? 0 : 1;
  sfxBus.gain.setTargetAtTime(settings.sfx * mute, ctx.currentTime, 0.02);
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
  /** One peg of the Spin & Win wheel flicking the pointer; `pitch` 0..1 rises a little as the wheel slows. */
  tick(pitch = 0) {
    tone(900 + pitch * 500, 0.035, 'square', 0.14, 500 + pitch * 200);
    noise(0.02, 0.12, 3000, 'highpass');
  },
  /**
   * Wooden bow creaking under tension, lasting `drawTime` seconds (it stops at full draw). A
   * one-shot that ends by itself — never a loop — so no code path that forgets to stop it can
   * leave a sound ringing after the match. release()/cancelDraw() cut it short.
   */
  startDraw(drawTime = 1.2) {
    const c = ensure();
    if (!c || !sfxBus) return;
    Sfx.cancelDraw();
    const t = c.currentTime;
    const dur = Math.max(0.5, Math.min(1.8, drawTime));
    const samples = creakSamples({ sampleRate: c.sampleRate, duration: dur });
    const buf = c.createBuffer(1, samples.length, c.sampleRate);
    buf.getChannelData(0).set(samples);
    const src = c.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = 0.95 + Math.random() * 0.1;
    // Take the fizz off the top so it sounds like a heavy limb, not a door.
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3200;
    const out = c.createGain();
    out.gain.setValueAtTime(0.45, t);
    src.connect(lp).connect(out).connect(sfxBus);
    src.start(t);
    drawNode = { out, stops: [src] };
    src.onended = () => {
      if (drawNode?.out === out) drawNode = null;
    };
  },
  /** Cut the draw sound short (charge cancelled, scene left). Safe to call any time. */
  cancelDraw() {
    if (!drawNode || !ctx) return;
    const { out, stops } = drawNode;
    drawNode = null;
    const t = ctx.currentTime;
    out.gain.cancelScheduledValues(t);
    out.gain.setTargetAtTime(0.0001, t, 0.015);
    stops.forEach((n) => {
      try { n.stop(t + 0.08); } catch { /* already stopped */ }
    });
  },
  /**
   * Loosed arrow: a playful cartoon "twoing" — a triangle tone that drops from 1.5× to its base
   * pitch while an 18 Hz wobble on the pitch fades out. More power, higher pitch. Owner picked
   * it from a set of samples on 2026-11-28 (sample "I"); it replaced a twang + whoosh.
   */
  release(power: number) {
    Sfx.cancelDraw();
    const c = ensure();
    if (!c || !sfxBus) return;
    const t = c.currentTime;
    const p = Math.max(0, Math.min(1, power));
    const base = 260 + p * 80;
    const o = c.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(base * 1.5, t);
    o.frequency.exponentialRampToValueAtTime(base, t + 0.08);
    // The wobble: an LFO added to the pitch, its depth decaying so the tone settles.
    const lfo = c.createOscillator();
    lfo.frequency.setValueAtTime(18, t);
    const depth = c.createGain();
    depth.gain.setValueAtTime(base * 0.12, t);
    depth.gain.exponentialRampToValueAtTime(1, t + 0.35);
    lfo.connect(depth).connect(o.frequency);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.3, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
    o.connect(g).connect(sfxBus);
    o.start(t);
    lfo.start(t);
    o.stop(t + 0.4);
    lfo.stop(t + 0.4);
  },
  /**
   * One ratchet click of the matchmaking slot reel: a dry plastic tick, pitch nudged each time
   * so a run of them doesn't sound like a metronome. Played REEL_TEETH times per face that rolls past (MatchmakingScene).
   */
  reelTick() {
    const f = 1700 + Math.random() * 300;
    noise(0.03, 0.22, 2600, 'highpass');
    tone(f, 0.035, 'square', 0.05, f * 0.7);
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
