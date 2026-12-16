/**
 * Web Audio graph + zero-drift Lookahead Scheduler.
 *
 * Design:
 *  - 25 ms polling, ~180 ms lookahead; AudioNodes are created only shortly
 *    before they sound (a 250-bar score never materialises tens of thousands
 *    of nodes at once - memory stays flat).
 *  - Tempo, key offset, mixer, mute/solo, loop count and transposition are
 *    read live every tick, so changes take effect without restarting.
 *  - Score / style / swing / push changes re-launch from the current bar while
 *    keeping the playhead running (never a hard stop).
 */
import { getInstrument, resolveInstrument, type InstrumentDef } from './instruments';
import { SynthEngine } from './synth';
import { SampleBank, isSampleCapable } from './sampler';
import {
  compileBand, type BandCompilation, type BandEvent,
} from '../styles/engine';
import {
  type MixerState, type PracticeSettings, type AppState,
} from '../store/useAppStore';
import { useAppStore } from '../store/useAppStore';
import { usePlayheadStore } from '../store/usePlayheadStore';
import { PPQ, TRACK_IDS, clampBpm, type TrackId } from '../core/types';
import { findPlaybackBarAtTick } from '../core/timelineCompiler';
import { clamp } from '../core/pitch';

export const LOOKAHEAD_MS = 25;
export const SCHEDULE_AHEAD_SEC = 0.18;
const START_DELAY_SEC = 0.08;
const FALLBACK_MELODIC = 'acoustic-grand-piano';

function makeGain(ctx: BaseAudioContext, value = 0): GainNode {
  const g = ctx.createGain();
  g.gain.value = value;
  return g;
}

function makeReverbImpulse(ctx: BaseAudioContext, seconds = 1.7, decay = 2.6): AudioBuffer {
  const sr = ctx.sampleRate || 44100;
  const len = Math.max(1, Math.floor(sr * seconds));
  const buf = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch += 1) {
    const data = buf.getChannelData(ch);
    let seed = ch === 0 ? 0x1234567 : 0x7654321;
    for (let i = 0; i < len; i += 1) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const rnd = seed / 2147483648 - 1;
      const t = i / len;
      data[i] = rnd * Math.pow(1 - t, decay) * (i < 200 ? i / 200 : 1);
    }
  }
  return buf;
}

export interface AudioGraphOptions {
  /** Offline rendering: a lightweight comb/delay reverb is dramatically faster than a long convolution. */
  simpleReverb?: boolean;
}

/** Shared mixer graph used for realtime playback and offline rendering. */
export class AudioGraph {
  readonly ctx: BaseAudioContext;
  readonly master: GainNode;
  readonly compressor: DynamicsCompressorNode;
  readonly convolver: AudioNode;
  private readonly inputs = new Map<TrackId, GainNode>();
  private readonly trackGains = new Map<TrackId, GainNode>();
  private readonly panners = new Map<TrackId, StereoPannerNode>();
  private readonly sends = new Map<TrackId, GainNode>();

