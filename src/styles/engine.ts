/**
 * Style Engine — turns a compiled chord timeline into a full band performance.
 *
 * Consumes the exact same `Timeline` as the MIDI exporter and offline renderer,
 * so anticipation, rests, shots, holds and repeats are always identical across
 * realtime playback, MIDI export and WAV rendering.
 */
import type { ParsedChord } from '../core/chordParser';
import { getChordIntervals } from '../core/chordParser';
import { clamp, mod } from '../core/pitch';
import {
  type Score,
  type PushScope,
  type TrackId,
  type TimeSignature,
  TIME_SIG_INFO,
  TRACK_IDS,
  timeSigInfo,
} from '../core/types';
import {
  type Timeline,
  type TimelineEvent,
  compileTimeline,
  eighthSwingRatio,
} from '../core/timelineCompiler';
import type { DrumVoice } from '../audio/drums';
import type { BarLength } from '../store/useAppStore';
import { getStyleMeta, isStyleId, type StyleId } from './catalog';
import { nextVoicing, voicingForSpecial } from './voicings';
import {
  STYLE_BLUEPRINTS,
  type BarPatterns,
  type BassHit,
  type BassNote,
  type CompHit,
  type CompMode,
  type DrumHit,
  type PadHit,
  type StyleBlueprint,
} from './patterns';

export interface BandEvent {
  id: string;
  track: TrackId;
  tick: number;
  durationTicks: number;
  /** MIDI note number for melodic tracks; null for drums. */
  midi: number | null;
  /** Drum voice for the drums track; null for melodic tracks. */
  drum: DrumVoice | null;
  velocity: number;
  writtenBarIndex: number;
  playbackBarIndex: number;
  slotIndex: number;
}

export interface CompileBandOptions {
  swing?: number;
  defaultPushScope?: PushScope;
  /** Accepted for API symmetry; bar length scales time at playback, not tick layout. */
  barLength?: BarLength;
  styleId?: StyleId;
}

export interface BandCompilation {
  events: BandEvent[];
  timeline: Timeline;
  styleId: StyleId;
  warnings: string[];
  /** @internal diagnostics useful for tests and debugging. */
  stats: {
    bars: number;
    events: number;
    perTrack: Record<TrackId, number>;
  };
}

interface AdaptedPatterns {
  comp: CompHit[];
  bass: BassHit[];
  drums: DrumHit[];
  pad: PadHit[];
  slots: number;
  compound: boolean;
  maxSteps: number;
}

const TRACK_ORDER: Record<TrackId, number> = { comping: 0, pad: 1, bass: 2, drums: 3 };

const FALLBACK: StyleBlueprint = STYLE_BLUEPRINTS['medium-swing'];

function trackInPush(track: TrackId, scope: PushScope): boolean {
  if (scope === 'all') return true;
  if (scope === 'rhythm') return track !== 'drums';
  return track === 'comping' || track === 'pad';
}

function compact<T extends { step: number }>(list: T[]): T[] {
  const byStep = new Map<number, T>();
  for (const h of list) {
    const prev = byStep.get(h.step);
    if (!prev || (h as { vel?: number }).vel !== undefined && ((prev as { vel?: number }).vel ?? 0) < ((h as { vel?: number }).vel ?? 0)) {
      byStep.set(h.step, h);
    }
  }
  return [...byStep.values()].sort((a, b) => a.step - b.step);
}

function compactDrums(list: DrumHit[]): DrumHit[] {
  const seen = new Map<string, DrumHit>();
  for (const h of list) {
    const key = `${h.step}:${h.drum}`;
    const prev = seen.get(key);
    if (!prev || (h.vel ?? 0) > (prev.vel ?? 0)) seen.set(key, h);
  }
  return [...seen.values()].sort((a, b) => a.step - b.step || a.drum.localeCompare(b.drum));
}

/** Map a 16-step simple grid onto the 12-step compound grid. */
function mapSimpleToCompound(src: BarPatterns): BarPatterns {
  const comp = compact(src.comp.map((h) => ({
    ...h,
    step: Math.round(h.step * 0.75),
    len: Math.max(0.5, (h.len ?? 1) * 0.75),
  })));
  const pad = compact((src.pad ?? []).map((h) => ({
    ...h,
    step: Math.round(h.step * 0.75),
    len: Math.max(0.5, (h.len ?? 1) * 0.75),
  })));
  const bass = compact(src.bass.map((h) => ({
    ...h,
    step: Math.round(h.step * 0.75),
    len: Math.max(0.5, (h.len ?? 1) * 0.75),
  })));
  const drums = compactDrums(src.drums.map((h) => ({
    ...h,
    step: Math.round(h.step * 0.75),
    len: Math.max(0.4, (h.len ?? 0.6) * 0.75),
  })));
  return { comp, bass, drums, pad };
}

