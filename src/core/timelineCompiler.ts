/**
 * Score → chronological timeline compiler.
 *
 * Responsibilities:
 *  - Slots & empty-slot sustain semantics ("empty means previous chord keeps sounding")
 *  - `%` bar-repeat resolution
 *  - First/second ending + repeat expansion
 *  - Anticipation (`^` 1/8, `^^` 1/16) tick math, including swung/compound placement
 *  - Rest (`.`), shot (`..`) and hold (`...`) event kinds
 *
 * Pure and side-effect free: the realtime Lookahead scheduler, offline WAV
 * renderer and MIDI exporter all consume the same output.
 */
import { type ParsedChord, tryParseChord } from './chordParser';
import { analyzeFormArrangement, summarizeFormArrangement, type FormSummary } from './formArrangement';
import {
  type Bar,
  type PushScope,
  type Score,
  type TimeSignature,
  clampBpm,
  slotCountFor,
  timeSigInfo,
} from './types';
import { clamp } from './pitch';

export const SWING_MIN = 0;
export const SWING_MAX = 75;
export const DEFAULT_SWING = 0;

export type TimelineEventKind = 'chord' | 'rest' | 'shot' | 'hold';

export interface TimelineEvent {
  id: string;
  kind: TimelineEventKind;
  /** Original (untransposed) chord; null for plain rests / N.C. */
  chord: ParsedChord | null;
  writtenBarIndex: number;
  playbackBarIndex: number;
  /** 0-based slot / beat position inside the bar. */
  slotIndex: number;
  pass: number;
  timeSig: TimeSignature;
  slotTicks: number;
  barTicks: number;
  barStartTick: number;
  /** Nominal slot position (before anticipation), absolute ticks. */
  nominalTick: number;
  /** Actual sounding start (nominalTick − pushTicks), absolute ticks. */
  startTick: number;
  /** Next explicit slot's startTick (or end of piece). */
  endTick: number;
  /** Actual anticipation in ticks (nominalTick − startTick; 0 when clamped at tick 0). */
  pushTicks: number;
  pushScope: PushScope;
  section?: string;
  ending?: 1 | 2;
}

export interface PlaybackBar {
  playbackIndex: number;
  writtenIndex: number;
  pass: number;
  startTick: number;
  endTick: number;
  ticks: number;
  timeSig: TimeSignature;
  slotTicks: number;
  slots: number;
  section?: string;
  ending?: 1 | 2;
  barline?: Bar['barline'];
  repeatStart: boolean;
  repeatEnd: boolean;
  isLast: boolean;
}

export interface Timeline {
  events: TimelineEvent[];
  playbackBars: PlaybackBar[];
  totalTicks: number;
  /** Sum of ticks of the written (non-expanded) score. */
  writtenTicks: number;
  /** Sum of ticks once repeats/endings are expanded (equals totalTicks). */
  expandedTicks: number;
  eventsPerBar: number;
  warnings: string[];
  /** Form-note arrangement status (A-A-B-A etc.) and performed bar count. */
  form: FormSummary;
}

export interface CompileOptions {
  /** 0 (straight) … 75 (hard swing). Compound meters always use triplet placement. */
  swing?: number;
  /** Global push scope used when a slot has no per-slot override. */
  defaultPushScope?: PushScope;
}

/** Swing off-beat position as a fraction of the beat. 0 → 0.5, 67 → ≈2/3, 75 → 0.6875. */
export function eighthSwingRatio(swing = 0): number {
  const s = clamp(Number.isFinite(swing) ? swing : 0, SWING_MIN, SWING_MAX);
  return 0.5 + 0.25 * (s / 100);
}

/**
 * Tick offset before the nominal slot for a push.
 * Simple meters:
 *   ^  → one swung 8th before the beat (beatTicks × swingRatio)
 *   ^^ → one 16th before the beat (beatTicks / 4)
 * Compound meters (6/8, 12/8, dotted-quarter slot = 720 ticks):
 *   ^  → last triplet eighth before the beat (720 / 3 = 240)
 *   ^^ → one 16th before the beat (720 / 6 = 120 = a literal sixteenth)
 * `swing` only affects simple-meter single pushes.
 */