  constructor(ctx: BaseAudioContext, mixer: MixerState, destination?: AudioNode, options: AudioGraphOptions = {}) {
    this.ctx = ctx;
    const master = ctx.createGain();
    master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.knee.value = 14;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.18;
    master.connect(comp);
    comp.connect(destination ?? ctx.destination);
    this.master = master;
    this.compressor = comp;

    const wet = ctx.createGain();
    wet.gain.value = 0.9;
    wet.connect(master);
    let conv: AudioNode;
    if (options.simpleReverb) {
      // Algorithmic room: four parallel damped feedback combs plus an early reflection.
      const bus = makeGain(ctx, 1);
      const sum = makeGain(ctx, 0.3);
      const damp = ctx.createBiquadFilter();
      damp.type = 'lowpass';
      damp.frequency.value = 3200;
      damp.Q.value = 0.5;
      for (const delaySec of [0.0297, 0.0371, 0.0411, 0.0437]) {
        const delay = ctx.createDelay(0.2);
        delay.delayTime.value = delaySec;
        const fb = makeGain(ctx, 0.68);
        bus.connect(delay);
        delay.connect(fb);
        fb.connect(delay);
        delay.connect(sum);
      }
      const early = ctx.createDelay(0.05);
      early.delayTime.value = 0.013;
      const earlyGain = makeGain(ctx, 0.18);
      bus.connect(early);
      early.connect(earlyGain);
      earlyGain.connect(damp);
      sum.connect(damp);
      damp.connect(wet);
      conv = bus;
    } else {
      const c = ctx.createConvolver();
      c.buffer = makeReverbImpulse(ctx);
      c.connect(wet);
      conv = c;
    }
    this.convolver = conv;

    for (const track of TRACK_IDS) {
      const input = ctx.createGain();
      input.gain.value = 1;
      const panner = ctx.createStereoPanner();
      const gain = ctx.createGain();
      const send = ctx.createGain();
      input.connect(panner);
      panner.connect(gain);
      gain.connect(master);
      panner.connect(send);
      send.connect(conv);
      this.inputs.set(track, input);
      this.panners.set(track, panner);
      this.trackGains.set(track, gain);
      this.sends.set(track, send);
    }
    this.applyMixer(mixer, 0);
  }

  input(track: TrackId): GainNode {
    return this.inputs.get(track)!;
  }

  /** Apply volume / pan / reverb / mute / solo. `smoothing` 0 = immediate (offline). */
  applyMixer(mixer: MixerState, smoothing = 0.015): void {
    const now = this.ctx.currentTime;
    const anySolo = TRACK_IDS.some((t) => mixer[t]?.solo);
    for (const track of TRACK_IDS) {
      const m = mixer[track];
      const gain = this.trackGains.get(track)!;
      const pan = this.panners.get(track)!;
      const send = this.sends.get(track)!;
      if (!m) continue;
      const audible = anySolo ? m.solo : !m.mute;
      const targetGain = audible ? clamp(m.volume, 0, 1.5) : 0;
      const targetPan = clamp(m.pan, -1, 1);
      const targetSend = audible ? clamp(m.reverb, 0, 1) * 0.9 : 0;
      if (smoothing <= 0) {
        gain.gain.setValueAtTime(targetGain, now);
        pan.pan.setValueAtTime(targetPan, now);
        send.gain.setValueAtTime(targetSend, now);
      } else {
        gain.gain.setTargetAtTime(targetGain, now, smoothing);
        pan.pan.setTargetAtTime(targetPan, now, smoothing);
        send.gain.setTargetAtTime(targetSend, now, smoothing);
      }
    }
  }

  /** Quick fade-out for stop. */
  silence(): void {
    const now = this.ctx.currentTime;
    try {
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setTargetAtTime(0, now, 0.008);
    } catch {
      // context may already be closed
    }
  }
}

// 鈹€鈹€ Realtime scheduler state 鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€
interface Range {
  start: number;
  end: number;
}

interface EngineRuntime {
  ctx: AudioContext;
  graph: AudioGraph;
  synth: SynthEngine;
  samples: SampleBank;
  comp: BandCompilation;
  range: Range;
  rangeEvents: BandEvent[];
  /** Live tempo anchor: continuous tick `contTick` sounds at `audioTime`. */
  anchorAudioTime: number;
  anchorContTick: number;
  secPerTick: number;
  lastBpm: number;
  lastBarLength: number;
  lastScore: unknown;
  lastStyle: string;
  lastSwing: number;
  lastPushScope: string;
  lastMixer: MixerState | null;
  lastAbKey: string;
  scheduleCycle: number;
  scheduleIdx: number;
  bpmAppliedCycle: number;
  warmed: Set<string>;
}

let runtime: EngineRuntime | null = null;
let timer: number | null = null;
let stopping = false;
let lastPlayheadSyncTick = 0;

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