function adaptPatterns(bp: StyleBlueprint, timeSig: TimeSignature): AdaptedPatterns {
  const info = timeSigInfo(timeSig);
  const { slots, compound } = info;
  const useExplicitCompound = compound && bp.compound;
  const src = compound ? (bp.compound ?? mapSimpleToCompound(bp.simple)) : bp.simple;
  const stepUnit = compound ? 3 : 4; // grid steps per slot
  const maxSteps = slots * stepUnit;

  let comp = src.comp.map((h) => ({ ...h }));
  let bass = src.bass.map((h) => ({ ...h }));
  let drums = src.drums.map((h) => ({ ...h }));
  let pad = (src.pad ?? []).map((h) => ({ ...h }));

  // 5/4: extend the opening beat pattern onto the fifth beat.
  if (!compound && slots === 5) {
    const ext = <T extends { step: number; vel?: number; len?: number }>(list: T[]): T[] => [
      ...list,
      ...list.filter((h) => h.step < 4).map((h) => ({
        ...h,
        step: h.step + 16,
        vel: (h.vel ?? 0.75) * 0.86,
        len: Math.max(0.6, (h.len ?? 1) * 0.9),
      })),
    ];
    comp = ext(comp);
    bass = ext(bass);
    pad = ext(pad);
  }

  comp = compact(comp.filter((h) => h.step >= 0 && h.step < maxSteps));
  bass = compact(bass.filter((h) => h.step >= 0 && h.step < maxSteps));
  pad = compact(pad.filter((h) => h.step >= 0 && h.step < maxSteps));
  drums = compactDrums(drums.filter((h) => h.step >= 0 && h.step < maxSteps));

  // Every style must keep all four tracks alive in every supported meter.
  if (comp.length === 0) comp = [{ step: 0, len: 2, vel: 0.72, mode: 'all' }];
  if (bass.length === 0) bass = [{ step: 0, len: 2, vel: 0.8, note: 'root' }];
  if (drums.length === 0) drums = [{ step: 0, drum: 'kick', vel: 0.8, len: 0.8 }];
  if (pad.length === 0) pad = [{ step: 0, len: 2, vel: 0.46, mode: 'all' }];

  void useExplicitCompound;
  return { comp, bass, drums, pad, slots, compound, maxSteps };
}

/** Grid-step offset (in ticks) within a bar, including swing for simple meters. */
function stepOffsetTicks(step: number, slotTicks: number, compound: boolean, swing: number): number {
  if (compound) return Math.round(step * (slotTicks / 3));
  const beat = Math.floor(step / 4);
  const within = ((step % 4) + 4) % 4;
  const r = eighthSwingRatio(swing);
  let frac = 0;
  if (within === 1) frac = r * 0.5;
  else if (within === 2) frac = r;
  else if (within === 3) frac = r + (1 - r) * 0.5;
  return Math.round(beat * slotTicks + frac * slotTicks);
}

function stepDurationTicks(slotTicks: number, compound: boolean): number {
  return compound ? slotTicks / 3 : slotTicks / 4;
}

function jitterVelocity(base: number, seed: number): number {
  let x = (Math.imul(seed | 0, 2654435761) >>> 0) ^ 0x9e3779b9;
  x ^= x >>> 15;
  x = Math.imul(x, 2246822519) >>> 0;
  x ^= x >>> 13;
  const f = (x >>> 0) / 4294967295;
  return Math.round(clamp(base * (0.97 + 0.06 * f), 0.05, 1) * 1000) / 1000;
}

function nearestMidiInRange(pc: number, center: number, low: number, high: number): number {
  const first = low + mod(pc - low, 12);
  let best = first;
  let bestDist = Math.abs(first - center);
  for (let m = first + 12; m <= high; m += 12) {
    const d = Math.abs(m - center);
    if (d < bestDist) {
      best = m;
      bestDist = d;
    }
  }
  return best;
}