export function pushOffsetTicks(timeSig: TimeSignature, push: 0 | 1 | 2, swing = 0): number {
  if (push === 0) return 0;
  const info = timeSigInfo(timeSig);
  if (push === 1) {
    if (info.compound) return Math.round(info.slotTicks / 3);
    return Math.round(info.slotTicks * eighthSwingRatio(swing));
  }
  if (info.compound) return Math.round(info.slotTicks / 6);
  return Math.round(info.slotTicks / 4);
}

interface ResolvedCell {
  chord: ParsedChord;
  /** Explicit scope (copied from a `%` source or the bar's scopes row); undefined → global default. */
  explicitScope?: PushScope;
}

interface ResolvedBar {
  writtenIndex: number;
  bar: Bar;
  timeSig: TimeSignature;
  slotCount: number;
  slotTicks: number;
  barTicks: number;
  cells: (ResolvedCell | null)[];
}

function resolveWrittenBars(score: Score, warnings: string[]): ResolvedBar[] {
  const resolved: ResolvedBar[] = [];
  const globalSig = score.timeSig;

  for (let bi = 0; bi < score.bars.length; bi += 1) {
    const bar = score.bars[bi];
    const timeSig = bar.timeSig ?? globalSig;
    const info = timeSigInfo(timeSig);
    const slotCount = slotCountFor(timeSig);
    const cells: (ResolvedCell | null)[] = new Array(slotCount).fill(null);
    const parsedCells: (ParsedChord | null)[] = new Array(slotCount).fill(null);
    let hasRepeat = false;

    for (let si = 0; si < slotCount; si += 1) {
      const raw = bar.cells[si] ?? '';
      if (!raw.trim()) continue;
      const parsed = tryParseChord(raw);
      if (!parsed) {
        warnings.push(`第 ${bi + 1} 小节第 ${si + 1} 拍无法识别和弦 "${raw}"，已按空白拍位处理`);
        continue;
      }
      parsedCells[si] = parsed;
      if (parsed.special === 'repeat') hasRepeat = true;
    }

    const previous = resolved.length ? resolved[resolved.length - 1] : null;
    if (hasRepeat && previous) {
      const repeatWholeBar = parsedCells[0]?.special === 'repeat';
      for (let si = 0; si < slotCount; si += 1) {
        if (repeatWholeBar || parsedCells[si]?.special === 'repeat') {
          const srcIndex = Math.min(si, previous.cells.length - 1);
          const src = previous.cells[srcIndex] ?? null;
          if (src) {
            cells[si] = {
              chord: src.chord,
              explicitScope: src.explicitScope ?? previous.bar.scopes?.[srcIndex],
            };
          }
        } else {
          const parsed = parsedCells[si];
          if (parsed) {
            cells[si] = { chord: parsed, explicitScope: bar.scopes?.[si] };
          }
        }
      }
    } else if (hasRepeat && !previous) {
      warnings.push(`第 ${bi + 1} 小节的 % 没有可重复的上一小节，已按休止处理`);
      for (let si = 0; si < slotCount; si += 1) {
        const parsed = parsedCells[si];
        if (parsed && parsed.special !== 'repeat') {
          cells[si] = { chord: parsed, explicitScope: bar.scopes?.[si] };
        }
      }
    } else {
      for (let si = 0; si < slotCount; si += 1) {
        const parsed = parsedCells[si];
        if (parsed) cells[si] = { chord: parsed, explicitScope: bar.scopes?.[si] };
      }
    }

    resolved.push({
      writtenIndex: bi,
      bar,
      timeSig,
      slotCount,
      slotTicks: info.slotTicks,
      barTicks: info.barTicks,
      cells,
    });
  }
  return resolved;
}

