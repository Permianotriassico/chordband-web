import { create } from 'zustand';
import { type ParsedChord, tryParseChord } from '../core/chordParser';
import {
  type DisplayView,
  DEFAULT_VIEW,
  clampCapo,
  deltaToTonic,
  displayChordText,
  normalizeSemitones,
  toOriginalChordText,
  transposeKey,
  viewTranspose,
} from '../core/transposer';
import { mod } from '../core/pitch';
import {
  cloneBars,
  cloneScore,
  createBar,
  createEmptyScore,
  MAX_HISTORY,
  resizeBarForMeter,
  sanitizeScore,
} from '../core/scoreUtils';
import {
  type Bar,
  type PushScope,
  type Score,
  type TimeSignature,
  type TrackId,
  MAX_BARS,
  TRACK_IDS,
  clampBpm,
  ensureCellsLength,
  makeId,
  slotCountFor,
} from '../core/types';
import { getStyleMeta, isStyleId } from '../styles/catalog';

export type Theme = 'dark' | 'light';
export type LoopCount = 1 | 3 | 'inf';
export type BarLength = 0.5 | 1 | 2;
export type ModalId = 'songs' | 'scoreInfo' | 'bar' | 'mixer' | 'practice' | 'export' | 'help' | 'key' | null;

export interface CellPos {
  bar: number;
  slot: number;
}

export interface TrackMix {
  instrumentId: string;
  volume: number;
  pan: number;
  reverb: number;
  mute: boolean;
  solo: boolean;
}

export type MixerState = Record<TrackId, TrackMix>;

export interface PracticeSettings {
  abEnabled: boolean;
  /** 1-based written bar numbers, inclusive. */
  aBar: number;
  bBar: number;
  speedUpEnabled: boolean;
  speedUpStep: 2 | 5;
}

export interface ToastMessage {
  id: number;
  message: string;
  kind: 'info' | 'success' | 'error';
}

export interface BarRange {
  start: number;
  end: number;
}

export interface AppState {
  // Document + undo/redo
  score: Score;
  past: Score[];
  future: Score[];
  // Cell editor
  selected: CellPos | null;
  editing: boolean;
  draft: string;
  /** When the cell input mounts: true selects existing text, false places the caret at the end. */
  selectAllOnOpen: boolean;
  barRange: BarRange | null;
  copiedBars: Bar[] | null;
  // Settings
  theme: Theme;
  keyOffset: number; // 0..11 semitones above the score's original key
  view: DisplayView;
  swing: number; // 0..75
  pushScope: PushScope;
  barLength: BarLength;
  loopCount: LoopCount;
  practice: PracticeSettings;
  mixer: MixerState;
  modal: ModalId;
  keypadOpen: boolean;
  toast: ToastMessage | null;

  // ── Actions ────────────────────────────────────────────────────────────
  notify: (message: string, kind?: ToastMessage['kind']) => void;
  dismissToast: () => void;
  setModal: (modal: ModalId) => void;
  toggleTheme: () => void;

  // Settings
  setBpm: (bpm: number) => void;
  stepBpm: (delta: number) => void;
  setKeyOffset: (semitones: number) => void;
  stepKey: (delta: number) => void;
  selectKeyTonic: (tonic: number) => void;
  restoreOriginalKey: () => void;
  setView: (patch: Partial<DisplayView>) => void;
  setSwing: (swing: number) => void;
  setPushScope: (scope: PushScope) => void;
  setBarLength: (len: BarLength) => void;
  cycleLoopCount: () => void;
  setLoopCount: (count: LoopCount) => void;
  setPractice: (patch: Partial<PracticeSettings>) => void;
  toggleKeypad: () => void;
  setTrackMix: (track: TrackId, patch: Partial<TrackMix>) => void;
  resetMixer: () => void;
  applyStylePreset: (styleId: string) => void;

  // Score-level edits
  updateScoreInfo: (patch: Partial<Pick<Score, 'title' | 'composer' | 'formNote'>>) => void;
  setGlobalTimeSig: (sig: TimeSignature) => void;
  addBars: (count: number) => void;
  setBarCount: (count: number) => void;
  insertBarAfter: (barIndex: number) => void;
  deleteBar: (barIndex: number) => void;
  setBarTimeSig: (barIndex: number, sig: TimeSignature | undefined) => void;
  setBarSection: (barIndex: number, section: string) => void;
  toggleRepeatStart: (barIndex: number) => void;
  toggleRepeatEnd: (barIndex: number) => void;
  setEnding: (barIndex: number, ending: 0 | 1 | 2) => void;
  setBarline: (barIndex: number, barline: 'single' | 'double' | 'final') => void;
  cycleBarline: (barIndex: number) => void;
  clearBarDecorations: (barIndex: number) => void;
  updateBar: (barIndex: number, updater: (bar: Bar) => Bar, extra?: Partial<AppState>) => void;
  setCell: (barIndex: number, slotIndex: number, originalText: string) => void;
  selectBarRange: (barIndex: number) => void;

  // Cell editing / keyboard flow
  selectCell: (barIndex: number, slotIndex: number, opts?: { initialDraft?: string; editing?: boolean }) => boolean;
  setDraft: (draft: string) => void;
  commitEdit: () => boolean;
  finishEdit: () => boolean;
  blurEditing: () => void;
  cancelEdit: () => void;
  nextSlot: () => boolean;
  prevSlot: () => boolean;
  moveSlot: (delta: number) => boolean;
  moveBar: (delta: number, autoAppend?: boolean) => boolean;
  beginTyping: (char: string) => void;
  startEditExisting: () => void;
  cyclePush: () => void;
  keypadToken: (token: string) => void;
  clearSelection: () => void;
  clearSelectedCell: () => void;
  copyBars: () => number;
  pasteBars: () => boolean;
  undo: () => void;
  redo: () => void;