function bassMidiForNote(chord: ParsedChord, note: BassNote, bassOctave: number): number {
  // The slash bass is the tonal anchor of the bass part: root/fifth/octave
  // patterns are built from it, never from the chord root above the slash.
  const basePc = chord.bass ?? chord.root ?? 0;
  const root = bassOctave + mod(basePc - bassOctave, 12);
  switch (note) {
    case 'fifth':
      return clamp(root + 7, 24, 64);
    case 'octave':
    case 'octaveUp':
      return clamp(root + 12, 24, 66);
    case 'third': {
      const iv = chord.quality === 'min' || chord.quality === 'dim' || chord.quality === 'halfdim'
        ? 3
        : chord.quality === 'sus4'
          ? 5
          : chord.quality === 'sus2'
            ? 2
            : chord.quality === 'power'
              ? 7
              : 4;
      return clamp(root + iv, 24, 64);
    }
    case 'seventh': {
      const iv = getChordIntervals(chord).find((x) => x === 10 || x === 11) ?? 10;
      return clamp(root + iv, 24, 66);
    }
    default:
      return root;
  }
}

function bassRootMidi(chord: ParsedChord, bassOctave: number): number {
  return bassMidiForNote(chord, 'root', bassOctave);
}

interface PendingEvent extends Omit<BandEvent, 'id'> {
  seed: number;
}

/**
 * Compile a full multi-track band arrangement for the given score and style.
 * Pure, deterministic and safe to call on every change of style / swing / meter.
 */