interface ExpandedBar {
  rb: ResolvedBar;
  pass: number;
}

/**
 * Expand simple repeats and 1st/2nd endings into playback order. A repeat plays
 * twice: on the first pass the 1st ending is played, then playback jumps back
 * to the repeat start; on the second pass the 1st ending is skipped and the
 * 2nd ending is played. A repeatEnd without repeatStart repeats from bar 1.
 * A hard guard keeps malformed input from looping forever.
 */
export function expandRepeats(resolved: ResolvedBar[]): ExpandedBar[] {
  const out: ExpandedBar[] = [];
  const n = resolved.length;
  if (n === 0) return out;

  let i = 0;
  let repeatStart = -1;
  let pass = 1;
  let returning = false;
  let guard = 0;
  const guardLimit = n * 8 + 32;

  while (i < n && guard < guardLimit) {
    guard += 1;
    const rb = resolved[i];
    const bar = rb.bar;

    if (returning) {
      // We just jumped back to the remembered repeat start; keep pass = 2.
      returning = false;
    } else if (bar.repeatStart) {
      repeatStart = i;
      pass = 1;
    }

    // Second pass: skip first-ending houses (and any repeatEnd inside them).
    if (bar.ending === 1 && pass === 2) {
      i += 1;
      continue;
    }

    out.push({ rb, pass });

    if (bar.repeatEnd) {
      if (pass === 1) {
        const target = repeatStart >= 0 ? repeatStart : 0;
        repeatStart = target;
        pass = 2;
        i = target;
        returning = true;
        continue;
      }
      // Second pass completed.
      pass = 1;
      repeatStart = -1;
      returning = false;
      i += 1;
      continue;
    }
    i += 1;
  }
  return out;
}

function eventKindFor(chord: ParsedChord): TimelineEventKind {
  if (chord.special === 'nc') return 'rest';
  if (chord.rest === 1) return 'rest';
  if (chord.rest === 2) return 'shot';
  if (chord.rest === 3) return 'hold';
  return 'chord';
}

/**
 * Compile a score into a flat chronological timeline. O(bars × slots) with
 * cached chord parsing; 250+ bars compile in well under a millisecond after
 * warm-up. Never mutates the input score.
 */
