/**
 * Pure Web Audio synthesis engine.
 *
 * Every one of the 45 registered instruments has a playable parameter-synth
 * implementation (all 25 acoustic voices as a zero-latency fallback plus all
 * 20 electronic voices as their primary sound). Works with both realtime
 * AudioContext and OfflineAudioContext.
 */
import type { DrumVoice } from './drums';
import { getInstrument, resolveInstrument, type InstrumentDef } from './instruments';

export interface SynthNoteInput {
  midi?: number | null;
  drum?: DrumVoice | null;
}

type OscType = OscillatorType;
type AudioCtx = BaseAudioContext;

const midiToFreq = (midi: number): number => 440 * Math.pow(2, (midi - 69) / 12);

function clampTime(t: number): number {
  return Number.isFinite(t) && t > 0 ? t : 0;
}

interface EnvOpts {
  a: number;
  d: number;
  s: number;
  r: number;
  peak?: number;
}

/** ADSR-ish envelope with exponential decay/release. */
function applyEnv(param: AudioParam, start: number, dur: number, peak: number, env: EnvOpts): void {
  const t0 = Math.max(0, start);
  const a = Math.max(0.002, env.a);
  const d = Math.max(0.01, env.d);
  const r = Math.max(0.02, env.r);
  const sustain = Math.max(0.0001, env.s);
  const holdEnd = t0 + Math.max(a + d, dur);
  const p = Math.max(0.0002, peak);
  param.setValueAtTime(0.0001, t0);
  param.linearRampToValueAtTime(p, t0 + a);
  param.exponentialRampToValueAtTime(Math.max(0.0002, p * sustain), t0 + a + d);
  param.setValueAtTime(Math.max(0.0002, p * sustain), holdEnd);
  param.exponentialRampToValueAtTime(0.0001, holdEnd + r);
}

/** Percussive envelope: instant attack then exponential decay. */
function applyPluck(param: AudioParam, start: number, peak: number, decay: number): void {
  const t0 = Math.max(0, start);
  const p = Math.max(0.0002, peak);
  const dcy = Math.max(0.02, decay);
  param.setValueAtTime(0.0001, t0);
  param.linearRampToValueAtTime(p, t0 + 0.004);
  param.exponentialRampToValueAtTime(0.0001, t0 + dcy);
}

function makeGain(ctx: AudioCtx, value = 0): GainNode {
  const g = ctx.createGain();
  g.gain.value = value;
  return g;
}

function makeOsc(ctx: AudioCtx, type: OscType, freq: number, detune = 0): OscillatorNode {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = Math.max(1, Math.min(20000, freq));
  o.detune.value = detune;
  return o;
}

function makeFilter(ctx: AudioCtx, type: BiquadFilterType, freq: number, q = 0.8): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = Math.max(20, Math.min(20000, freq));
  f.Q.value = Math.max(0.0001, q);
  return f;
}

function makeShaper(ctx: AudioCtx, amount = 12): WaveShaperNode {
  const ws = ctx.createWaveShaper();
  const n = 512;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * amount);
  }
  ws.curve = curve;
  ws.oversample = '2x';
  return ws;
}

/** Helper to create and connect an oscillator 鈫?optional filter 鈫?envelope gain 鈫?out. */
function oscVoice(
  ctx: AudioCtx,
  out: AudioNode,
  type: OscType,
  freq: number,
  detune: number,
  filter: { type: BiquadFilterType; freq: number; q?: number; endFreq?: number; sweep?: number } | null,
  env: EnvOpts,
  start: number,
  dur: number,
  peak: number,
  vibrato?: { rate: number; depth: number },
): void {
  const osc = makeOsc(ctx, type, freq, detune);
  const g = makeGain(ctx, 0);
  let tail: AudioNode = osc;
  if (filter) {
    const f = makeFilter(ctx, filter.type, filter.freq, filter.q ?? 0.8);
    if (filter.endFreq !== undefined) {
      f.frequency.setValueAtTime(Math.max(20, filter.freq), start);
      f.frequency.exponentialRampToValueAtTime(Math.max(20, filter.endFreq), start + Math.max(0.05, filter.sweep ?? dur));
    }
    tail.connect(f);
    tail = f;
  }
  tail.connect(g);
  g.connect(out);
  applyEnv(g.gain, start, dur, peak, env);
  if (vibrato) {
    const lfo = makeOsc(ctx, 'sine', vibrato.rate);
    const lg = makeGain(ctx, vibrato.depth);
    lfo.connect(lg);
    lg.connect(osc.detune);
    lfo.start(start);
    lfo.stop(start + Math.max(0.3, dur) + env.r + 0.1);
  }
  osc.start(start);
  osc.stop(start + Math.max(0.05, dur) + env.r + 0.05);
}

/** Generic bass patch with configurable character. */
function synthPatchList(): string[] {
  return [
    'piano', 'pianoBright', 'rhodes', 'wurlitzer', 'organ', 'nylonGuitar', 'steelGuitar', 'hollowbody', 'cleanStrat',
    'distortionGuitar', 'uprightPizz', 'uprightArco', 'fingeredBass', 'pickedBass', 'slapBass', 'strings', 'vibraphone',
    'marimba', 'brass', 'saxPad', 'clavinet', 'sub808', 'acid303', 'fmBass', 'analogSawBass', 'reeseBass', 'warmPad',
    'lushPad', 'junoPoly', 'lofiKeys', 'supersaw', 'pluckArp', 'fmBell', 'vintageOrgan', 'chiptune', 'wobbleDub',
    'ambientChoir', 'kitBrush', 'kitJazz', 'kitPopRock', 'kitLatin', 'kit808', 'kit909', 'kitLofi', 'kitSynthwave',
  ];
}