function secPerTickFor(bpm: number, barLength: number): number {
  const speed = barLength === 0.5 ? 0.5 : barLength === 2 ? 2 : 1;
  return 60 / (clampBpm(bpm) * PPQ * speed);
}

function loopLimit(loopCount: AppState['loopCount']): number {
  return loopCount === 'inf' ? Infinity : loopCount;
}

function computeRange(state: AppState, comp: BandCompilation): Range {
  const total = comp.timeline.totalTicks;
  const full: Range = { start: 0, end: total };
  const p = state.practice;
  if (!p.abEnabled) return full;
  const bars = state.score.bars.length;
  const a = clamp(Math.min(p.aBar, p.bBar) - 1, 0, bars - 1);
  const b = clamp(Math.max(p.aBar, p.bBar) - 1, 0, bars - 1);
  const matched = comp.timeline.playbackBars.filter((pb) => pb.writtenIndex >= a && pb.writtenIndex <= b);
  if (matched.length === 0) return full;
  const start = matched[0].startTick;
  const end = matched[matched.length - 1].endTick;
  return end > start ? { start, end } : full;
}

function abKey(state: AppState): string {
  const p = state.practice;
  return `${p.abEnabled ? 1 : 0}:${p.aBar}:${p.bBar}`;
}

function pickMelodicInstrument(def: InstrumentDef): InstrumentDef {
  return def.kind === 'melodic' ? def : (getInstrument(FALLBACK_MELODIC) ?? def);
}

function pickKit(def: InstrumentDef): string {
  return def.kind === 'drums' ? def.synthPatch : 'kitPopRock';
}

function buildRuntime(ctx: AudioContext): EngineRuntime {
  const state = useAppStore.getState();
  const graph = new AudioGraph(ctx, state.mixer);
  const synth = new SynthEngine(ctx, graph.master);
  const samples = new SampleBank(ctx);
  const comp = compileBand(state.score, { swing: state.swing, defaultPushScope: state.pushScope });
  const range = computeRange(state, comp);
  const rangeEvents = comp.events.filter((e) => e.tick >= range.start && e.tick < range.end);
  return {
    ctx, graph, synth, samples, comp, range, rangeEvents,
    anchorAudioTime: ctx.currentTime + START_DELAY_SEC,
    anchorContTick: 0,
    secPerTick: secPerTickFor(state.score.bpm, state.barLength),
    lastBpm: state.score.bpm,
    lastBarLength: state.barLength,
    lastScore: state.score,
    lastStyle: state.score.styleId,
    lastSwing: state.swing,
    lastPushScope: state.pushScope,
    lastMixer: state.mixer,
    lastAbKey: abKey(state),
    scheduleCycle: 0,
    scheduleIdx: 0,
    bpmAppliedCycle: 0,
    warmed: new Set<string>(),
  };
}

function warmInstruments(rt: EngineRuntime, state: AppState): void {
  for (const track of TRACK_IDS) {
    const id = state.mixer[track]?.instrumentId;
    if (!id || rt.warmed.has(id) || !isSampleCapable(id)) continue;
    rt.warmed.add(id);
    rt.samples.warmupInstrument(id);
  }
}

function currentContTick(rt: EngineRuntime, now: number): number {
  return rt.anchorContTick + (now - rt.anchorAudioTime) / rt.secPerTick;
}

function timeForContTick(rt: EngineRuntime, contTick: number): number {
  return rt.anchorAudioTime + (contTick - rt.anchorContTick) * rt.secPerTick;
}