export function compileBand(score: Score, options: CompileBandOptions = {}): BandCompilation {
  const styleId: StyleId = options.styleId && isStyleId(options.styleId) ? options.styleId : (isStyleId(score.styleId) ? score.styleId : 'medium-swing');
  const bp = STYLE_BLUEPRINTS[styleId] ?? FALLBACK;
  const meta = getStyleMeta(styleId);
  const defaultScope: PushScope = options.defaultPushScope ?? 'all';
  const timeline = compileTimeline(score, {
    swing: options.swing ?? meta.swing,
    defaultPushScope: defaultScope,
  });
  const totalTicks = timeline.totalTicks;
  const swing = Math.max(0, Math.min(75, options.swing ?? meta.swing));

  const byNominal = [...timeline.events].sort(
    (a, b) => a.nominalTick - b.nominalTick || a.startTick - b.startTick || a.playbackBarIndex - b.playbackBarIndex || a.slotIndex - b.slotIndex,
  );
  const nextEvent = new Map<string, TimelineEvent | null>();
  byNominal.forEach((ev, i) => nextEvent.set(ev.id, byNominal[i + 1] ?? null));

  const activeAt = (tick: number): TimelineEvent | null => {
    let lo = 0;
    let hi = byNominal.length - 1;
    let ans: TimelineEvent | null = null;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (byNominal[mid].nominalTick <= tick) {
        ans = byNominal[mid];
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return ans;
  };

  /** End limit for a track's regular pattern/bass hits belonging to `ev`. */
  const effectiveEndFor = (ev: TimelineEvent, track: TrackId): number => {
    const next = nextEvent.get(ev.id) ?? null;
    if (!next) return totalTicks;
    if (next.pushTicks > 0) {
      const cutEarly = next.kind !== 'chord' || trackInPush(track, next.pushScope);
      return Math.min(totalTicks, cutEarly ? next.startTick : next.nominalTick);
    }
    return Math.min(totalTicks, next.nominalTick);
  };

  // Lead-ins created by pushed events are cleared for the tracks that shift.
  interface CutInterval {
    start: number;
    end: number;
    all: boolean;
    scope?: PushScope;
  }
  const cuts: CutInterval[] = [];
  for (const ev of byNominal) {
    if (ev.pushTicks > 0 && ev.startTick < ev.nominalTick) {
      if (ev.kind === 'rest' || ev.kind === 'shot' || ev.kind === 'hold') {
        cuts.push({ start: ev.startTick, end: ev.nominalTick, all: true });
      } else {
        cuts.push({ start: ev.startTick, end: ev.nominalTick, all: false, scope: ev.pushScope });
      }
    }
  }
  cuts.sort((a, b) => a.start - b.start);
  const isCut = (rawTick: number, track: TrackId): boolean => {
    for (const c of cuts) {
      if (rawTick < c.start) continue;
      if (rawTick >= c.end) continue;
      if (c.all || trackInPush(track, c.scope ?? 'all')) return true;
    }
    return false;
  };

  const pending: PendingEvent[] = [];
  let seedCounter = 1;
  const add = (ev: {
    track: TrackId; tick: number; durationTicks: number; midi: number | null; drum: DrumVoice | null;
    velocity: number; writtenBarIndex: number; playbackBarIndex: number; slotIndex: number;
  }): void => {
    if (!Number.isFinite(ev.tick) || !Number.isFinite(ev.durationTicks)) return;
    const tick = Math.max(0, Math.round(ev.tick));
    let durationTicks = Math.max(1, Math.round(ev.durationTicks));
    if (tick >= totalTicks) return;
    durationTicks = Math.max(1, Math.min(durationTicks, totalTicks - tick));
    let midi: number | null = null;
    if (ev.track !== 'drums') {
      if (ev.midi === null || !Number.isFinite(ev.midi)) return;
      midi = Math.round(clamp(ev.midi, 0, 127));
    }
    pending.push({
      track: ev.track,
      tick,
      durationTicks,
      midi,
      drum: ev.track === 'drums' ? ev.drum : null,
      velocity: Math.round(clamp(ev.velocity, 0.05, 1) * 1000) / 1000,
      writtenBarIndex: ev.writtenBarIndex,
      playbackBarIndex: ev.playbackBarIndex,
      slotIndex: ev.slotIndex,
      seed: seedCounter++,
    });
  };

  // Voice-leading state is kept separately for comping and pad.
  const compState: Record<string, number[]> = {};
  const padState: Record<string, number[]> = {};
  const compSpecialState: Record<string, number[]> = {};
  const padSpecialState: Record<string, number[]> = {};
  const compCache = new Map<string, number[]>();
  const padCache = new Map<string, number[]>();

  const getCompVoicing = (ev: TimelineEvent): number[] => {
    const cached = compCache.get(ev.id);
    if (cached) return cached;
    const chord = ev.chord;
    if (!chord || chord.root === null || chord.special !== 'none') {
      compCache.set(ev.id, []);
      return [];
    }
    const v = ev.kind === 'chord'
      ? nextVoicing(compState, 'comping', chord, bp.compVoicing)
      : voicingForSpecial(chord, bp.compVoicing, compSpecialState, 'comping');
    compCache.set(ev.id, v);
    return v;
  };
  const getPadVoicing = (ev: TimelineEvent): number[] => {
    const cached = padCache.get(ev.id);
    if (cached) return cached;
    const chord = ev.chord;
    if (!chord || chord.root === null || chord.special !== 'none') {
      padCache.set(ev.id, []);
      return [];
    }
    const v = ev.kind === 'chord'
      ? nextVoicing(padState, 'pad', chord, bp.padVoicing)
      : voicingForSpecial(chord, bp.padVoicing, padSpecialState, 'pad');
    padCache.set(ev.id, v);
    return v;
  };

  const arpCounters = new Map<string, number>();
  const pickNotes = (ev: TimelineEvent, track: 'comping' | 'pad', mode: CompMode, voicing: number[]): number[] => {
    if (voicing.length === 0) return [];
    if (mode === 'all') return voicing;
    const key = `${ev.id}:${track}`;
    const n = arpCounters.get(key) ?? 0;
    arpCounters.set(key, n + 1);
    // Ascending arpeggio over the voicing so every chord tone is heard.
    return [voicing[n % voicing.length]];
  };

  const patternsBySig = new Map<TimeSignature, AdaptedPatterns>();
  const getPatterns = (sig: TimeSignature): AdaptedPatterns => {
    let p = patternsBySig.get(sig);
    if (!p) {
      p = adaptPatterns(bp, sig);
      patternsBySig.set(sig, p);
    }
    return p;
  };

  // ── Regular pattern hits (comping / pad / bass / drums) ──────────────────
  for (const pb of timeline.playbackBars) {
    const pat = getPatterns(pb.timeSig);
    const { compound, slots } = pat;
    const { slotTicks } = pb;
    const durStep = stepDurationTicks(slotTicks, compound);

    const offsetFor = (step: number): number => {
      // Guard against stray steps (filtered out in adaptPatterns).
      if (step < 0 || step >= pat.maxSteps) return -1;
      return stepOffsetTicks(step, slotTicks, compound, swing);
    };

    // Comping
    for (const hit of pat.comp) {
      const off = offsetFor(hit.step);
      if (off < 0) continue;
      const rawTick = pb.startTick + off;
      const ev = activeAt(rawTick);
      if (!ev || ev.kind !== 'chord' || !ev.chord || ev.chord.root === null) continue;
      if (isCut(rawTick, 'comping')) continue;
      const shift = ev.pushTicks > 0 && trackInPush('comping', ev.pushScope) ? ev.pushTicks : 0;
      const tick = rawTick - shift;
      const endLimit = effectiveEndFor(ev, 'comping');
      if (tick < 0 || tick >= endLimit) continue;
      const voicing = getCompVoicing(ev);
      const notes = pickNotes(ev, 'comping', hit.mode ?? 'all', voicing);
      const rawDur = (hit.len ?? 1) * durStep * 0.94;
      const velBase = hit.vel ?? 0.7;
      for (const midi of notes) {
        add({
          track: 'comping', tick, durationTicks: Math.min(Math.max(1, Math.round(rawDur)), endLimit - tick),
          midi, drum: null,
          velocity: jitterVelocity(velBase, pb.playbackIndex * 100003 + rawTick * 3 + midi),
          writtenBarIndex: pb.writtenIndex, playbackBarIndex: pb.playbackIndex, slotIndex: Math.floor(hit.step / (compound ? 3 : 4)),
        });
      }
    }

    // Pad pattern hits (brass stabs, organ bubbles, string pulses…)
    if (bp.padMode === 'pattern') {
      for (const hit of pat.pad) {
        const off = offsetFor(hit.step);
        if (off < 0) continue;
        const rawTick = pb.startTick + off;
        const ev = activeAt(rawTick);
        if (!ev || ev.kind !== 'chord' || !ev.chord || ev.chord.root === null) continue;
        if (isCut(rawTick, 'pad')) continue;
        const shift = ev.pushTicks > 0 ? ev.pushTicks : 0; // harmony always follows pushes
        const tick = rawTick - shift;
        const endLimit = effectiveEndFor(ev, 'pad');
        if (tick < 0 || tick >= endLimit) continue;
        const voicing = getPadVoicing(ev);
        const notes = pickNotes(ev, 'pad', hit.mode ?? 'all', voicing);
        const rawDur = (hit.len ?? 1) * durStep * 0.98;
        const velBase = hit.vel ?? 0.5;
        for (const midi of notes) {
          add({
            track: 'pad', tick, durationTicks: Math.min(Math.max(1, Math.round(rawDur)), endLimit - tick),
            midi, drum: null,
            velocity: jitterVelocity(velBase, pb.playbackIndex * 100019 + rawTick * 5 + midi + 7),
            writtenBarIndex: pb.writtenIndex, playbackBarIndex: pb.playbackIndex, slotIndex: Math.floor(hit.step / (compound ? 3 : 4)),
          });
        }
      }
    }

    // Bass (pattern styles only; walking styles are generated below)
    if (bp.bassMode === 'pattern') {
      for (const hit of pat.bass) {
        const off = offsetFor(hit.step);
        if (off < 0) continue;
        const rawTick = pb.startTick + off;
        const ev = activeAt(rawTick);
        if (!ev || ev.kind !== 'chord' || !ev.chord || ev.chord.root === null) continue;
        if (isCut(rawTick, 'bass')) continue;
        const shift = ev.pushTicks > 0 && trackInPush('bass', ev.pushScope) ? ev.pushTicks : 0;
        const tick = rawTick - shift;
        const endLimit = effectiveEndFor(ev, 'bass');
        if (tick < 0 || tick >= endLimit) continue;
        const midi = bassMidiForNote(ev.chord, hit.note ?? 'root', bp.bassOctave);
        const rawDur = (hit.len ?? 1) * durStep * 0.92;
        add({
          track: 'bass', tick, durationTicks: Math.min(Math.max(1, Math.round(rawDur)), endLimit - tick),
          midi, drum: null,
          velocity: jitterVelocity(hit.vel ?? 0.82, pb.playbackIndex * 100043 + rawTick * 7 + 3),
          writtenBarIndex: pb.writtenIndex, playbackBarIndex: pb.playbackIndex, slotIndex: Math.floor(hit.step / (compound ? 3 : 4)),
        });
      }
    }

    // Drums / percussion
    for (const hit of pat.drums) {
      const off = offsetFor(hit.step);
      if (off < 0) continue;
      const rawTick = pb.startTick + off;
      const ev = activeAt(rawTick);
      if (!ev || ev.kind !== 'chord' || !ev.chord || ev.chord.root === null) continue;
      if (isCut(rawTick, 'drums')) continue;
      // Crash cymbals are reserved for the top of each 8-bar phrase.
      if (hit.drum === 'crash' && pb.playbackIndex % 8 !== 0) continue;
      const shift = ev.pushTicks > 0 && trackInPush('drums', ev.pushScope) ? ev.pushTicks : 0;
      const tick = rawTick - shift;
      const endLimit = effectiveEndFor(ev, 'drums');
      if (tick < 0 || tick >= endLimit) continue;
      const rawDur = (hit.len ?? 0.6) * durStep;
      add({
        track: 'drums', tick, durationTicks: Math.min(Math.max(1, Math.round(rawDur)), endLimit - tick),
        midi: null, drum: hit.drum,
        velocity: jitterVelocity(hit.vel ?? 0.78, pb.playbackIndex * 100049 + rawTick * 11 + 13),
        writtenBarIndex: pb.writtenIndex, playbackBarIndex: pb.playbackIndex, slotIndex: Math.floor(hit.step / (compound ? 3 : 4)),
      });
    }
    void slots;
  }

  // ── Walking bass (jazz, blues, gypsy, waltz) ─────────────────────────────
  if (bp.bassMode === 'walking') {
    let prevMidi = bp.bassOctave + 7;
    const nextAfter = (ev: TimelineEvent): TimelineEvent | null => nextEvent.get(ev.id) ?? null;

    for (const pb of timeline.playbackBars) {
      const slots = pb.slots;
      const slotTicks = pb.slotTicks;
      const legato = Math.max(12, Math.round(slotTicks * 0.06));

      for (let s = 0; s < slots; s += 1) {
        const rawTick = pb.startTick + s * slotTicks;
        const ev = activeAt(rawTick);
        if (!ev || ev.kind !== 'chord' || !ev.chord || ev.chord.root === null) continue;
        if (isCut(rawTick, 'bass')) continue;
        const chord = ev.chord;
        const rootPc = chord.root as number;
        const basePc = chord.bass ?? rootPc;
        const chordStartsHere = s === 0 || ev.slotIndex === s || ev.nominalTick === rawTick;
        let midi: number;
        let approachSeed = 0;

        if (chordStartsHere && (s === 0 || chord.bass !== null)) {
          // Bar downbeat and every slash-bass chord arrival are anchored.
          midi = bassRootMidi(chord, bp.bassOctave);
        } else if (s === slots - 1) {
          // Last beat: chromatic approach to the next chord's bass root.
          const next = nextAfter(ev);
          let targetPc = basePc;
          if (next && next.kind === 'chord' && next.chord && next.chord.root !== null) {
            const nextAnchor = next.chord.bass ?? next.chord.root;
            if (typeof nextAnchor === 'number') targetPc = nextAnchor;
          }
          const targetMidi = nearestMidiInRange(targetPc, prevMidi, 36, 55);
          const down = targetMidi - 1 >= 33 ? targetMidi - 1 : targetMidi + 1;
          const up = targetMidi + 1 <= 56 ? targetMidi + 1 : targetMidi - 1;
          if (down === prevMidi && up !== prevMidi) midi = up;
          else if (up === prevMidi && down !== prevMidi) midi = down;
          else midi = Math.abs(down - prevMidi) <= Math.abs(up - prevMidi) ? down : up;
          midi = clamp(midi, 30, 58);
          approachSeed = 1;
        } else {
          // Inner beats: chord tones nearest the previous note (no repeats).
          const intervals = getChordIntervals(chord).filter((iv) => iv !== 0);
          const poolIntervals = intervals.length > 0 ? intervals : [7];
          let best: number | null = null;
          let bestCost = Infinity;
          for (const iv of poolIntervals) {
            const pc = mod(rootPc + iv, 12);
            const cand = nearestMidiInRange(pc, prevMidi, 36, 55);
            const cost = Math.abs(cand - prevMidi) + (cand === prevMidi ? 5 : 0) + (iv === 7 ? 0.3 : 0);
            if (cost < bestCost) {
              bestCost = cost;
              best = cand;
            }
          }
          midi = best ?? nearestMidiInRange(basePc, prevMidi, 36, 55);
        }

        if (ev.pushTicks > 0 && trackInPush('bass', ev.pushScope)) {
          // Slot-synchronous push: the whole walking line of this chord shifts.
          // Raw beats inside the lead-in are already dropped by isCut().
        }
        const shift = ev.pushTicks > 0 && trackInPush('bass', ev.pushScope) ? ev.pushTicks : 0;
        const tick = rawTick - shift;
        const endLimit = effectiveEndFor(ev, 'bass');
        if (tick < 0 || tick >= endLimit) {
          prevMidi = midi;
          continue;
        }
        let dur = slotTicks - legato;
        // If the chord is pushed, the off-beat on the pushed beat is shortened
        // so it never spills past the event boundary.
        dur = Math.max(1, Math.min(dur, endLimit - tick));
        if (s === slots - 1 && approachSeed === 1) dur = Math.max(1, Math.round(dur * 0.94));
        add({
          track: 'bass', tick, durationTicks: dur, midi, drum: null,
          velocity: jitterVelocity(approachSeed ? 0.78 : (s === 0 ? 0.86 : 0.8), pb.playbackIndex * 100057 + rawTick * 13 + 17),
          writtenBarIndex: pb.writtenIndex, playbackBarIndex: pb.playbackIndex, slotIndex: s,
        });
        prevMidi = midi;
      }
    }
  }

  // ── Pad sustain mode: one voice-led, sustained chord per chord event ─────
  if (bp.padMode === 'sustain') {
    for (const ev of timeline.events) {
      if (ev.kind !== 'chord' || !ev.chord || ev.chord.root === null) continue;
      const voicing = getPadVoicing(ev);
      if (voicing.length === 0) continue;
      const start = ev.startTick;
      const end = Math.min(totalTicks, ev.endTick);
      const dur = end - start;
      if (dur < 1 || start >= totalTicks) continue;
      for (const midi of voicing) {
        add({
          track: 'pad', tick: start, durationTicks: dur, midi, drum: null,
          velocity: jitterVelocity(ev.pushTicks > 0 ? 0.5 : 0.48, ev.nominalTick + midi * 7 + 23),
          writtenBarIndex: ev.writtenBarIndex, playbackBarIndex: ev.playbackBarIndex, slotIndex: ev.slotIndex,
        });
      }
    }
  }

  // ── Special events: rest / shot / hold ───────────────────────────────────
  for (const ev of timeline.events) {
    if (ev.kind === 'rest') continue;
    if (ev.kind === 'chord') continue;
    if (!ev.chord || ev.chord.root === null) continue;
    const start = ev.startTick;
    if (start >= totalTicks) continue;

    if (ev.kind === 'shot') {
      const end = Math.min(totalTicks, start + Math.max(28, Math.min(120, Math.round(ev.slotTicks * 0.3))));
      const dur = end - start;
      if (dur < 1) continue;
      const compV = getCompVoicing(ev);
      const padV = getPadVoicing(ev);
      for (const midi of compV) {
        add({ track: 'comping', tick: start, durationTicks: dur, midi, drum: null, velocity: 0.86, writtenBarIndex: ev.writtenBarIndex, playbackBarIndex: ev.playbackBarIndex, slotIndex: ev.slotIndex });
      }
      for (const midi of padV) {
        add({ track: 'pad', tick: start, durationTicks: dur, midi, drum: null, velocity: 0.7, writtenBarIndex: ev.writtenBarIndex, playbackBarIndex: ev.playbackBarIndex, slotIndex: ev.slotIndex });
      }
      add({ track: 'bass', tick: start, durationTicks: dur, midi: bassRootMidi(ev.chord, bp.bassOctave), drum: null, velocity: 0.9, writtenBarIndex: ev.writtenBarIndex, playbackBarIndex: ev.playbackBarIndex, slotIndex: ev.slotIndex });
      add({ track: 'drums', tick: start, durationTicks: dur, midi: null, drum: 'kick', velocity: 0.95, writtenBarIndex: ev.writtenBarIndex, playbackBarIndex: ev.playbackBarIndex, slotIndex: ev.slotIndex });
      add({ track: 'drums', tick: start, durationTicks: dur, midi: null, drum: 'snare', velocity: 0.86, writtenBarIndex: ev.writtenBarIndex, playbackBarIndex: ev.playbackBarIndex, slotIndex: ev.slotIndex });
      add({ track: 'drums', tick: start, durationTicks: dur, midi: null, drum: 'crash', velocity: 0.5, writtenBarIndex: ev.writtenBarIndex, playbackBarIndex: ev.playbackBarIndex, slotIndex: ev.slotIndex });
    } else if (ev.kind === 'hold') {
      const end = Math.min(totalTicks, ev.endTick);
      const dur = end - start;
      if (dur < 1) continue;
      const compV = getCompVoicing(ev);
      const padV = getPadVoicing(ev);
      for (const midi of compV) {
        add({ track: 'comping', tick: start, durationTicks: dur, midi, drum: null, velocity: 0.62, writtenBarIndex: ev.writtenBarIndex, playbackBarIndex: ev.playbackBarIndex, slotIndex: ev.slotIndex });
      }
      for (const midi of padV) {
        add({ track: 'pad', tick: start, durationTicks: dur, midi, drum: null, velocity: 0.5, writtenBarIndex: ev.writtenBarIndex, playbackBarIndex: ev.playbackBarIndex, slotIndex: ev.slotIndex });
      }
      add({ track: 'bass', tick: start, durationTicks: dur, midi: bassRootMidi(ev.chord, bp.bassOctave), drum: null, velocity: 0.78, writtenBarIndex: ev.writtenBarIndex, playbackBarIndex: ev.playbackBarIndex, slotIndex: ev.slotIndex });
      // Drums rest, leaving only a breathing cymbal wash.
      add({ track: 'drums', tick: start, durationTicks: dur, midi: null, drum: 'rideBell', velocity: 0.32, writtenBarIndex: ev.writtenBarIndex, playbackBarIndex: ev.playbackBarIndex, slotIndex: ev.slotIndex });
      const breath = start + Math.floor(dur * 0.55);
      if (breath < end) {
        add({ track: 'drums', tick: breath, durationTicks: Math.max(1, Math.min(ev.slotTicks, end - breath)), midi: null, drum: 'closedHat', velocity: 0.2, writtenBarIndex: ev.writtenBarIndex, playbackBarIndex: ev.playbackBarIndex, slotIndex: ev.slotIndex });
      }
    }
  }

  // ── Final deterministic ordering and IDs ─────────────────────────────────
  pending.sort((a, b) =>
    a.tick - b.tick ||
    TRACK_ORDER[a.track] - TRACK_ORDER[b.track] ||
    (a.midi ?? -1) - (b.midi ?? -1) ||
    String(a.drum ?? '').localeCompare(String(b.drum ?? '')) ||
    a.seed - b.seed,
  );
  const perTrack: Record<TrackId, number> = { comping: 0, pad: 0, bass: 0, drums: 0 };
  for (const t of TRACK_IDS) perTrack[t] = 0;
  const events: BandEvent[] = pending.map((p, i) => {
    perTrack[p.track] += 1;
    return {
      id: `be-${i}`,
      track: p.track,
      tick: p.tick,
      durationTicks: p.durationTicks,
      midi: p.midi,
      drum: p.drum,
      velocity: p.velocity,
      writtenBarIndex: p.writtenBarIndex,
      playbackBarIndex: p.playbackBarIndex,
      slotIndex: p.slotIndex,
    };
  });

  return {
    events,
    timeline,
    styleId,
    warnings: timeline.warnings,
    stats: { bars: timeline.playbackBars.length, events: events.length, perTrack },
  };
}

/** Total ticks in the band compilation (alias to timeline totalTicks). */
export function bandTotalTicks(comp: BandCompilation): number {
  return comp.timeline.totalTicks;
}

/** Number of loop cycles for a given loop setting; Infinity for endless. */
export function loopCycleLimit(loopCount: 1 | 3 | 'inf'): number {
  return loopCount === 'inf' ? Infinity : loopCount;
}

/** Meters publicly supported by the band compiler. */
export const SUPPORTED_METERS: readonly TimeSignature[] = Object.keys(TIME_SIG_INFO) as TimeSignature[];