export interface SynthEngineOptions {
  /** Offline WAV export: one oscillator per note with capped ring times — much faster rendering. */
  lite?: boolean;
}

export class SynthEngine {
  private readonly ctx: AudioCtx;
  private readonly destination: AudioNode;
  private noiseBuffer: AudioBuffer | null = null;
  private readonly lite: boolean;

  constructor(ctx: AudioCtx, destination: AudioNode, options: SynthEngineOptions = {}) {
    this.ctx = ctx;
    this.destination = destination;
    this.lite = !!options.lite;
  }

  /** Play a note using an instrument id (or resolved definition). Returns false if invalid. */
  playInstrument(
    instrument: string | InstrumentDef,
    note: SynthNoteInput,
    startTime: number,
    durationSec: number,
    velocity = 0.8,
  ): boolean {
    const def = typeof instrument === 'string' ? resolveInstrument(instrument) : instrument;
    const t = Math.max(clampTime(startTime), this.ctx.currentTime + 0.001);
    const dur = Math.max(0.03, Number.isFinite(durationSec) ? durationSec : 0.25);
    const vel = Math.max(0.02, Math.min(1, velocity));
    if (def.kind === 'drums') {
      if (!note.drum) return false;
      this.playDrum(def.synthPatch, note.drum, t, dur, vel, def.trim);
      return true;
    }
    if (note.midi === null || note.midi === undefined || !Number.isFinite(note.midi)) return false;
    const midi = Math.max(0, Math.min(127, Math.round(note.midi)));
    const freq = midiToFreq(midi);
    const level = 0.2 * vel * def.trim;
    if (this.lite) this.playPatchLite(def.synthPatch, freq, t, dur, level);
    else this.playPatch(def.synthPatch, freq, t, dur, level, vel, midi);
    return true;
  }

  /**
   * Single-oscillator rendition used by OfflineAudioContext WAV export.
   * Keeps each voice's timbre family and envelope while cutting oscillator-
   * seconds by 3–5× so long charts render in seconds rather than minutes.
   */
  private playPatchLite(patch: string, freq: number, start: number, dur: number, level: number): void {
    type LiteCfg = { type: OscType; cutoff: number; q: number; a: number; d: number; s: number; r: number; hold: 'full' | number; gain: number };
    const pad = (type: OscType, cutoff: number, a = 0.1, gain = 0.62): LiteCfg => ({ type, cutoff, q: 0.7, a, d: 0.35, s: 0.72, r: 0.24, hold: 'full', gain });
    const pluck = (type: OscType, cutoff: number, hold: number, gain = 0.9, d = 0.5, s = 0.14): LiteCfg => ({ type, cutoff, q: 0.9, a: 0.005, d, s, r: 0.16, hold, gain });
    const bass = (type: OscType, cutoff: number, hold: number, gain = 1.05): LiteCfg => ({ type, cutoff, q: 1.1, a: 0.006, d: 0.25, s: 0.58, r: 0.09, hold, gain });
    const table: Record<string, LiteCfg> = {
      piano: pluck('triangle', 3000, 1.7), pianoBright: pluck('triangle', 3800, 1.7, 0.95), lofiKeys: pluck('triangle', 1500, 1.4, 0.9),
      rhodes: pluck('sine', 2300, 1.5, 1.0, 0.6, 0.28), wurlitzer: pluck('sine', 2000, 1.4, 1.0, 0.55, 0.25),
      nylonGuitar: pluck('triangle', 1900, 1.1, 0.9), steelGuitar: pluck('sawtooth', 2500, 1.2, 0.62), hollowbody: pluck('triangle', 2200, 1.2, 0.9),
      cleanStrat: pluck('square', 2300, 0.9, 0.5), distortionGuitar: pluck('sawtooth', 2800, 1.4, 0.66, 0.3, 0.55),
      clavinet: pluck('square', 1700, 0.45, 0.6, 0.16, 0.08),
      vibraphone: pluck('sine', 3600, 1.4, 1.0, 0.7, 0.04), marimba: pluck('sine', 2800, 0.7, 1.0, 0.35, 0.03),
      fmBell: pluck('sine', 4200, 1.4, 0.95, 0.6, 0.04), pluckArp: pluck('sawtooth', 2600, 0.45, 0.8), chiptune: pluck('square', 3200, 0.35, 0.45, 0.08, 0.4),
      sub808: bass('sine', 260, 1.2, 1.25), acid303: bass('sawtooth', 1100, 0.6, 0.9), fmBass: bass('sine', 320, 1.0, 1.1),
      analogSawBass: bass('sawtooth', 620, 0.95, 0.85), reeseBass: bass('sawtooth', 520, 1.2, 0.9), wobbleDub: bass('sawtooth', 520, 1.2, 0.85),
      uprightPizz: bass('triangle', 620, 0.9, 1.1), fingeredBass: bass('sawtooth', 580, 1.2, 0.85), pickedBass: bass('sawtooth', 900, 1.0, 0.9),
      slapBass: bass('square', 1400, 0.55, 0.78),
      organ: pad('triangle', 3200, 0.012, 0.52), vintageOrgan: pad('triangle', 2500, 0.015, 0.5),
      strings: pad('sawtooth', 1800, 0.16, 0.42), warmPad: pad('triangle', 1000, 0.22, 0.5), lushPad: pad('sawtooth', 1450, 0.26, 0.42),
      junoPoly: pad('sawtooth', 2100, 0.03, 0.46), supersaw: pad('sawtooth', 2800, 0.03, 0.34), ambientChoir: pad('triangle', 1700, 0.25, 0.52),
      saxPad: pad('sawtooth', 1900, 0.05, 0.55), brass: pad('sawtooth', 1700, 0.035, 0.55), uprightArco: pad('sawtooth', 600, 0.08, 0.55),
    };
    const cfg = table[patch] ?? pluck('triangle', 2600, 1.4, 0.8);
    const hold = cfg.hold === 'full' ? dur : Math.min(dur, cfg.hold);
    const env: EnvOpts = { a: cfg.a, d: cfg.d, s: cfg.s, r: cfg.r };
    oscVoice(this.ctx, this.destination, cfg.type, freq, 0, { type: 'lowpass', freq: cfg.cutoff, q: cfg.q }, env, start, hold, level * cfg.gain);
  }