function scheduleBandEvent(rt: EngineRuntime, ev: BandEvent, time: number, secPerTick: number, rangeEnd: number): void {
  const state = useAppStore.getState();
  const mix = state.mixer[ev.track];
  if (!mix) return;
  const def = resolveInstrument(mix.instrumentId);
  const endTick = Math.min(ev.tick + ev.durationTicks, rangeEnd);
  const durTicks = Math.max(1, endTick - ev.tick);
  const durSec = Math.max(0.035, durTicks * secPerTick);
  const at = Math.max(time, rt.ctx.currentTime + 0.002);

  if (ev.track === 'drums') {
    if (!ev.drum) return;
    rt.synth.playDrumKit(pickKit(def), ev.drum, at, durSec, ev.velocity, def.trim);
    return;
  }
  if (ev.midi === null) return;
  const instrument = pickMelodicInstrument(def);
  const midi = Math.round(clamp(ev.midi + state.keyOffset, 0, 127));
  if (instrument.engine === 'soundfont' && instrument.sfInstrument && !instrument.sampledDrums && isSampleCapable(instrument.id)) {
    // Samples are loudness-normalised (RMS≈0.22, peak ceiling 0.9) in SampleBank;
    // 0.36 keeps their peak/RMS in the same range as the SynthEngine fallback voices.
    const ok = rt.samples.playSample(
      instrument.sfInstrument, midi, at, durSec, ev.velocity,
      rt.graph.input(ev.track), 0.36 * instrument.trim,
    );
    if (ok) return;
  }
  rt.synth.playInstrument(instrument, { midi }, at, durSec, ev.velocity);
}

function relaunchRange(rt: EngineRuntime, state: AppState, atTick?: number): void {
  // Recompile and restart scheduling at the given tick (or range start).
  const comp = compileBand(state.score, { swing: state.swing, defaultPushScope: state.pushScope });
  const newRange = computeRange(state, comp);
  let range: Range;
  if (atTick !== undefined) {
    const pb = findPlaybackBarAtTick(comp.timeline, clamp(atTick, 0, Math.max(0, comp.timeline.totalTicks - 1)));
    let start = pb ? pb.startTick : newRange.start;
    if (start < newRange.start || start >= newRange.end) start = newRange.start;
    range = { start, end: newRange.end };
  } else {
    range = newRange;
  }
  const now = rt.ctx.currentTime;
  rt.comp = comp;
  rt.range = range;
  rt.rangeEvents = comp.events.filter((e) => e.tick >= range.start && e.tick < range.end);
  rt.anchorAudioTime = now + START_DELAY_SEC;
  rt.anchorContTick = 0;
  rt.secPerTick = secPerTickFor(state.score.bpm, state.barLength);
  rt.lastBpm = state.score.bpm;
  rt.lastBarLength = state.barLength;
  rt.lastScore = state.score;
  rt.lastStyle = state.score.styleId;
  rt.lastSwing = state.swing;
  rt.lastPushScope = state.pushScope;
  rt.lastAbKey = abKey(state);
  rt.scheduleCycle = 0;
  rt.scheduleIdx = 0;
  rt.bpmAppliedCycle = 0;
}