  // Document load / demo
  loadDocument: (score: Score, opts?: { mixer?: MixerState; toast?: string }) => void;
  newBlankScore: () => void;
}

const STORAGE_KEY = 'chordband-web:v1';
export const STORAGE_VERSION = 1;

const DEFAULT_VOLUME: Record<TrackId, number> = { comping: 0.82, pad: 0.5, bass: 0.84, drums: 0.76 };
const DEFAULT_REVERB: Record<TrackId, number> = { comping: 0.16, pad: 0.3, bass: 0.02, drums: 0.1 };
const DEFAULT_PAN: Record<TrackId, number> = { comping: -0.08, pad: 0.2, bass: 0, drums: 0.06 };

export function createDefaultMixer(styleId: string): MixerState {
  const meta = getStyleMeta(styleId);
  const out = {} as MixerState;
  for (const track of TRACK_IDS) {
    out[track] = {
      instrumentId: meta.instruments[track],
      volume: DEFAULT_VOLUME[track],
      pan: DEFAULT_PAN[track],
      reverb: DEFAULT_REVERB[track],
      mute: false,
      solo: false,
    };
  }
  return out;
}

export function createStarterScore(): Score {
  const rows: string[][] = [
    ['C7', '', '', ''], ['F7', '', '', ''], ['C7', '', '', ''], ['C7', '', '', ''],
    ['F7', '', '', ''], ['F7', '', '', ''], ['C7', '', '', ''], ['C7', '', '', ''],
    ['G7', '', '', ''], ['F7', '', '', ''], ['C7', '', '', ''], ['G7', '', '', ''],
    ['C7', '', '', ''], ['F7', '', '', ''], ['%', '', '', ''], ['G7', '', '', ''],
    // Second half: C / D sections re-harmonise the turnaround so the first screen is filled with chords.
    ['C7', '', '', ''], ['A7', '', '', ''], ['Dm7', '', '', ''], ['G7', '', '', ''],
    ['C7', '', '', ''], ['A7', '', '', ''], ['Dm7', '', '', ''], ['G7', '', '', ''],
    ['F7', '', '', ''], ['F7', '', '', ''], ['C7', '', '', ''], ['A7', '', '', ''],
    ['Dm7', '', '', ''], ['G7', '', '', ''], ['^C7', '', 'G7', ''], ['C7', '', '', ''],
  ];
  return createEmptyScore(rows.length, {
    title: 'Starter Blues in C',
    composer: 'ChordBand Web',
    key: { tonic: 0, mode: 'major' },
    bpm: 120,
    styleId: 'medium-swing',
    timeSig: '4/4',
    formNote: 'A-A-B-A-C-D-A-B',
    bars: rows.map((cells, i) => ({
      id: makeId('bar'),
      cells,
      ...(i === 0 ? { section: 'A' } : {}),
      ...(i === 8 ? { section: 'B' } : {}),
      ...(i === 16 ? { section: 'C' } : {}),
      ...(i === 24 ? { section: 'D' } : {}),
      ...(i === rows.length - 1 ? { barline: 'final' as const } : {}),
    })),
  });
}

function isRecordingObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function sanitizeMixer(raw: unknown, styleId: string): MixerState {
  const fallback = createDefaultMixer(styleId);
  if (!isRecordingObject(raw)) return fallback;
  const out = {} as MixerState;
  for (const track of TRACK_IDS) {
    const src = raw[track];
    const base = fallback[track];
    if (!isRecordingObject(src)) {
      out[track] = base;
      continue;
    }
    out[track] = {
      instrumentId: typeof src.instrumentId === 'string' && src.instrumentId ? src.instrumentId : base.instrumentId,
      volume: typeof src.volume === 'number' && Number.isFinite(src.volume) ? Math.min(1, Math.max(0, src.volume)) : base.volume,
      pan: typeof src.pan === 'number' && Number.isFinite(src.pan) ? Math.min(1, Math.max(-1, src.pan)) : base.pan,
      reverb: typeof src.reverb === 'number' && Number.isFinite(src.reverb) ? Math.min(1, Math.max(0, src.reverb)) : base.reverb,
      mute: Boolean(src.mute),
      solo: Boolean(src.solo),
    };
  }
  return out;
}

interface PersistedShape {
  score: Score;
  theme: Theme;
  keyOffset: number;
  view: DisplayView;
  swing: number;
  pushScope: PushScope;
  barLength: BarLength;
  loopCount: LoopCount;
  mixer: MixerState;
  practice?: Partial<PracticeSettings>;
}