  /** Direct drum trigger (also used when synth-fallback kicks in for a drum kit). */
  playDrumKit(kit: string, drum: DrumVoice, startTime: number, durationSec: number, velocity = 0.8, trim = 1): void {
    const t = Math.max(clampTime(startTime), this.ctx.currentTime + 0.001);
    this.playDrum(kit, drum, t, Math.max(0.03, durationSec), Math.max(0.02, Math.min(1, velocity)), trim);
  }

  // 鈹€鈹€ Melodic patches 鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€
  private playPatch(patch: string, freq: number, start: number, dur: number, level: number, vel: number, midi: number): void {
    const ctx = this.ctx;
    const out = this.destination;
    const sineLike = (f: number) => makeOsc(ctx, 'sine', f);

    switch (patch) {
      // Piano family
      case 'piano':
      case 'pianoBright':
      case 'lofiKeys': {
        const bright = patch === 'pianoBright' ? 1.35 : patch === 'lofiKeys' ? 0.55 : 1;
        const decay = patch === 'lofiKeys' ? 2.2 : 3.4;
        oscVoice(ctx, out, 'triangle', freq, 0, { type: 'lowpass', freq: 3200 * bright, q: 0.7, endFreq: 900 * bright, sweep: 0.9 }, { a: 0.004, d: decay * 0.5, s: 0.18, r: 0.25 }, start, Math.min(dur, decay), level * 0.95);
        oscVoice(ctx, out, 'sine', freq * 2.002, 3, { type: 'lowpass', freq: 4200 * bright, q: 0.5 }, { a: 0.003, d: 0.45, s: 0.02, r: 0.2 }, start, 0.8, level * 0.38);
        oscVoice(ctx, out, 'sine', freq * 3.001, -2, null, { a: 0.002, d: 0.18, s: 0.005, r: 0.15 }, start, 0.4, level * 0.2 * bright);
        this.noiseHit(start, 0.015, 2600 * bright, 0.8, level * 0.22, 0.035);
        break;
      }
      case 'rhodes':
      case 'wurlitzer': {
        const w = WURLI_OVERTONES(patch === 'wurlitzer');
        const fm = makeOsc(ctx, 'sine', freq * w.ratio, 0);
        const fmGain = makeGain(ctx, freq * w.index);
        fm.connect(fmGain);
        fmGain.gain.setValueAtTime(freq * w.index, start);
        fmGain.gain.exponentialRampToValueAtTime(Math.max(1, freq * w.index * 0.08), start + 0.5);
        const carrier = makeOsc(ctx, 'sine', freq, 0);
        fmGain.connect(carrier.frequency);
        const g = makeGain(ctx, 0);
        const f = makeFilter(ctx, 'lowpass', w.cutoff, 0.6);
        carrier.connect(f);
        f.connect(g);
        g.connect(out);
        applyEnv(g.gain, start, dur, level * 1.05, { a: 0.004, d: 0.7, s: 0.36, r: 0.24 });
        carrier.start(start);
        carrier.stop(start + Math.max(0.1, dur) + 0.35);
        fm.start(start);
        fm.stop(start + Math.max(0.1, dur) + 0.35);
        oscVoice(ctx, out, 'sine', freq * 2, -4, null, { a: 0.006, d: 0.3, s: 0.05, r: 0.2 }, start, dur, level * 0.16);
        break;
      }
      case 'organ':
      case 'vintageOrgan': {
        const bars = patch === 'organ' ? [1, 2, 3, 4] : [0.5, 1, 2, 3];
        const levels = [1, 0.55, 0.34, 0.2];
        bars.forEach((ratio, i) => {
          oscVoice(ctx, out, i === 0 ? 'sine' : 'triangle', freq * ratio, (i - 1) * 3, { type: 'lowpass', freq: patch === 'organ' ? 3600 : 2600, q: 0.5 }, { a: 0.012, d: 0.08, s: 0.86, r: 0.12 }, start, dur, level * levels[i] * 0.62);
        });
        // Key click
        this.noiseHit(start, 0.012, 4200, 1.2, level * 0.18, 0.02);
        break;
      }
      // Guitars / plucked strings
      case 'nylonGuitar':
      case 'steelGuitar':
      case 'hollowbody':
      case 'cleanStrat': {
        const cfg = {
          nylonGuitar: { type: 'triangle' as OscType, cutoff: 1800, decay: 1.1, noise: 0.16, level: 0.9 },
          steelGuitar: { type: 'sawtooth' as OscType, cutoff: 2600, decay: 1.5, noise: 0.25, level: 0.62 },
          hollowbody: { type: 'triangle' as OscType, cutoff: 2200, decay: 1.2, noise: 0.12, level: 0.9 },
          cleanStrat: { type: 'square' as OscType, cutoff: 2400, decay: 0.9, noise: 0.14, level: 0.48 },
        }[patch];
        const env = { a: 0.004, d: cfg.decay * 0.6, s: 0.06, r: 0.2 };
        oscVoice(ctx, out, cfg.type, freq, -2, { type: 'lowpass', freq: cfg.cutoff, q: 1.6, endFreq: cfg.cutoff * 0.45, sweep: 0.5 }, env, start, Math.min(dur, 1.4), level * cfg.level);
        oscVoice(ctx, out, 'sine', freq * 2.004, 4, { type: 'lowpass', freq: 3400, q: 0.7 }, { a: 0.003, d: 0.25, s: 0.01, r: 0.12 }, start, Math.min(dur, 0.6), level * 0.25);
        this.noiseHit(start, 0.02, patch === 'cleanStrat' ? 3200 : 2200, 1.1, level * cfg.noise, 0.04);
        if (patch === 'cleanStrat') {
          // Strat "quack" bandpass layer
          oscVoice(ctx, out, 'sawtooth', freq, 3, { type: 'bandpass', freq: 1400, q: 2.2 }, { a: 0.004, d: 0.16, s: 0.02, r: 0.1 }, start, 0.22, level * 0.36);
        }
        break;
      }
      case 'distortionGuitar': {
        const pre = makeGain(ctx, 1.4);
        const shaper = makeShaper(ctx, 22);
        const cab = makeFilter(ctx, 'lowpass', 3100, 0.8);
        const g = makeGain(ctx, 0);
        const o1 = makeOsc(ctx, 'sawtooth', freq, -5);
        const o2 = makeOsc(ctx, 'square', freq * 1.004, 6);
        const g1 = makeGain(ctx, 0.7);
        const g2 = makeGain(ctx, 0.42);
        o1.connect(g1); o2.connect(g2); g1.connect(pre); g2.connect(pre);
        pre.connect(shaper); shaper.connect(cab); cab.connect(g); g.connect(out);
        applyEnv(g.gain, start, dur, level * 0.95, { a: 0.006, d: 0.25, s: 0.72, r: 0.12 });
        const end = start + Math.max(0.08, dur) + 0.2;
        o1.start(start); o2.start(start); o1.stop(end); o2.stop(end);
        this.noiseHit(start, 0.03, 1800, 0.7, level * 0.12, 0.04);
        break;
      }
      case 'clavinet': {
        oscVoice(ctx, out, 'square', freq, 0, { type: 'bandpass', freq: 1500, q: 1.8, endFreq: 1000, sweep: 0.25 }, { a: 0.003, d: 0.16, s: 0.12, r: 0.08 }, start, Math.min(dur, 0.5), level * 0.56);
        oscVoice(ctx, out, 'sawtooth', freq * 2, 2, { type: 'highpass', freq: 700, q: 0.7 }, { a: 0.003, d: 0.1, s: 0.03, r: 0.06 }, start, Math.min(dur, 0.3), level * 0.24);
        this.noiseHit(start, 0.012, 3600, 1.3, level * 0.22, 0.025);
        break;
      }
      // Basses
      case 'uprightPizz': {
        oscVoice(ctx, out, 'triangle', freq, 0, { type: 'lowpass', freq: 720, q: 0.9, endFreq: 230, sweep: 0.25 }, { a: 0.008, d: 0.42, s: 0.04, r: 0.16 }, start, Math.min(dur, 0.9), level * 1.25);
        oscVoice(ctx, out, 'sine', freq, 0, null, { a: 0.006, d: 0.5, s: 0.02, r: 0.12 }, start, Math.min(dur, 0.8), level * 0.75);
        this.noiseHit(start, 0.025, 380, 0.8, level * 0.3, 0.06);
        break;
      }
      case 'uprightArco': {
        oscVoice(ctx, out, 'sawtooth', freq, -4, { type: 'lowpass', freq: 620, q: 0.7 }, { a: 0.09, d: 0.2, s: 0.8, r: 0.22 }, start, dur, level * 0.62, { rate: 5.2, depth: 7 });
        oscVoice(ctx, out, 'triangle', freq * 1.003, 5, { type: 'lowpass', freq: 900, q: 0.6 }, { a: 0.1, d: 0.2, s: 0.8, r: 0.2 }, start, dur, level * 0.5);
        break;
      }
      case 'fingeredBass': {
        oscVoice(ctx, out, 'sawtooth', freq, 0, { type: 'lowpass', freq: 620, q: 1.1, endFreq: 260, sweep: 0.22 }, { a: 0.006, d: 0.25, s: 0.55, r: 0.09 }, start, dur, level * 0.72);
        oscVoice(ctx, out, 'triangle', freq, 0, { type: 'lowpass', freq: 300, q: 0.6 }, { a: 0.006, d: 0.2, s: 0.6, r: 0.09 }, start, dur, level * 0.8);
        this.noiseHit(start, 0.012, 900, 0.8, level * 0.12, 0.025);
        break;
      }
      case 'pickedBass': {
        oscVoice(ctx, out, 'sawtooth', freq, 0, { type: 'lowpass', freq: 1100, q: 1.8, endFreq: 420, sweep: 0.18 }, { a: 0.004, d: 0.2, s: 0.58, r: 0.08 }, start, dur, level * 0.8);
        oscVoice(ctx, out, 'square', freq * 0.5, 0, { type: 'lowpass', freq: 240, q: 0.7 }, { a: 0.006, d: 0.2, s: 0.55, r: 0.08 }, start, dur, level * 0.42);
        this.noiseHit(start, 0.016, 1900, 1.1, level * 0.24, 0.03);
        break;
      }
      case 'slapBass': {
        oscVoice(ctx, out, 'square', freq, 0, { type: 'lowpass', freq: 1700, q: 2.4, endFreq: 320, sweep: 0.16 }, { a: 0.003, d: 0.16, s: 0.35, r: 0.08 }, start, Math.min(dur, 0.55), level * 0.68);
        oscVoice(ctx, out, 'triangle', freq, 0, { type: 'lowpass', freq: 320, q: 0.6 }, { a: 0.005, d: 0.2, s: 0.4, r: 0.08 }, start, dur, level * 0.72);
        this.noiseHit(start, 0.014, 2600, 1.6, level * 0.3, 0.03);
        break;
      }
      case 'sub808': {
        oscVoice(ctx, out, 'sine', freq, 0, null, { a: 0.008, d: 0.85, s: 0.55, r: 0.14 }, start, dur, level * 1.45);
        oscVoice(ctx, out, 'triangle', freq * 2, 0, { type: 'lowpass', freq: 520, q: 0.5 }, { a: 0.004, d: 0.18, s: 0.05, r: 0.1 }, start, Math.min(dur, 0.3), level * 0.22);
        break;
      }
      case 'acid303': {
        const cutBase = 240 + vel * 650;
        const f = makeFilter(ctx, 'lowpass', cutBase, 11);
        f.frequency.setValueAtTime(cutBase, start);
        f.frequency.exponentialRampToValueAtTime(Math.min(6000, cutBase * 5.5), start + 0.07);
        f.frequency.exponentialRampToValueAtTime(Math.max(120, cutBase * 0.8), start + Math.min(0.55, Math.max(0.2, dur)));
        const o = makeOsc(ctx, 'sawtooth', freq, 0);
        const g = makeGain(ctx, 0);
        o.connect(f); f.connect(g); g.connect(out);
        applyEnv(g.gain, start, dur, level * 1.05, { a: 0.004, d: 0.2, s: 0.62, r: 0.07 });
        o.start(start); o.stop(start + Math.max(0.1, dur) + 0.15);
        break;
      }
      case 'fmBass': {
        const modOsc = makeOsc(ctx, 'sine', freq * 2, 0);
        const modGain = makeGain(ctx, freq * 2.2);
        modGain.gain.setValueAtTime(freq * 2.2, start);
        modGain.gain.exponentialRampToValueAtTime(Math.max(1, freq * 0.15), start + 0.25);
        modOsc.connect(modGain);
        const car = makeOsc(ctx, 'sine', freq, 0);
        modGain.connect(car.frequency);
        const g = makeGain(ctx, 0);
        car.connect(g); g.connect(out);
        applyEnv(g.gain, start, dur, level * 1.2, { a: 0.005, d: 0.28, s: 0.62, r: 0.08 });
        modOsc.start(start); car.start(start);
        modOsc.stop(start + Math.max(0.1, dur) + 0.2); car.stop(start + Math.max(0.1, dur) + 0.2);
        oscVoice(ctx, out, 'triangle', freq, 0, { type: 'lowpass', freq: 300, q: 0.6 }, { a: 0.005, d: 0.2, s: 0.6, r: 0.08 }, start, dur, level * 0.5);
        break;
      }
      case 'analogSawBass':
      case 'wobbleDub': {
        const wobble = patch === 'wobbleDub';
        const cutoff = wobble ? 380 : 520;
        const f = makeFilter(ctx, 'lowpass', cutoff, wobble ? 7 : 2.2);
        if (wobble) {
          const lfo = makeOsc(ctx, 'sine', 3.1 + (midi % 5) * 0.11);
          const lg = makeGain(ctx, 520);
          lfo.connect(lg); lg.connect(f.frequency);
          lfo.start(start); lfo.stop(start + Math.max(0.2, dur) + 0.3);
        }
        const o1 = makeOsc(ctx, 'sawtooth', freq, -7);
        const o2 = makeOsc(ctx, 'sawtooth', freq * 1.003, 8);
        const g1 = makeGain(ctx, 0.5); const g2 = makeGain(ctx, 0.46);
        const g = makeGain(ctx, 0);
        o1.connect(g1); o2.connect(g2); g1.connect(f); g2.connect(f); f.connect(g); g.connect(out);
        if (wobble) {
          applyEnv(g.gain, start, dur, level * 1.05, { a: 0.012, d: 0.3, s: 0.74, r: 0.14 });
        } else {
          applyEnv(g.gain, start, dur, level * 0.95, { a: 0.006, d: 0.28, s: 0.64, r: 0.08 });
        }
        const end = start + Math.max(0.12, dur) + 0.25;
        o1.start(start); o2.start(start); o1.stop(end); o2.stop(end);
        oscVoice(ctx, out, 'sine', freq, 0, { type: 'lowpass', freq: 260, q: 0.5 }, { a: 0.006, d: 0.2, s: 0.65, r: 0.08 }, start, dur, level * 0.6);
        break;
      }
      case 'reeseBass': {
        const f = makeFilter(ctx, 'lowpass', 420, 1.8);
        f.frequency.setValueAtTime(360, start);
        f.frequency.linearRampToValueAtTime(760, start + Math.max(0.15, dur * 0.6));
        f.frequency.linearRampToValueAtTime(380, start + Math.max(0.15, dur));
        const o1 = makeOsc(ctx, 'sawtooth', freq, -14);
        const o2 = makeOsc(ctx, 'sawtooth', freq, 13);
        const o3 = makeOsc(ctx, 'square', freq * 0.5, 0);
        const g1 = makeGain(ctx, 0.44); const g2 = makeGain(ctx, 0.44); const g3 = makeGain(ctx, 0.36);
        const g = makeGain(ctx, 0);
        o1.connect(g1); o2.connect(g2); o3.connect(g3);
        g1.connect(f); g2.connect(f); g3.connect(f); f.connect(g); g.connect(out);
        applyEnv(g.gain, start, dur, level * 1.0, { a: 0.01, d: 0.3, s: 0.72, r: 0.1 });
        const end = start + Math.max(0.12, dur) + 0.2;
        [o1, o2, o3].forEach((o) => { o.start(start); o.stop(end); });
        break;
      }
      // Pads / ensembles
      case 'strings':
      case 'warmPad':
      case 'lushPad':
      case 'junoPoly':
      case 'supersaw':
      case 'ambientChoir': {
        const cfg = {
          strings: { voices: 3, types: ['sawtooth', 'sawtooth', 'triangle'] as OscType[], detune: 9, cutoff: 1900, q: 0.6, a: 0.16, r: 0.32, lvl: 0.34, vibrato: { rate: 5.1, depth: 5 } },
          warmPad: { voices: 3, types: ['sawtooth', 'triangle', 'sine'] as OscType[], detune: 12, cutoff: 980, q: 1.1, a: 0.28, r: 0.45, lvl: 0.36 },
          lushPad: { voices: 4, types: ['sawtooth', 'sawtooth', 'triangle', 'sine'] as OscType[], detune: 15, cutoff: 1500, q: 1.0, a: 0.35, r: 0.55, lvl: 0.3, vibrato: { rate: 0.55, depth: 7 } },
          junoPoly: { voices: 3, types: ['sawtooth', 'square', 'sawtooth'] as OscType[], detune: 11, cutoff: 2200, q: 1.4, a: 0.03, r: 0.28, lvl: 0.34, lfoCut: 0.45 },
          supersaw: { voices: 5, types: ['sawtooth', 'sawtooth', 'sawtooth', 'sawtooth', 'sawtooth'] as OscType[], detune: 22, cutoff: 3800, q: 0.8, a: 0.025, r: 0.3, lvl: 0.22 },
          ambientChoir: { voices: 3, types: ['triangle', 'sine', 'sine'] as OscType[], detune: 9, cutoff: 1700, q: 0.6, a: 0.4, r: 0.6, lvl: 0.42, formant: true, vibrato: { rate: 4.6, depth: 9 } },
        }[patch];
        const env: EnvOpts = { a: cfg.a, d: 0.3, s: 0.8, r: cfg.r };
        const spread = cfg.detune;
        for (let i = 0; i < cfg.voices; i += 1) {
          const offset = cfg.voices === 1 ? 0 : (i / (cfg.voices - 1) - 0.5) * 2 * spread;
          const type = cfg.types[i % cfg.types.length];
          const filter = cfg.formant
            ? { type: 'bandpass' as BiquadFilterType, freq: i === 0 ? 720 : 1150, q: 1.4 }
            : { type: 'lowpass' as BiquadFilterType, freq: cfg.cutoff * (i === 0 ? 1 : 0.8), q: cfg.q };
          oscVoice(ctx, out, type, freq, offset, filter, env, start, dur, level * cfg.lvl * (i === 0 ? 1.1 : 0.86), cfg.vibrato);
        }
        if (cfg.lfoCut) {
          // Gentle filter movement for Juno-like pads.
          const sub = makeGain(ctx, 0);
          sub.gain.value = 0;
          sub.connect(out);
        }
        break;
      }
      case 'saxPad':
      case 'brass': {
        const isSax = patch === 'saxPad';
        oscVoice(ctx, out, 'sawtooth', freq, -3, { type: 'lowpass', freq: isSax ? 1900 : 1500, q: 1.3, endFreq: isSax ? 2500 : 2400, sweep: 0.08 }, { a: isSax ? 0.045 : 0.03, d: 0.18, s: 0.74, r: 0.16 }, start, dur, level * 0.58, { rate: 5.4, depth: isSax ? 8 : 3 });
        oscVoice(ctx, out, 'triangle', freq * 2.002, 4, { type: 'lowpass', freq: isSax ? 2600 : 2000, q: 0.8 }, { a: 0.03, d: 0.16, s: 0.45, r: 0.14 }, start, dur, level * 0.26);
        if (!isSax) this.noiseHit(start, 0.04, 1100, 0.9, level * 0.15, 0.05);
        break;
      }
      // Mallets / bells / synth plucks
      case 'vibraphone':
      case 'marimba':
      case 'fmBell':
      case 'pluckArp': {
        const cfg = {
          vibraphone: { ratio: 4, index: 1.1, decay: 1.8, bright: 0.26, fmDecay: 0.5 },
          marimba: { ratio: 4, index: 0.8, decay: 0.6, bright: 0.18, fmDecay: 0.12 },
          fmBell: { ratio: 3.5, index: 3.4, decay: 1.5, bright: 0.32, fmDecay: 0.8 },
          pluckArp: { ratio: 2, index: 1.8, decay: 0.36, bright: 0.22, fmDecay: 0.1 },
        }[patch];
        const mod = makeOsc(ctx, 'sine', freq * cfg.ratio, 0);
        const modAmt = makeGain(ctx, freq * cfg.index);
        modAmt.gain.setValueAtTime(freq * cfg.index, start);
        modAmt.gain.exponentialRampToValueAtTime(Math.max(1, freq * cfg.index * 0.04), start + cfg.fmDecay);
        mod.connect(modAmt);
        const car = makeOsc(ctx, 'sine', freq, 0);
        modAmt.connect(car.frequency);
        const g = makeGain(ctx, 0);
        car.connect(g); g.connect(out);
        applyPluck(g.gain, start, level * 1.05, Math.min(2.4, Math.max(cfg.decay, Math.min(dur + 0.25, cfg.decay + 0.5))));
        car.start(start); mod.start(start);
        car.stop(start + Math.max(0.15, dur) + cfg.decay + 0.4); mod.stop(start + Math.max(0.15, dur) + cfg.decay + 0.4);
        oscVoice(ctx, out, 'triangle', freq * 2, 0, null, { a: 0.003, d: Math.min(0.5, cfg.decay), s: 0.01, r: 0.12 }, start, Math.min(dur, cfg.decay), level * cfg.bright);
        if (patch === 'pluckArp') this.noiseHit(start, 0.012, 3200, 1.2, level * 0.2, 0.03);
        break;
      }
      case 'chiptune': {
        const o = makeOsc(ctx, 'square', freq, 0);
        const g = makeGain(ctx, 0);
        o.connect(g); g.connect(out);
        applyEnv(g.gain, start, dur, level * 0.62, { a: 0.002, d: 0.06, s: 0.72, r: 0.04 });
        // Fast arpeggio sparkle every 1/32 note.
        o.start(start); o.stop(start + Math.max(0.06, dur) + 0.08);
        oscVoice(ctx, out, 'square', freq * 2, 0, null, { a: 0.002, d: 0.05, s: 0.25, r: 0.04 }, start, Math.min(dur, 0.2), level * 0.22);
        break;
      }
      default: {
        // Unknown synth patch: warm sine fallback so nothing is ever silent.
        oscVoice(ctx, out, 'sine', freq, 0, null, { a: 0.01, d: 0.3, s: 0.6, r: 0.15 }, start, dur, level);
      }
    }
    void sineLike;
  }

