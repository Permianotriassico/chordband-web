import type { KeySignature } from './pitch';

export const PPQ = 480;
export const BEATS_PER_ROW = 4; // visual layout: four bars per row

export const TIME_SIGNATURES = ['4/4', '3/4', '2/4', '6/8', '12/8', '5/4'] as const;
export type TimeSignature = (typeof TIME_SIGNATURES)[number];

export interface TimeSigInfo {
  id: TimeSignature;
  /** Number of chord slots / beat positions in one bar. */
  slots: number;
  /** Ticks per slot. Simple meters: quarter (480). Compound: dotted quarter (720). */
  slotTicks: number;
  /** Ticks per full bar. */
  barTicks: number;
  /** Compound meters (6/8, 12/8) swing at the triplet level. */
  compound: boolean;
  label: string;
}

const SIMPLE_SLOTS: Record<string, { slots: number; beats: number }> = {
  '4/4': { slots: 4, beats: 4 },
  '3/4': { slots: 3, beats: 3 },
  '2/4': { slots: 2, beats: 2 },
  '5/4': { slots: 5, beats: 5 },
  '6/8': { slots: 2, beats: 2 },
  '12/8': { slots: 4, beats: 4 },
};

export const TIME_SIG_INFO: Record<TimeSignature, TimeSigInfo> = {
  '4/4': { id: '4/4', slots: 4, slotTicks: 480, barTicks: 1920, compound: false, label: '4/4' },
  '3/4': { id: '3/4', slots: 3, slotTicks: 480, barTicks: 1440, compound: false, label: '3/4' },
  '2/4': { id: '2/4', slots: 2, slotTicks: 480, barTicks: 960, compound: false, label: '2/4' },
  '5/4': { id: '5/4', slots: 5, slotTicks: 480, barTicks: 2400, compound: false, label: '5/4' },
  '6/8': { id: '6/8', slots: 2, slotTicks: 720, barTicks: 1440, compound: true, label: '6/8' },
  '12/8': { id: '12/8', slots: 4, slotTicks: 720, barTicks: 2880, compound: true, label: '12/8' },
};

export function isTimeSignature(value: unknown): value is TimeSignature {
  return typeof value === 'string' && (TIME_SIGNATURES as readonly string[]).includes(value);
}

export function timeSigInfo(sig: TimeSignature): TimeSigInfo {
  return TIME_SIG_INFO[sig] ?? TIME_SIG_INFO['4/4'];
}

/** Number of chord slots in a bar of the given meter. */
export function slotCountFor(sig: TimeSignature): number {
  return (SIMPLE_SLOTS[sig] ?? SIMPLE_SLOTS['4/4']).slots;
}

export function ensureCellsLength(cells: readonly string[], sig: TimeSignature): string[] {
  const n = slotCountFor(sig);
  const out = cells.slice(0, n);
  while (out.length < n) out.push('');
  return out;
}

export function ensureScopesLength(
  scopes: readonly (PushScope | undefined)[] | undefined,
  sig: TimeSignature,
): (PushScope | undefined)[] {
  const n = slotCountFor(sig);
  const out = (scopes ?? []).slice(0, n);
  while (out.length < n) out.push(undefined);
  return out;
}

export type TrackId = 'comping' | 'pad' | 'bass' | 'drums';
export const TRACK_IDS: readonly TrackId[] = ['comping', 'pad', 'bass', 'drums'];
export const TRACK_LABELS: Record<TrackId, string> = {
  comping: '主和声 Comping',
  pad: '铺底/第二和声 Pad',
  bass: '贝斯 Bass',
  drums: '鼓组 Drums',
};

export type PushScope = 'all' | 'rhythm' | 'harmony';

export const PUSH_SCOPE_LABELS: Record<PushScope, string> = {
  all: '全乐队抢拍',
  rhythm: '仅和声+贝斯抢拍',
  harmony: '仅和声抢拍',
};

export type BarlineStyle = 'single' | 'double' | 'final';

export interface Bar {
  id: string;
  /** Chord slot texts (original key). Empty string = hold previous chord. */
  cells: string[];
  /** Per-bar meter override; undefined follows the score's global meter. */
  timeSig?: TimeSignature;
  /** Optional per-slot push-scope override aligned with `cells`. */
  scopes?: (PushScope | undefined)[];
  repeatStart?: boolean;
  repeatEnd?: boolean;
  /** First / second ending house for repeats. */
  ending?: 1 | 2;
  barline?: BarlineStyle;
  /** Rehearsal / section mark: in, A, B, C, D, V, Segno, Coda, … */
  section?: string;
}

export interface Score {
  version: 1;
  title: string;
  composer: string;
  key: KeySignature;
  bpm: number;
  /** Style preset id from the 32-style library. */
  styleId: string;
  /** Global default meter. */
  timeSig: TimeSignature;
  bars: Bar[];
  /** Free-form roadmap, e.g. intro-A-A-B-A-B-C(solo)-A-B. */
  formNote: string;
}

export interface ScoreMeta {
  title: string;
  composer: string;
  key: KeySignature;
  keyLabel: string;
  bpm: number;
  styleId: string;
  styleName: string;
  timeSig: TimeSignature;
  barCount: number;
  formNote: string;
}

export const MAX_BARS = 512;
export const DEFAULT_BAR_COUNT = 32;
export const SECTION_SUGGESTIONS = ['in', 'A', 'B', 'C', 'D', 'V', 'Segno', 'Coda'] as const;
export const SECTION_ROMAN = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const;

export const MIN_BPM = 30;
export const MAX_BPM = 300;

export function clampBpm(bpm: number): number {
  if (!Number.isFinite(bpm)) return 100;
  return Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(bpm)));
}

let idCounter = 0;
/** Deterministic-ish unique id for bars/undo snapshots. */
export function makeId(prefix = 'bar'): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter.toString(36)}`;
}

export function createEmptyBar(cells: string[] = ['', '', '', ''], sig?: TimeSignature): Bar {
  return { id: makeId('bar'), cells: sig ? ensureCellsLength(cells, sig) : [...cells] };
}

export const STORAGE_SCHEMA = 'chordband-score-v1';