function loadPersisted(): Partial<PersistedShape> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const obj = JSON.parse(raw) as Record<string, unknown>;
    const out: Partial<PersistedShape> = {};
    const score = sanitizeScore(obj.score);
    if (score) out.score = score;
    out.theme = obj.theme === 'light' ? 'light' : 'dark';
    out.keyOffset = typeof obj.keyOffset === 'number' ? mod(Math.round(obj.keyOffset)) : 0;
    if (isRecordingObject(obj.view)) {
      const inst = obj.view.instrument;
      out.view = {
        instrument: inst === 'Bb' || inst === 'Eb' || inst === 'guitar' ? inst : 'concert',
        capo: clampCapo(typeof obj.view.capo === 'number' ? obj.view.capo : 0),
        spelling: obj.view.spelling === 'sharp' || obj.view.spelling === 'flat' ? obj.view.spelling : 'auto',
      };
    }
    out.swing = typeof obj.swing === 'number' ? Math.min(75, Math.max(0, obj.swing)) : 0;
    out.pushScope = obj.pushScope === 'rhythm' || obj.pushScope === 'harmony' ? obj.pushScope : 'all';
    out.barLength = obj.barLength === 0.5 || obj.barLength === 2 ? obj.barLength : 1;
    out.loopCount = obj.loopCount === 3 || obj.loopCount === 'inf' ? obj.loopCount : 1;
    if (score) out.mixer = sanitizeMixer(obj.mixer, score.styleId);
    return out;
  } catch {
    return {};
  }
}

/** Persist the document + musical settings (not transient UI state or playhead). */
export function serializePersisted(state: AppState): PersistedShape {
  return {
    score: state.score,
    theme: state.theme,
    keyOffset: state.keyOffset,
    view: state.view,
    swing: state.swing,
    pushScope: state.pushScope,
    barLength: state.barLength,
    loopCount: state.loopCount,
    mixer: state.mixer,
    practice: state.practice,
  };
}

export function persistAppState(state: AppState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(serializePersisted(state)));
  } catch {
    // Storage may be full or disabled (private mode); the app still works in memory.
  }
}

/** Semitones from the stored score to the current sounding page (key offset + instrument/capo view). */
export function displaySemitonesFor(keyOffset: number, view: Pick<DisplayView, 'instrument' | 'capo'>): number {
  return normalizeSemitones(keyOffset + viewTranspose(view));
}

function displayCell(score: Score, keyOffset: number, view: DisplayView, barIndex: number, slotIndex: number): string {
  const text = score.bars[barIndex]?.cells[slotIndex] ?? '';
  if (!text) return '';
  return displayChordText(text, displaySemitonesFor(keyOffset, view), score.key, view.spelling);
}

function draftToOriginal(draft: string, state: Pick<AppState, 'score' | 'keyOffset' | 'view'>): { ok: boolean; original: string } {
  const trimmed = draft.trim();
  if (!trimmed) return { ok: true, original: '' };
  if (!tryParseChord(trimmed)) return { ok: false, original: '' };
  try {
    const displaySemi = displaySemitonesFor(state.keyOffset, state.view);
    return { ok: true, original: toOriginalChordText(trimmed, displaySemi, state.score.key, state.view.spelling) };
  } catch {
    return { ok: false, original: '' };
  }
}

function applyCellToScore(score: Score, barIndex: number, slotIndex: number, original: string): { score: Score; changed: boolean } {
  const bar = score.bars[barIndex];
  if (!bar) return { score, changed: false };
  const sig = bar.timeSig ?? score.timeSig;
  const count = slotCountFor(sig);
  if (slotIndex < 0 || slotIndex >= count) return { score, changed: false };
  const cells = ensureCellsLength(bar.cells, sig);
  if (cells[slotIndex] === original) return { score, changed: false };
  cells[slotIndex] = original;
  const bars = score.bars.slice();
  bars[barIndex] = { ...bar, cells };
  return { score: { ...score, bars }, changed: true };
}

function pushHistory(state: AppState, nextScore: Score, extra: Partial<AppState> = {}): Partial<AppState> {
  const past = [...state.past, state.score];
  if (past.length > MAX_HISTORY) past.splice(0, past.length - MAX_HISTORY);
  return { score: nextScore, past, future: [], ...extra };
}

function clampPractice(practice: PracticeSettings, barCount: number): PracticeSettings {
  const maxBar = Math.max(1, barCount);
  const a = Math.min(maxBar, Math.max(1, Math.round(practice.aBar) || 1));
  const b = Math.min(maxBar, Math.max(a, Math.round(practice.bBar) || a));
  return { ...practice, aBar: a, bBar: b };
}

function sanitizeLoadedScore(input: Score): Score | null {
  return sanitizeScore(input);
}

const initialPersisted = loadPersisted();
const initialScore: Score = initialPersisted.score ?? createStarterScore();
const initialStyleMeta = getStyleMeta(initialScore.styleId);