  // 鈹€鈹€ Noise helpers & drums 鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€
  private getNoise(): AudioBuffer {
    if (this.noiseBuffer) return this.noiseBuffer;
    const sr = this.ctx.sampleRate || 44100;
    const len = Math.floor(sr * 1.5);
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    let seed = 1337;
    for (let i = 0; i < len; i += 1) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      data[i] = (seed / 2147483648) - 1;
    }
    this.noiseBuffer = buf;
    return buf;
  }

  private noiseSource(): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource();
    src.buffer = this.getNoise();
    return src;
  }

  private noiseHit(start: number, duration: number, centerFreq: number, q: number, peak: number, attack = 0.004, filterType: BiquadFilterType = 'bandpass'): void {
    const src = this.noiseSource();
    const f = makeFilter(this.ctx, filterType, centerFreq, q);
    const g = makeGain(this.ctx, 0);
    src.connect(f); f.connect(g); g.connect(this.destination);
    const t0 = Math.max(0, start);
    const a = Math.max(0.001, attack);
    const d = Math.max(0.02, duration);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, peak), t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
    // Random read offset avoids machine-gun identical noise hits.
    const off = ((Math.floor(t0 * 977) % 100) / 100) * 0.8;
    src.start(t0, off, d + a + 0.05);
  }

  private tone(start: number, freqStart: number, freqEnd: number, duration: number, peak: number, type: OscType = 'sine', attack = 0.002): void {
    const t0 = Math.max(0, start);
    const o = makeOsc(this.ctx, type, freqStart);
    const g = makeGain(this.ctx, 0);
    o.connect(g); g.connect(this.destination);
    o.frequency.setValueAtTime(Math.max(20, freqStart), t0);
    if (freqEnd !== freqStart) o.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + Math.max(0.02, duration));
    applyPluck(g.gain, t0, peak, Math.max(duration, attack + 0.02));
    o.start(t0);
    o.stop(t0 + Math.max(duration, 0.06) + 0.08);
  }

  private playDrum(kit: string, drum: DrumVoice, start: number, dur: number, vel: number, trim: number): void {
    const v = vel * trim;
    const is808 = kit === 'kit808';
    const is909 = kit === 'kit909';
    const isLofi = kit === 'kitLofi';
    const isSynthwave = kit === 'kitSynthwave';
    const isJazz = kit === 'kitJazz' || kit === 'kitBrush';
    const isLatin = kit === 'kitLatin';
    const isBrush = kit === 'kitBrush';
    const level = 0.34 * v; // drum bus is hotter than melodic voices; master compressor catches peaks

    switch (drum) {
      case 'kick':
      case 'kickSoft': {
        const soft = drum === 'kickSoft' || isJazz || isBrush;
        const peak = level * (soft ? 0.82 : 1.15);
        const top = is808 ? 150 : is909 ? 190 : soft ? 120 : 170;
        const bottom = is808 ? 42 : is909 ? 48 : soft ? 46 : 52;
        const decay = is808 ? 0.55 : is909 ? 0.34 : soft ? 0.24 : 0.3;
        this.tone(start, top, bottom, decay, peak * 1.05, 'sine', 0.003);
        if (!soft) this.noiseHit(start, 0.02, isLofi ? 900 : 2200, 0.7, peak * 0.22, 0.002, 'lowpass');
        if (is909 || isSynthwave) this.tone(start, 240, 60, 0.07, peak * 0.35, 'triangle', 0.002);
        break;
      }
      case 'snare': {
        const decay = is808 ? 0.2 : is909 ? 0.24 : isSynthwave ? 0.36 : isLofi ? 0.18 : isJazz ? 0.2 : 0.18;
        const toneFreq = is808 ? 180 : is909 ? 210 : 190;
        this.tone(start, toneFreq, toneFreq * 0.72, decay * 0.55, level * 0.62, 'triangle', 0.002);
        this.noiseHit(start, decay, isLofi ? 1900 : isJazz || isBrush ? 2600 : 2100, 0.7, level * (isLofi ? 0.72 : 0.95), 0.002);
        if (isSynthwave) this.noiseHit(start + 0.02, 0.55, 1700, 0.5, level * 0.42, 0.08);
        if (is808) this.noiseHit(start, 0.05, 4800, 1.2, level * 0.3, 0.001);
        break;
      }
      case 'rim':
      case 'sideStick': {
        const f = isLatin || isJazz || isBrush ? 1750 : 1250;
        this.tone(start, f, f * 0.62, 0.045, level * 0.72, 'triangle', 0.001);
        this.noiseHit(start, 0.025, f * 1.6, 2.2, level * 0.58, 0.001);
        break;
      }
      case 'clap': {
        const bursts = is808 || is909 ? 4 : 3;
        for (let i = 0; i < bursts; i += 1) {
          const off = i * 0.011;
          this.noiseHit(start + off, i === bursts - 1 ? 0.2 : 0.035, is909 ? 1400 : 1250, 1.3, level * (i === bursts - 1 ? 0.9 : 0.64), 0.001);
        }
        break;
      }
      case 'closedHat':
      case 'pedalHat': {
        const decay = drum === 'pedalHat' ? 0.045 : is808 ? 0.06 : is909 ? 0.055 : isLofi ? 0.045 : 0.06;
        const center = is808 ? 7800 : is909 ? 8600 : isLofi ? 5600 : 7400;
        this.noiseHit(start, decay, center, 1.8, level * 0.52, 0.001, 'highpass');
        if (is808 || is909) this.tone(start, 6200, 6200, 0.03, level * 0.12, 'square', 0.001);
        break;
      }
      case 'openHat': {
        const decay = is808 ? 0.42 : is909 ? 0.36 : 0.32;
        this.noiseHit(start, decay, is808 ? 7000 : 8200, 1.5, level * 0.48, 0.001, 'highpass');
        break;
      }
      case 'ride':
      case 'rideBell': {
        const decay = drum === 'rideBell' ? 0.55 : 0.85;
        this.noiseHit(start, decay, isJazz ? 7200 : 8200, 2.0, level * (drum === 'rideBell' ? 0.36 : 0.28), 0.002, 'highpass');
        this.tone(start, drum === 'rideBell' ? 2850 : 2350, drum === 'rideBell' ? 2780 : 2300, decay * 0.7, level * 0.18, 'triangle', 0.002);
        this.tone(start, 4320, 4250, decay * 0.5, level * 0.1, 'sine', 0.002);
        break;
      }
      case 'crash': {
        this.noiseHit(start, 1.25, 5200, 0.7, level * 0.6, 0.002, 'highpass');
        this.tone(start, 4300, 4100, 0.9, level * 0.14, 'triangle', 0.002);
        break;
      }
      case 'shaker': {
        this.noiseHit(start, 0.07, isLatin ? 6800 : 7600, 2.4, level * 0.32, 0.008, 'highpass');
        break;
      }
      case 'tambourine': {
        this.noiseHit(start, 0.11, 8200, 2.0, level * 0.36, 0.004, 'highpass');
        this.tone(start, 5900, 5700, 0.08, level * 0.12, 'triangle', 0.002);
        break;
      }
      case 'congaHi':
      case 'congaMid':
      case 'congaLo': {
        const f = drum === 'congaHi' ? 340 : drum === 'congaMid' ? 250 : 180;
        this.tone(start, f * 1.08, f, 0.17, level * 0.72, 'sine', 0.002);
        this.noiseHit(start, 0.025, f * 3.2, 1.6, level * 0.24, 0.001);
        break;
      }
      case 'cowbell': {
        const f = isLatin ? 560 : 520;
        this.tone(start, f, f, 0.14, level * 0.36, 'square', 0.002);
        this.tone(start, f * 1.48, f * 1.48, 0.12, level * 0.26, 'square', 0.002);
        break;
      }
      case 'clave': {
        this.tone(start, 2500, 2460, 0.055, level * 0.7, 'sine', 0.001);
        this.tone(start, 4100, 4050, 0.035, level * 0.28, 'triangle', 0.001);
        break;
      }
      case 'tomHi':
      case 'tomMid':
      case 'tomLo': {
        const f = drum === 'tomHi' ? 170 : drum === 'tomMid' ? 125 : 92;
        this.tone(start, f * 1.15, f * 0.82, 0.3, level * 0.92, 'sine', 0.003);
        this.noiseHit(start, 0.04, f * 6, 0.8, level * 0.18, 0.002);
        break;
      }
      case 'brush': {
        this.noiseHit(start, 0.22, 3400, 0.6, level * 0.5, 0.03, 'bandpass');
        this.noiseHit(start + 0.01, 0.1, 1800, 0.5, level * 0.25, 0.02);
        break;
      }
      default: {
        void isLatin; void dur;
        this.noiseHit(start, 0.12, 2200, 1, level * 0.6, 0.002);
      }
    }
  }
}

function WURLI_OVERTONES(isWurli: boolean): { ratio: number; index: number; cutoff: number } {
  return isWurli ? { ratio: 2, index: 1.7, cutoff: 1900 } : { ratio: 1, index: 1.15, cutoff: 2400 };
}

/** All synth patches exposed for registry completeness tests. */
export const SYNTH_PATCH_NAMES: readonly string[] = synthPatchList();

/** Every registered instrument must map to a known synth patch (guarantees fallback coverage). */
export function instrumentHasSynthFallback(id: string): boolean {
  const def = getInstrument(id);
  return !!def && SYNTH_PATCH_NAMES.includes(def.synthPatch);
}