function schedulerTick(): void {
  const rt = runtime;
  if (!rt) return;
  try {
    const ctx = rt.ctx;
    const now = ctx.currentTime;
    const state = useAppStore.getState();

    // Live mixer (volume/pan/reverb/mute/solo) - no restart required.
    if (rt.lastMixer !== state.mixer) {
      rt.graph.applyMixer(state.mixer);
      rt.lastMixer = state.mixer;
      warmInstruments(rt, state);
    }

    // A-B range changes relaunch the loop range without stopping playback.
    const ab = abKey(state);
    if (ab !== rt.lastAbKey) {
      relaunchRange(rt, state);
    }

    // Score / style / swing / push changes re-launch cleanly from the current bar.
    if (rt.lastScore !== state.score || rt.lastStyle !== state.score.styleId || rt.lastSwing !== state.swing || rt.lastPushScope !== state.pushScope) {
      const cur = currentContTick(rt, now);
      const rangeLen = Math.max(1, rt.range.end - rt.range.start);
      const within = cur - Math.floor(Math.max(0, cur) / rangeLen) * rangeLen;
      relaunchRange(rt, state, rt.range.start + clamp(within, 0, rangeLen - 1));
    }

    // Live tempo / bar-length change: re-anchor at the current continuous tick.
    if (state.score.bpm !== rt.lastBpm || state.barLength !== rt.lastBarLength) {
      const cur = currentContTick(rt, now);
      rt.anchorContTick = cur;
      rt.anchorAudioTime = now;
      rt.secPerTick = secPerTickFor(state.score.bpm, state.barLength);
      rt.lastBpm = state.score.bpm;
      rt.lastBarLength = state.barLength;
    }

    const rangeLen = Math.max(1, rt.range.end - rt.range.start);
    const limit = loopLimit(state.loopCount);
    const horizonCont = rt.anchorContTick + (now + SCHEDULE_AHEAD_SEC - rt.anchorAudioTime) / rt.secPerTick;

    // Trim scheduleCycle if loop limit was reduced live.
    if (Number.isFinite(limit) && rt.scheduleCycle >= limit) {
      // nothing more to schedule
    } else {
      let guard = 0;
      while (guard < 400) {
        guard += 1;
        if (Number.isFinite(limit) && rt.scheduleCycle >= limit) break;
        const cycleBase = rt.scheduleCycle * rangeLen;
        if (rt.scheduleIdx >= rt.rangeEvents.length) {
          // Finished scheduling this cycle's events. Start the next cycle only
          // when the horizon reaches its first tick.
          const nextBase = (rt.scheduleCycle + 1) * rangeLen;
          if (nextBase > horizonCont + 1e-6) break;
          if (Number.isFinite(limit) && rt.scheduleCycle + 1 >= limit) break;
          rt.scheduleCycle += 1;
          rt.scheduleIdx = 0;
          continue;
        }
        const ev = rt.rangeEvents[rt.scheduleIdx];
        const evCont = cycleBase + (ev.tick - rt.range.start);
        if (evCont > horizonCont + 1e-6) break;
        const time = timeForContTick(rt, evCont);
        scheduleBandEvent(rt, ev, time, rt.secPerTick, rt.range.end);
        rt.scheduleIdx += 1;
      }
    }

    // Playhead + loop boundary handling.
    const cur = currentContTick(rt, now);
    const totalCont = Number.isFinite(limit) ? limit * rangeLen : Infinity;
    if (cur >= totalCont - 0.5 && Number.isFinite(limit)) {
      stopPlayback();
      return;
    }
    const cycleRaw = Math.floor(Math.max(0, cur) / rangeLen);
    const cycle = Math.max(0, cycleRaw);
    if (cycle > rt.bpmAppliedCycle) {
      rt.bpmAppliedCycle = cycle;
      const practice = state.practice;
      if (practice.speedUpEnabled && cycle > 0 && cycle < (Number.isFinite(limit) ? limit : Infinity)) {
        useAppStore.getState().setBpm(clampBpm(state.score.bpm + practice.speedUpStep));
      }
    }
    const relative = clamp(cur - cycle * rangeLen, 0, rangeLen - 0.001);
    const tick = rt.range.start + relative;
    const pb = findPlaybackBarAtTick(rt.comp.timeline, tick);
    const writtenBarIndex = pb ? pb.writtenIndex : 0;
    const playbackBarIndex = pb ? pb.playbackIndex : 0;
    const slotIndex = pb ? clamp(Math.floor((tick - pb.startTick) / pb.slotTicks), 0, pb.slots - 1) : 0;

    // Update the lightweight playhead store (throttled to ~30 Hz).
    if (now - lastPlayheadSyncTick >= 0.03) {
      lastPlayheadSyncTick = now;
      usePlayheadStore.getState().setPlayhead({ tick, writtenBarIndex, slotIndex, playbackBarIndex, cycle });
    }
  } catch (err) {
    // Never let a transient audio error crash the UI loop.
    console.error('[ChordBand] scheduler error', err);
  }
}