export const useAppStore = create<AppState>((set, get) => {
  const notify = (message: string, kind: ToastMessage['kind'] = 'info') => {
    set({ toast: { id: Date.now() + Math.random(), message, kind } });
  };

  /** Commit the current cell draft if it is valid. Never changes `editing`. */
  const commitDraft = (): boolean => {
    const state = get();
    if (!state.selected) return true;
    const res = draftToOriginal(state.draft, state);
    if (!res.ok) {
      notify(`无法识别的和弦 "${state.draft.trim() || '空'}"，请修正或按 Esc 取消`, 'error');
      return false;
    }
    const applied = applyCellToScore(state.score, state.selected.bar, state.selected.slot, res.original);
    if (applied.changed) set(pushHistory(state, applied.score));
    return true;
  };

  const openEditorAt = (bar: number, slot: number, initialDraft?: string, selectAll = true) => {
    const state = get();
    const draft = initialDraft ?? displayCell(state.score, state.keyOffset, state.view, bar, slot);
    set({ selected: { bar, slot }, editing: true, draft, barRange: null, selectAllOnOpen: selectAll });
  };

  const withBar = (barIndex: number, updater: (bar: Bar) => Bar, extra: Partial<AppState> = {}, recordHistory = true): boolean => {
    const state = get();
    const bar = state.score.bars[barIndex];
    if (!bar) return false;
    const next = updater(bar);
    if (JSON.stringify(next) === JSON.stringify(bar)) return false;
    const bars = state.score.bars.slice();
    bars[barIndex] = next;
    const nextScore = { ...state.score, bars };
    set(recordHistory ? pushHistory(state, nextScore, extra) : { score: nextScore, ...extra });
    return true;
  };

  return {
    score: initialScore,
    past: [],
    future: [],
    selected: null,
    editing: false,
    draft: '',
    selectAllOnOpen: true,
    barRange: null,
    copiedBars: null,
    theme: initialPersisted.theme ?? 'dark',
    keyOffset: initialPersisted.keyOffset ?? 0,
    view: initialPersisted.view ?? { ...DEFAULT_VIEW },
    swing: initialPersisted.swing ?? initialStyleMeta.swing,
    pushScope: initialPersisted.pushScope ?? 'all',
    barLength: initialPersisted.barLength ?? 1,
    loopCount: initialPersisted.loopCount ?? 1,
    practice: clampPractice(
      {
        abEnabled: false,
        aBar: 1,
        bBar: Math.min(4, initialScore.bars.length),
        speedUpEnabled: false,
        speedUpStep: 2,
        ...(initialPersisted.practice ?? {}),
      },
      initialScore.bars.length,
    ),
    mixer: initialPersisted.mixer ?? createDefaultMixer(initialScore.styleId),
    modal: null,
    keypadOpen: typeof window !== 'undefined' && window.innerWidth < 768,
    toast: null,

    notify,
    dismissToast: () => set({ toast: null }),
    setModal: (modal) => {
      const state = get();
      if (state.editing) {
        const res = draftToOriginal(state.draft, state);
        if (res.ok) {
          const applied = applyCellToScore(state.score, state.selected!.bar, state.selected!.slot, res.original);
          if (applied.changed) set(pushHistory(state, applied.score, { editing: false, draft: '', modal }));
          else set({ editing: false, draft: '', modal });
          return;
        }
        set({ editing: false, draft: '', modal });
        return;
      }
      set({ modal });
    },
    toggleTheme: () => set((s) => ({ theme: s.theme === 'dark' ? 'light' : 'dark' })),

    setBpm: (bpm) => set((s) => ({ score: { ...s.score, bpm: clampBpm(bpm) } })),
    stepBpm: (delta) => get().setBpm(get().score.bpm + delta),
    setKeyOffset: (semitones) => set({ keyOffset: normalizeSemitones(semitones) }),
    stepKey: (delta) => set((s) => ({ keyOffset: normalizeSemitones(s.keyOffset + delta) })),
    selectKeyTonic: (tonic) =>
      set((s) => ({ keyOffset: deltaToTonic(s.score.key.tonic, mod(tonic)) })),
    restoreOriginalKey: () => set({ keyOffset: 0 }),
    setView: (patch) =>
      set((s) => ({
        view: {
          ...s.view,
          ...patch,
          capo: clampCapo(patch.capo ?? s.view.capo),
        },
      })),
    setSwing: (swing) => set({ swing: Math.min(75, Math.max(0, Math.round(Number.isFinite(swing) ? swing : 0))) }),
    setPushScope: (pushScope) => set({ pushScope }),
    setBarLength: (barLength) => set({ barLength }),
    cycleLoopCount: () =>
      set((s) => ({ loopCount: s.loopCount === 1 ? 3 : s.loopCount === 3 ? 'inf' : 1 })),
    setLoopCount: (loopCount) => set({ loopCount }),
    setPractice: (patch) =>
      set((s) => ({
        practice: clampPractice({ ...s.practice, ...patch }, s.score.bars.length),
      })),
    toggleKeypad: () => set((s) => ({ keypadOpen: !s.keypadOpen })),
    setTrackMix: (track, patch) =>
      set((s) => ({
        mixer: { ...s.mixer, [track]: { ...s.mixer[track], ...patch } },
      })),
    resetMixer: () => {
      const meta = getStyleMeta(get().score.styleId);
      set((s) => {
        const mixer = { ...s.mixer };
        for (const track of TRACK_IDS) {
          mixer[track] = { ...mixer[track], instrumentId: meta.instruments[track] };
        }
        return { mixer };
      });
      notify('已恢复该曲风的推荐音色（音量 / Pan / 混响保持不变）', 'success');
    },
    applyStylePreset: (styleId) => {
      if (!isStyleId(styleId)) return;
      const meta = getStyleMeta(styleId);
      set((s) => {
        const mixer = { ...s.mixer };
        for (const track of TRACK_IDS) mixer[track] = { ...mixer[track], instrumentId: meta.instruments[track] };
        return {
          score: { ...s.score, styleId: meta.id, bpm: meta.bpm },
          swing: meta.swing,
          mixer,
        };
      });
      notify(`曲风：${meta.name} · ${meta.bpm} BPM · Swing ${meta.swing}% · 已匹配推荐音色`, 'success');
    },

    updateScoreInfo: (patch) => {
      const state = get();
      const next: Score = {
        ...state.score,
        title: (patch.title ?? state.score.title).trim().slice(0, 120) || 'Untitled',
        composer: (patch.composer ?? state.score.composer).trim().slice(0, 120),
        formNote: (patch.formNote ?? state.score.formNote).slice(0, 300),
      };
      if (JSON.stringify(next) === JSON.stringify(state.score)) return;
      set(pushHistory(state, next));
    },
    setGlobalTimeSig: (sig) => {
      const state = get();
      if (state.score.timeSig === sig) return;
      const bars = state.score.bars.map((b) => (b.timeSig ? b : resizeBarForMeter(b, sig)));
      const nextScore: Score = { ...state.score, timeSig: sig, bars };
      const extra: Partial<AppState> = {};
      if (state.selected) {
        const slotCount = slotCountFor(bars[state.selected.bar]?.timeSig ?? sig);
        if (state.selected.slot >= slotCount) extra.selected = { ...state.selected, slot: slotCount - 1 };
      }
      extra.editing = false;
      extra.draft = '';
      set(pushHistory(state, nextScore, extra));
    },
    addBars: (count) => get().setBarCount(get().score.bars.length + count),
    setBarCount: (count) => {
      const state = get();
      const n = Math.max(1, Math.min(MAX_BARS, Math.floor(count)));
      if (!Number.isFinite(n) || n === state.score.bars.length) return;
      let bars = state.score.bars.slice();
      if (n < bars.length) bars = bars.slice(0, n);
      else {
        const sig = state.score.timeSig;
        while (bars.length < n) bars.push(createBar(ensureCellsLength([], sig)));
      }
      const nextScore = { ...state.score, bars };
      const extra: Partial<AppState> = { practice: clampPractice(state.practice, n) };
      if (state.selected && state.selected.bar >= n) {
        extra.selected = { bar: n - 1, slot: Math.min(state.selected.slot, slotCountFor(bars[n - 1].timeSig ?? state.score.timeSig) - 1) };
      }
      if (state.barRange) {
        const start = Math.min(state.barRange.start, n - 1);
        extra.barRange = { start, end: Math.min(state.barRange.end, n - 1) };
      }
      set({ ...pushHistory(state, nextScore, extra), editing: false, draft: '' });
    },
    insertBarAfter: (barIndex) => {
      const state = get();
      if (state.score.bars.length >= MAX_BARS) {
        notify(`已达到 ${MAX_BARS} 小节上限`, 'error');
        return;
      }
      const bars = state.score.bars.slice();
      const at = Math.max(0, Math.min(bars.length, barIndex + 1));
      bars.splice(at, 0, createBar(ensureCellsLength([], state.score.timeSig)));
      const nextScore = { ...state.score, bars };
      set(pushHistory(state, nextScore, { practice: clampPractice(state.practice, bars.length) }));
      notify(`已插入 1 小节（第 ${at + 1} 小节）`, 'success');
    },
    deleteBar: (barIndex) => {
      const state = get();
      if (barIndex < 0 || barIndex >= state.score.bars.length) return;
      if (state.score.bars.length <= 1) {
        notify('至少保留 1 小节', 'error');
        return;
      }
      const bars = state.score.bars.filter((_, i) => i !== barIndex);
      const nextScore = { ...state.score, bars };
      const extra: Partial<AppState> = {
        practice: clampPractice(state.practice, bars.length),
        editing: false,
        draft: '',
        barRange: null,
      };
      if (state.selected) {
        const b = Math.min(state.selected.bar, bars.length - 1);
        extra.selected = { bar: b, slot: Math.min(state.selected.slot, slotCountFor(bars[b].timeSig ?? nextScore.timeSig) - 1) };
      }
      set(pushHistory(state, nextScore, extra));
      notify(`已删除第 ${barIndex + 1} 小节`, 'success');
    },
    setBarTimeSig: (barIndex, sig) =>
      withBar(
        barIndex,
        (bar) => {
          const effective = sig ?? get().score.timeSig;
          const resized = resizeBarForMeter(bar, effective);
          const next: Bar = { ...resized };
          if (sig) next.timeSig = sig;
          else delete next.timeSig;
          return next;
        },
        (() => {
          const s = get();
          const sig2 = sig ?? s.score.timeSig;
          const extra: Partial<AppState> = { editing: false, draft: '' };
          if (s.selected && s.selected.bar === barIndex) {
            extra.selected = { bar: barIndex, slot: Math.min(s.selected.slot, slotCountFor(sig2) - 1) };
          }
          return extra;
        })(),
      ),
    setBarSection: (barIndex, section) =>
      withBar(barIndex, (bar) => {
        const next = { ...bar };
        const trimmed = section.trim().slice(0, 24);
        if (trimmed) next.section = trimmed;
        else delete next.section;
        return next;
      }),
    toggleRepeatStart: (barIndex) =>
      withBar(barIndex, (bar) => {
        const next = { ...bar };
        if (bar.repeatStart) delete next.repeatStart;
        else next.repeatStart = true;
        return next;
      }),
    toggleRepeatEnd: (barIndex) =>
      withBar(barIndex, (bar) => {
        const next = { ...bar };
        if (bar.repeatEnd) delete next.repeatEnd;
        else next.repeatEnd = true;
        return next;
      }),
    setEnding: (barIndex, ending) =>
      withBar(barIndex, (bar) => {
        const next = { ...bar };
        if (ending === 0) delete next.ending;
        else next.ending = ending;
        return next;
      }),
    setBarline: (barIndex, barline) =>
      withBar(barIndex, (bar) => {
        const next = { ...bar };
        if (barline === 'single') delete next.barline;
        else next.barline = barline;
        return next;
      }),
    cycleBarline: (barIndex) => {
      const bar = get().score.bars[barIndex];
      if (!bar) return;
      const current = bar.barline ?? 'single';
      const next = current === 'single' ? 'double' : current === 'double' ? 'final' : 'single';
      get().setBarline(barIndex, next);
    },
    clearBarDecorations: (barIndex) =>
      withBar(barIndex, (bar) => ({ id: bar.id, cells: bar.cells, ...(bar.timeSig ? { timeSig: bar.timeSig } : {}), ...(bar.scopes ? { scopes: bar.scopes } : {}) })),
    updateBar: (barIndex, updater, extra) => {
      withBar(barIndex, updater, extra);
    },
    setCell: (barIndex, slotIndex, originalText) => {
      const state = get();
      const applied = applyCellToScore(state.score, barIndex, slotIndex, originalText);
      if (applied.changed) set(pushHistory(state, applied.score));
    },
    selectBarRange: (barIndex) => {
      const state = get();
      const n = state.score.bars.length;
      const b = Math.max(0, Math.min(n - 1, barIndex));
      const anchor = state.selected?.bar ?? state.barRange?.start ?? b;
      const start = Math.min(anchor, b);
      const end = Math.max(anchor, b);
      set({ barRange: { start, end }, editing: false, draft: '' });
    },

    // ── Cell editing ───────────────────────────────────────────────────────
    selectCell: (barIndex, slotIndex, opts) => {
      const state = get();
      const targetBarRaw = state.score.bars[barIndex] ? barIndex : null;
      if (targetBarRaw === null) return false;
      const sig = state.score.bars[targetBarRaw].timeSig ?? state.score.timeSig;
      const targetSlot = Math.max(0, Math.min(slotCountFor(sig) - 1, Math.floor(slotIndex)));
      const same = state.selected?.bar === targetBarRaw && state.selected?.slot === targetSlot;
      if (same) {
        if (opts?.initialDraft !== undefined) {
          set({ editing: true, draft: opts.initialDraft, barRange: null, selectAllOnOpen: false });
          return true;
        }
        if (opts?.editing === false) {
          return get().finishEdit();
        }
        if (!state.editing) {
          set({
            editing: true,
            draft: displayCell(state.score, state.keyOffset, state.view, targetBarRaw, targetSlot),
            barRange: null,
            selectAllOnOpen: true,
          });
        }
        return true;
      }
      if (state.editing && state.selected && !commitDraft()) return false;
      openEditorAt(targetBarRaw, targetSlot, opts?.initialDraft, opts?.initialDraft === undefined);
      if (opts?.editing === false) set({ editing: false, draft: '', selectAllOnOpen: false });
      return true;
    },
    setDraft: (draft) => set({ draft, editing: true }),
    commitEdit: () => commitDraft(),
    finishEdit: () => {
      if (!commitDraft()) return false;
      set({ editing: false, draft: '' });
      return true;
    },
    blurEditing: () => {
      const state = get();
      if (!state.editing) return;
      if (!state.selected) {
        set({ editing: false, draft: '' });
        return;
      }
      const res = draftToOriginal(state.draft, state);
      if (!res.ok) {
        if (state.draft.trim()) notify(`和弦 "${state.draft.trim()}" 无效，已还原为原值`, 'error');
        set({ editing: false, draft: '' });
        return;
      }
      const applied = applyCellToScore(state.score, state.selected.bar, state.selected.slot, res.original);
      if (applied.changed) set(pushHistory(state, applied.score, { editing: false, draft: '' }));
      else set({ editing: false, draft: '' });
    },
    cancelEdit: () => set({ editing: false, draft: '', selected: null, barRange: null }),
    nextSlot: () => {
      if (get().editing && !commitDraft()) return false;
      return navigateSlotInternal(1, true, set, get, notify);
    },
    prevSlot: () => {
      if (get().editing && !commitDraft()) return false;
      return navigateSlotInternal(-1, false, set, get, notify);
    },
    moveSlot: (delta) => {
      if (!delta) return true;
      if (get().editing && !commitDraft()) return false;
      const dir = delta > 0 ? 1 : -1;
      let remaining = Math.abs(Math.round(delta));
      let ok = true;
      while (remaining > 0 && ok) {
        ok = navigateSlotInternal(dir, dir > 0, set, get, notify);
        remaining -= 1;
      }
      return ok;
    },
    moveBar: (delta, autoAppend = false) => {
      if (!delta) return true;
      if (get().editing && !commitDraft()) return false;
      return navigateBarInternal(Math.round(delta), autoAppend, set, get, notify);
    },
    beginTyping: (char) => {
      const state = get();
      if (state.editing) return;
      let pos = state.selected ?? { bar: 0, slot: 0 };
      if (!state.score.bars[pos.bar]) pos = { bar: 0, slot: 0 };
      const sig = state.score.bars[pos.bar].timeSig ?? state.score.timeSig;
      pos = { bar: pos.bar, slot: Math.min(pos.slot, slotCountFor(sig) - 1) };
      set({ selected: pos, editing: true, draft: char, barRange: null, selectAllOnOpen: false });
    },
    startEditExisting: () => {
      const state = get();
      if (state.editing) return;
      const pos = state.selected ?? { bar: 0, slot: 0 };
      if (!state.score.bars[pos.bar]) return;
      openEditorAt(pos.bar, pos.slot, undefined, true);
    },
    cyclePush: () => {
      let state = get();
      if (!state.editing) {
        if (state.selected) {
          openEditorAt(state.selected.bar, state.selected.slot, undefined, false);
        } else if (!state.selectCell(0, 0, { initialDraft: '' })) {
          return;
        }
        state = get();
      }
      const raw = state.draft.trim();
      const m = /^(\^{0,2})([\s\S]*)$/.exec(raw);
      const count = m ? m[1].length : 0;
      const rest = m ? m[2] : raw;
      const next = count === 0 ? 1 : count === 1 ? 2 : 0;
      set({ draft: `${'^'.repeat(next)}${rest}`, editing: true });
    },
    keypadToken: (token) => {
      let state = get();
      if (!state.selected) {
        const pos = { bar: 0, slot: 0 };
        set({ selected: pos, editing: true, draft: '', barRange: null });
        state = get();
      }
      if (!state.editing) {
        openEditorAt(state.selected!.bar, state.selected!.slot, undefined, false);
        state = get();
      }
      let d = state.draft;
      const isRootLetter = /^[A-G]$/.test(token);
      const isAccidental = token === 'b' || token === '#';
      if (token === '⌫') {
        d = Array.from(d).slice(0, -1).join('');
      } else if (token === 'N.C.' || token === '%') {
        d = token;
      } else if (isRootLetter && !d.endsWith('/')) {
        const m = /^(\^{0,2})(?:[A-Ga-g](?:[#b♯♭])?)?([\s\S]*)$/.exec(d.trim());
        if (m) d = `${m[1]}${token}${m[2]}`;
        else d = `${d}${token}`;
      } else if (isAccidental) {
        // Replace an accidental already attached to the root (e.g. D♭ → D♯).
        const m = /^(\^{0,2}[A-Ga-g])[#b♯♭]?([\s\S]*)$/.exec(d.trim());
        if (m) d = `${m[1]}${token}${m[2]}`;
        else d = `${d}${token === 'b' ? 'b' : '#'}`;
      } else {
        d = `${d}${token}`;
      }
      // Normalize unicode accidentals to ASCII as the user builds the chord.
      d = d.replace(/♭/g, 'b').replace(/♯/g, '#');
      set({ draft: d, editing: true });
    },
    clearSelection: () => {
      const state = get();
      if (state.editing) get().blurEditing();
      set({ selected: null, editing: false, draft: '', barRange: null });
    },
    clearSelectedCell: () => {
      const state = get();
      if (!state.selected) return;
      const { bar, slot } = state.selected;
      const applied = applyCellToScore(state.score, bar, slot, '');
      if (applied.changed) set(pushHistory(state, applied.score, { editing: false, draft: '' }));
    },
    copyBars: () => {
      const state = get();
      const start = state.barRange?.start ?? state.selected?.bar ?? 0;
      const end = state.barRange?.end ?? start;
      const copied = cloneBars(state.score.bars.slice(start, end + 1));
      set({ copiedBars: copied });
      notify(`已复制 ${copied.length} 小节（Ctrl+V 粘贴）`, 'success');
      try {
        const text = copied.map((b) => `| ${b.cells.map((c) => c || '%').join(' ')} |`).join('\n');
        void navigator.clipboard?.writeText(text).catch(() => undefined);
      } catch {
        // Clipboard API may be unavailable on http/file contexts; internal clipboard still works.
      }
      return copied.length;
    },
    pasteBars: () => {
      let state = get();
      if (!state.copiedBars || state.copiedBars.length === 0) {
        notify('剪贴板为空：先选中一个/多个小节按 Ctrl+C', 'info');
        return false;
      }
      if (state.editing && !commitDraft()) return false;
      state = get();
      const start = Math.max(0, Math.min(state.score.bars.length - 1, state.barRange?.start ?? state.selected?.bar ?? 0));
      const bars = state.score.bars.slice();
      const copies = cloneBars(state.copiedBars ?? []);
      let pasted = 0;
      for (let i = 0; i < copies.length; i += 1) {
        const target = start + i;
        if (target >= bars.length) {
          if (bars.length >= MAX_BARS) break;
          bars.push({ ...copies[i], id: makeId('bar') });
        } else {
          bars[target] = { ...copies[i], id: makeId('bar') };
        }
        pasted += 1;
      }
      if (pasted === 0) return false;
      const end = start + pasted - 1;
      const nextScore = { ...state.score, bars };
      const slot = Math.min(state.selected?.slot ?? 0, slotCountFor(bars[start].timeSig ?? nextScore.timeSig) - 1);
      set({
        ...pushHistory(state, nextScore),
        barRange: { start, end },
        selected: { bar: start, slot },
        editing: false,
        draft: '',
        practice: clampPractice(state.practice, bars.length),
      });
      notify(`已粘贴 ${pasted} 小节到第 ${start + 1} 小节起`, 'success');
      return true;
    },
    undo: () => {
      const state = get();
      if (state.past.length === 0) {
        notify('没有可撤销的操作', 'info');
        return;
      }
      const prev = state.past[state.past.length - 1];
      const future = [...state.future, state.score];
      if (future.length > MAX_HISTORY) future.shift();
      const restored: Score = { ...cloneScore(prev), bpm: state.score.bpm, styleId: state.score.styleId };
      const sel = state.selected && restored.bars[state.selected.bar] ? state.selected : null;
      set({
        score: restored,
        past: state.past.slice(0, -1),
        future,
        selected: sel,
        editing: false,
        draft: '',
        barRange: null,
        practice: clampPractice(state.practice, restored.bars.length),
      });
    },
    redo: () => {
      const state = get();
      if (state.future.length === 0) {
        notify('没有可重做的操作', 'info');
        return;
      }
      const next = state.future[state.future.length - 1];
      const past = [...state.past, state.score];
      if (past.length > MAX_HISTORY) past.shift();
      const restored: Score = { ...cloneScore(next), bpm: state.score.bpm, styleId: state.score.styleId };
      const sel = state.selected && restored.bars[state.selected.bar] ? state.selected : null;
      set({
        score: restored,
        past,
        future: state.future.slice(0, -1),
        selected: sel,
        editing: false,
        draft: '',
        barRange: null,
        practice: clampPractice(state.practice, restored.bars.length),
      });
    },

    loadDocument: (input, opts) => {
      const sanitized = sanitizeLoadedScore(input);
      if (!sanitized) {
        notify('曲谱数据无效，无法载入', 'error');
        return;
      }
      const meta = getStyleMeta(sanitized.styleId);
      set((s) => ({
        score: sanitized,
        past: [],
        future: [],
        selected: null,
        editing: false,
        draft: '',
        barRange: null,
        keyOffset: 0,
        view: { ...s.view, instrument: 'concert', capo: 0 },
        swing: meta.swing,
        pushScope: 'all',
        barLength: 1,
        loopCount: 1,
        practice: { abEnabled: false, aBar: 1, bBar: Math.min(4, sanitized.bars.length), speedUpEnabled: false, speedUpStep: 2 },
        mixer: opts?.mixer ? sanitizeMixer(opts.mixer, sanitized.styleId) : createDefaultMixer(sanitized.styleId),
        modal: null,
        keypadOpen: s.keypadOpen && typeof window !== 'undefined' && window.innerWidth < 768,
        toast: opts?.toast ? { id: Date.now() + Math.random(), message: opts.toast, kind: 'success' } : s.toast,
      }));
    },
    newBlankScore: () => {
      const score = createEmptyScore(32, { title: 'Untitled', styleId: 'medium-swing', bpm: 120 });
      get().loadDocument(score, { toast: '已新建 32 小节空白曲谱' });
    },
  };
});

/** Shared navigation helpers (kept outside the store object to keep actions readable). */
type SetFn = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type GetFn = () => AppState;

function navigateSlotInternal(direction: 1 | -1, autoAppend: boolean, set: SetFn, get: GetFn, notify: AppState['notify']): boolean {
  let state = get();
  if (!state.selected) {
    const sig = state.score.bars[0].timeSig ?? state.score.timeSig;
    const slot = direction > 0 ? 0 : slotCountFor(sig) - 1;
    set({
      selected: { bar: 0, slot },
      editing: true,
      draft: displayCell(state.score, state.keyOffset, state.view, 0, slot),
      barRange: null,
    });
    return true;
  }
  let { bar, slot } = state.selected;
  const barSig = () => state.score.bars[bar].timeSig ?? state.score.timeSig;
  if (direction > 0) {
    slot += 1;
    if (slot >= slotCountFor(barSig())) {
      bar += 1;
      slot = 0;
      if (bar >= state.score.bars.length) {
        if (!autoAppend) return false;
        if (state.score.bars.length >= MAX_BARS) {
          notify(`已达到 ${MAX_BARS} 小节上限`, 'error');
          return false;
        }
        const newBar = createBar(ensureCellsLength([], state.score.timeSig));
        const nextScore = { ...state.score, bars: [...state.score.bars, newBar] };
        set(pushHistory(state, nextScore));
        state = get();
      }
    }
  } else {
    slot -= 1;
    if (slot < 0) {
      bar -= 1;
      if (bar < 0) return false;
      slot = slotCountFor(state.score.bars[bar].timeSig ?? state.score.timeSig) - 1;
    }
  }
  set({
    selected: { bar, slot },
    editing: true,
    draft: displayCell(state.score, state.keyOffset, state.view, bar, slot),
    barRange: null,
    selectAllOnOpen: true,
  });
  return true;
}

function navigateBarInternal(direction: number, autoAppend: boolean, set: SetFn, get: GetFn, notify: AppState['notify']): boolean {
  let state = get();
  if (!state.selected) {
    set({
      selected: { bar: 0, slot: 0 },
      editing: true,
      draft: displayCell(state.score, state.keyOffset, state.view, 0, 0),
      barRange: null,
    });
    return true;
  }
  const cur = state.selected;
  let bar = cur.bar + direction;
  if (bar < 0) return false;
  if (bar >= state.score.bars.length) {
    if (!autoAppend) bar = state.score.bars.length - 1;
    else {
      const extraBars = bar - state.score.bars.length + 1;
      if (state.score.bars.length + extraBars > MAX_BARS) {
        notify(`已达到 ${MAX_BARS} 小节上限`, 'error');
        return false;
      }
      const sig = state.score.timeSig;
      const added = Array.from({ length: extraBars }, () => createBar(ensureCellsLength([], sig)));
      const nextScore = { ...state.score, bars: [...state.score.bars, ...added] };
      set(pushHistory(state, nextScore));
      state = get();
    }
  }
  const count = slotCountFor(state.score.bars[bar].timeSig ?? state.score.timeSig);
  const slot = Math.min(cur.slot, count - 1);
  set({
    selected: { bar, slot },
    editing: true,
    draft: displayCell(state.score, state.keyOffset, state.view, bar, slot),
    barRange: null,
    selectAllOnOpen: true,
  });
  return true;
}

/** Convenience selector: index into stored bars for a given tick (bar index is passed in). */
export function selectedBar(state: Pick<AppState, 'score' | 'selected'>): number {
  return state.selected?.bar ?? 0;
}

export function clampBarIndex(barIndex: number, score: Score): number {
  return Math.max(0, Math.min(score.bars.length - 1, Math.floor(barIndex) || 0));
}

export { STORAGE_KEY, displayCell };
export type { ParsedChord };
export { transposeKey };