export function compileTimeline(score: Score, options: CompileOptions = {}): Timeline {
  const warnings: string[] = [];
  const swing = clamp(Number.isFinite(options.swing) ? (options.swing as number) : 0, SWING_MIN, SWING_MAX);
  const defaultPushScope: PushScope = options.defaultPushScope ?? 'all';
  // A valid form script (e.g. A-A-B-A) expands to a performance score first;
  // repeats/endings are then resolved per section pass and written indices are
  // remapped back to the original chart for playhead highlighting.
  const form = analyzeFormArrangement(score);
  const resolved = resolveWrittenBars(form.effectiveScore, warnings);
  const writtenTicks = resolved.reduce((sum, rb) => sum + rb.barTicks, 0);
  const expanded = expandRepeats(resolved);

  const pending: TimelineEvent[] = [];
  const playbackBars: PlaybackBar[] = [];
  let cursor = 0;

  for (let pbIndex = 0; pbIndex < expanded.length; pbIndex += 1) {
    const { rb, pass } = expanded[pbIndex];
    const { bar, timeSig, slotTicks, barTicks, slotCount, cells, writtenIndex } = rb;
    const barStart = cursor;

    playbackBars.push({
      playbackIndex: pbIndex,
      writtenIndex,
      pass,
      startTick: barStart,
      endTick: barStart + barTicks,
      ticks: barTicks,
      timeSig,
      slotTicks,
      slots: slotCount,
      section: bar.section,
      ending: bar.ending,
      barline: bar.barline,
      repeatStart: Boolean(bar.repeatStart),
      repeatEnd: Boolean(bar.repeatEnd),
      isLast: false,
    });

    for (let si = 0; si < slotCount; si += 1) {
      const cell = cells[si];
      if (!cell) continue;
      const chord = cell.chord;
      if (chord.special === 'repeat') continue; // defensive: already resolved
      const nominalTick = barStart + si * slotTicks;
      const requested = pushOffsetTicks(timeSig, chord.push, swing);
      const startTick = Math.max(0, nominalTick - requested);
      const actualPush = nominalTick - startTick;
      const kind = eventKindFor(chord);
      const pushScope = cell.explicitScope ?? defaultPushScope;

      pending.push({
        id: `ev-${pbIndex}-${si}-${pass}`,
        kind,
        chord: kind === 'rest' ? null : chord,
        writtenBarIndex: writtenIndex,
        playbackBarIndex: pbIndex,
        slotIndex: si,
        pass,
        timeSig,
        slotTicks,
        barTicks,
        barStartTick: barStart,
        nominalTick,
        startTick,
        endTick: nominalTick, // filled below
        pushTicks: actualPush,
        pushScope,
        section: bar.section,
        ending: bar.ending,
      });
    }
    cursor += barTicks;
  }

  const totalTicks = cursor;
  for (let i = 0; i < pending.length; i += 1) {
    const nextStart = i + 1 < pending.length ? pending[i + 1].startTick : totalTicks;
    pending[i].endTick = Math.max(pending[i].startTick, nextStart);
  }
  if (playbackBars.length > 0) {
    playbackBars[playbackBars.length - 1].isLast = true;
  }

  if (form.applied && form.sourceOrder.length > 0) {
    const sourceOf = form.sourceOrder;
    for (const pb of playbackBars) {
      pb.writtenIndex = sourceOf[pb.writtenIndex] ?? pb.writtenIndex;
    }
    for (const ev of pending) {
      ev.writtenBarIndex = sourceOf[ev.writtenBarIndex] ?? ev.writtenBarIndex;
    }
  }

  return {
    events: pending,
    playbackBars,
    totalTicks,
    writtenTicks,
    expandedTicks: totalTicks,
    eventsPerBar: playbackBars.length ? pending.length / playbackBars.length : 0,
    warnings,
    form: summarizeFormArrangement(form, playbackBars.length),
  };
}

/** Binary-search the event sounding at an absolute tick (null inside a silent gap). */
export function findEventAtTick(timeline: Timeline, tick: number): TimelineEvent | null {
  const events = timeline.events;
  let lo = 0;
  let hi = events.length - 1;
  let candidate = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (events[mid].startTick <= tick) {
      candidate = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (candidate < 0) return null;
  const ev = events[candidate];
  return tick < ev.endTick ? ev : null;
}

/** Find the playback bar covering an absolute tick. */
export function findPlaybackBarAtTick(timeline: Timeline, tick: number): PlaybackBar | null {
  const bars = timeline.playbackBars;
  if (bars.length === 0) return null;
  const t = Math.max(0, Math.min(timeline.totalTicks, tick));
  let lo = 0;
  let hi = bars.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (t < bars[mid].startTick) hi = mid - 1;
    else if (t >= bars[mid].endTick) lo = mid + 1;
    else return bars[mid];
  }
  return bars[bars.length - 1];
}

/** Wall-clock duration in seconds for an absolute tick span. */
export function ticksToSeconds(ticks: number, bpm: number, ppq = 480): number {
  const safeBpm = clampBpm(bpm);
  return (ticks / ppq) * (60 / safeBpm);
}

export function secondsToTicks(seconds: number, bpm: number, ppq = 480): number {
  const safeBpm = clampBpm(bpm);
  return (seconds * safeBpm * ppq) / 60;
}

/** Total playback length in seconds, ignoring loop count (one pass). */
export function timelineDurationSeconds(timeline: Timeline, bpm: number): number {
  return ticksToSeconds(timeline.totalTicks, bpm);
}