export function startPlayback(): void {
  if (usePlayheadStore.getState().status === 'playing') return;
  const Ctor = getAudioContextCtor();
  if (!Ctor) {
    useAppStore.getState().notify('当前环境不支持 Web Audio，无法播放', 'error');
    return;
  }
  stopping = false;
  try {
    const ctx = new Ctor({ latencyHint: 'interactive' });
    if (ctx.state === 'suspended') void ctx.resume();
    runtime = buildRuntime(ctx);
    warmInstruments(runtime, useAppStore.getState());
    usePlayheadStore.getState().setStatus('playing');
    const state = useAppStore.getState();
    const comp = runtime.comp;
    const range = runtime.range;
    const firstEv = runtime.rangeEvents[0];
    const startTick = firstEv ? firstEv.tick : range.start;
    const pb = findPlaybackBarAtTick(comp.timeline, clamp(startTick, 0, Math.max(0, comp.timeline.totalTicks - 1)));
    usePlayheadStore.getState().setPlayhead({
      tick: startTick,
      writtenBarIndex: pb?.writtenIndex ?? 0,
      slotIndex: 0,
      playbackBarIndex: pb?.playbackIndex ?? 0,
      cycle: 0,
    });
    void state;
    lastPlayheadSyncTick = 0;
    schedulerTick();
    if (timer !== null) window.clearInterval(timer);
    timer = window.setInterval(schedulerTick, LOOKAHEAD_MS);
  } catch (err) {
    console.error('[ChordBand] failed to start audio', err);
    useAppStore.getState().notify('闊抽鍚姩澶辫触锛岃妫€鏌ユ祻瑙堝櫒闊抽鏉冮檺', 'error');
    runtime = null;
    usePlayheadStore.getState().reset();
  }
}

export function stopPlayback(): void {
  if (stopping) return;
  stopping = true;
  if (timer !== null) {
    window.clearInterval(timer);
    timer = null;
  }
  const rt = runtime;
  runtime = null;
  if (rt) {
    try { rt.graph.silence(); } catch { /* noop */ }
    try { void rt.ctx.close(); } catch { /* noop */ }
  }
  usePlayheadStore.getState().reset();
  stopping = false;
}

export function togglePlayback(): void {
  if (usePlayheadStore.getState().status === 'playing') stopPlayback();
  else startPlayback();
}

/** Kept for UI compatibility: mixer/settings are read live, but we also nudge the graph. */
export function syncAudioSettings(): void {
  const rt = runtime;
  if (!rt) return;
  const state = useAppStore.getState();
  rt.graph.applyMixer(state.mixer);
  warmInstruments(rt, state);
}

/** Warm sample caches for the current mixer (called shortly after startup). */
export function preloadCurrentMixer(): void {
  const state = useAppStore.getState();
  const Ctor = getAudioContextCtor();
  if (!Ctor || runtime) return;
  // Do not create an AudioContext outside a user gesture; warmup happens on play.
  void state;
}

/** Estimated current continuous tick for UI diagnostics/tests. */
export function getSchedulerDebug(): { playing: boolean; scheduledCycle: number; scheduledIdx: number; rangeStart: number; rangeEnd: number; secPerTick: number } | null {
  const rt = runtime;
  if (!rt) return null;
  return {
    playing: usePlayheadStore.getState().status === 'playing',
    scheduledCycle: rt.scheduleCycle,
    scheduledIdx: rt.scheduleIdx,
    rangeStart: rt.range.start,
    rangeEnd: rt.range.end,
    secPerTick: rt.secPerTick,
  };
}

/** Used by the offline renderer in Phase 3. */
export function computeOfflineRange(state: AppState): Range {
  const comp = compileBand(state.score, { swing: state.swing, defaultPushScope: state.pushScope });
  return computeRange(state, comp);
}

export type { PracticeSettings };

