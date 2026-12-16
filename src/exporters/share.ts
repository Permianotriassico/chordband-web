/**
 * JSON documents + compressed URL-hash sharing.
 *
 * The hash payload is LZ-compressed JSON with short keys and stripped bar IDs
 * (re-created on import), so a 200-bar chart fits comfortably inside a link.
 */
import * as LZString from 'lz-string';
import { DEFAULT_VIEW, clampCapo, normalizeSemitones, viewSemitones, type DisplayView } from '../core/transposer';
import { clamp, mod } from '../core/pitch';
import { createBar, sanitizeScore } from '../core/scoreUtils';
import {
  ensureCellsLength, ensureScopesLength, slotCountFor, type Bar, type BarlineStyle, type PushScope,
  type Score, type TimeSignature, isTimeSignature,
} from '../core/types';
import type { BarLength, LoopCount, MixerState, PracticeSettings, TrackMix } from '../store/useAppStore';
import { createDefaultMixer } from '../store/useAppStore';
import { INSTRUMENTS } from '../audio/instruments';
import { TRACK_IDS } from '../core/types';

export interface SharedDoc {
  v: 1;
  score: Score;
  keyOffset: number;
  view: DisplayView;
  swing: number;
  pushScope: PushScope;
  barLength: BarLength;
  loopCount: LoopCount;
  mixer: MixerState;
  practice: PracticeSettings;
}

export function buildSharedDoc(state: {
  score: Score; keyOffset: number; view: DisplayView; swing: number; pushScope: PushScope;
  barLength: BarLength; loopCount: LoopCount; mixer: MixerState; practice: PracticeSettings;
}): SharedDoc {
  return {
    v: 1,
    score: state.score,
    keyOffset: state.keyOffset,
    view: { ...state.view },
    swing: state.swing,
    pushScope: state.pushScope,
    barLength: state.barLength,
    loopCount: state.loopCount,
    mixer: state.mixer,
    practice: { ...state.practice },
  };
}

function validPushScope(v: unknown): PushScope {
  return v === 'all' || v === 'rhythm' || v === 'harmony' ? v : 'all';
}

function normalizeTrackMix(raw: unknown, fallback: TrackMix): TrackMix {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<TrackMix>;
  // Drums track must stay a drum kit; melodic tracks must stay melodic.
  const candidate = typeof r.instrumentId === 'string' ? r.instrumentId : fallback.instrumentId;
  const inst = INSTRUMENTS.find((i) => i.id === candidate);
  let instrumentId = fallback.instrumentId;
  if (inst) {
    const fallbackInst = INSTRUMENTS.find((i) => i.id === fallback.instrumentId);
    if (!fallbackInst || inst.kind === fallbackInst.kind) instrumentId = inst.id;
  }
  return {
    instrumentId,
    volume: clamp(Number.isFinite(Number(r.volume)) ? Number(r.volume) : fallback.volume, 0, 1.2),
    pan: clamp(Number.isFinite(Number(r.pan)) ? Number(r.pan) : fallback.pan, -1, 1),
    reverb: clamp(Number.isFinite(Number(r.reverb)) ? Number(r.reverb) : fallback.reverb, 0, 1),
    mute: !!r.mute,
    solo: !!r.solo,
  };
}

/** Validate and normalize any decoded document. Throws on invalid score data. */
export function normalizeSharedDoc(raw: unknown): SharedDoc {
  if (!raw || typeof raw !== 'object') throw new Error('无效的曲谱数据');
  const r = raw as Partial<SharedDoc>;
  const score = sanitizeScore(r.score);
  if (!score) throw new Error('曲谱数据结构无效或已损坏');
  const defaults = createDefaultMixer(score.styleId);
  const mixerRaw = (r.mixer && typeof r.mixer === 'object' ? r.mixer : {}) as Partial<MixerState>;
  const mixer = {} as MixerState;
  for (const t of TRACK_IDS) mixer[t] = normalizeTrackMix(mixerRaw[t], defaults[t]);
  const barsLen = Math.max(1, score.bars.length);
  const pRaw = (r.practice && typeof r.practice === 'object' ? r.practice : {}) as Partial<PracticeSettings>;
  const aBar = clamp(Math.round(Number(pRaw.aBar) || 1), 1, barsLen);
  const bBar = clamp(Math.round(Number(pRaw.bBar) || barsLen), 1, barsLen);
  const practice: PracticeSettings = {
    abEnabled: !!pRaw.abEnabled,
    aBar: Math.min(aBar, bBar),
    bBar: Math.max(aBar, bBar),
    speedUpEnabled: !!pRaw.speedUpEnabled,
    speedUpStep: pRaw.speedUpStep === 5 ? 5 : 2,
  };
  const vRaw = (r.view && typeof r.view === 'object' ? r.view : {}) as Partial<DisplayView>;
  const instrument = vRaw.instrument === 'Bb' || vRaw.instrument === 'Eb' || vRaw.instrument === 'guitar' || vRaw.instrument === 'concert'
    ? vRaw.instrument : 'concert';
  const spelling = vRaw.spelling === 'sharp' || vRaw.spelling === 'flat' || vRaw.spelling === 'auto' ? vRaw.spelling : 'auto';
  const view: DisplayView = { instrument, capo: clampCapo(Number(vRaw.capo) || 0), spelling };
  const rawBarLength = Number(r.barLength);
  const barLength: BarLength = rawBarLength === 0.5 ? 0.5 : rawBarLength === 2 ? 2 : 1;
  const loopCount: LoopCount = r.loopCount === 3 || r.loopCount === 'inf' ? r.loopCount : 1;
  return {
    v: 1,
    score,
    keyOffset: normalizeSemitones(Number.isFinite(Number(r.keyOffset)) ? Number(r.keyOffset) : 0),
    view,
    swing: clamp(Number.isFinite(Number(r.swing)) ? Number(r.swing) : 0, 0, 75),
    pushScope: validPushScope(r.pushScope),
    barLength,
    loopCount,
    mixer,
    practice,
  };
}

/** Full-fidelity JSON export. */
export function serializeSharedDoc(doc: SharedDoc): string {
  return JSON.stringify(doc, null, 2);
}

export function parseSharedDocJson(json: string): SharedDoc {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new Error('JSON 解析失败');
  }
  return normalizeSharedDoc(raw);
}

/** Convenience helper for callers that only track a score. */
export function makeSharedDocFromScore(score: Score, overrides: Partial<Omit<SharedDoc, 'v' | 'score'>> = {}): SharedDoc {
  const mixer = overrides.mixer ?? createDefaultMixer(score.styleId);
  return normalizeSharedDoc({
    v: 1, score, keyOffset: overrides.keyOffset ?? 0, view: overrides.view ?? DEFAULT_VIEW,
    swing: overrides.swing ?? 0, pushScope: overrides.pushScope ?? 'all', barLength: overrides.barLength ?? 1,
    loopCount: overrides.loopCount ?? 1, mixer, practice: overrides.practice ?? { abEnabled: false, aBar: 1, bBar: score.bars.length, speedUpEnabled: false, speedUpStep: 2 },
  });
}

// ── Compact URL-hash payload ────────────────────────────────────────────────
interface CompactBar {
  c: string[];
  t?: TimeSignature;
  rs?: 1;
  re?: 1;
  e?: 1 | 2;
  bl?: BarlineStyle;
  sec?: string;
  sc?: (PushScope | null)[];
}

interface CompactScore {
  t: string;
  au: string;
  k: { t: number; m: 'major' | 'minor' };
  b: number;
  st: string;
  ts: TimeSignature;
  f: string;
  bars: CompactBar[];
}

interface CompactPayload {
  v: 1;
  c: CompactScore;
  o: number;
  vw: [string, number, string];
  sw: number;
  ps: PushScope;
  bl: number;
  lc: LoopCount;
  mx: Array<[string, number, number, number, number, number]>;
  pr: [number, number, number, number, number];
}

function compactScore(score: Score): CompactScore {
  return {
    t: score.title, au: score.composer, k: { t: score.key.tonic, m: score.key.mode }, b: score.bpm, st: score.styleId, ts: score.timeSig, f: score.formNote,
    bars: score.bars.map((bar) => {
      const cb: CompactBar = { c: [...bar.cells] };
      if (bar.timeSig) cb.t = bar.timeSig;
      if (bar.repeatStart) cb.rs = 1;
      if (bar.repeatEnd) cb.re = 1;
      if (bar.ending) cb.e = bar.ending;
      if (bar.barline && bar.barline !== 'single') cb.bl = bar.barline;
      if (bar.section) cb.sec = bar.section;
      if (bar.scopes && bar.scopes.some((s) => s !== undefined)) cb.sc = bar.scopes.map((s) => s ?? null);
      return cb;
    }),
  };
}

function expandCompactScore(c: CompactScore): Score {
  if (!c || typeof c !== 'object' || !Array.isArray(c.bars)) throw new Error('压缩曲谱数据无效');
  const timeSig: TimeSignature = isTimeSignature(c.ts) ? c.ts : '4/4';
  const bars: Bar[] = c.bars.map((cb) => {
    const barTs: TimeSignature | undefined = cb.t && isTimeSignature(cb.t) ? cb.t : undefined;
    const effTs = barTs ?? timeSig;
    const slots = slotCountFor(effTs);
    const cells = ensureCellsLength(Array.isArray(cb.c) ? cb.c.map((x) => String(x ?? '')) : [], effTs);
    const bar = createBar(cells);
    if (barTs) bar.timeSig = barTs;
    if (cb.rs) bar.repeatStart = true;
    if (cb.re) bar.repeatEnd = true;
    if (cb.e === 1 || cb.e === 2) bar.ending = cb.e;
    if (cb.bl === 'double' || cb.bl === 'final') bar.barline = cb.bl;
    if (typeof cb.sec === 'string' && cb.sec) bar.section = cb.sec;
    if (Array.isArray(cb.sc)) {
      const scopes = ensureScopesLength(cb.sc.map((v) => (v === 'all' || v === 'rhythm' || v === 'harmony' ? v : undefined)), effTs);
      if (scopes.some((v) => v !== undefined)) bar.scopes = scopes;
    }
    void slots;
    return bar;
  });
  return {
    version: 1,
    title: String(c.t ?? 'Untitled'),
    composer: String(c.au ?? ''),
    key: { tonic: mod(Number(c.k?.t) || 0), mode: c.k?.m === 'minor' ? 'minor' : 'major' },
    bpm: clamp(Number(c.b) || 120, 30, 300),
    styleId: String(c.st ?? 'medium-swing'),
    timeSig,
    formNote: String(c.f ?? ''),
    bars,
  };
}

function packHashPayload(doc: SharedDoc): CompactPayload {
  return {
    v: 1,
    c: compactScore(doc.score),
    o: doc.keyOffset,
    vw: [doc.view.instrument, doc.view.capo, doc.view.spelling],
    sw: doc.swing,
    ps: doc.pushScope,
    bl: doc.barLength,
    lc: doc.loopCount,
    mx: TRACK_IDS.map((t) => {
      const m = doc.mixer[t];
      const idx = Math.max(0, INSTRUMENTS.findIndex((i) => i.id === m.instrumentId));
      return [String(idx), m.volume, m.pan, m.reverb, m.mute ? 1 : 0, m.solo ? 1 : 0] as [string, number, number, number, number, number];
    }),
    pr: [doc.practice.abEnabled ? 1 : 0, doc.practice.aBar, doc.practice.bBar, doc.practice.speedUpEnabled ? 1 : 0, doc.practice.speedUpStep],
  };
}

function unpackHashPayload(p: CompactPayload): SharedDoc {
  const score = expandCompactScore(p.c);
  const defaults = createDefaultMixer(score.styleId);
  const mixer = {} as MixerState;
  TRACK_IDS.forEach((t, i) => {
    const row = Array.isArray(p.mx?.[i]) ? p.mx[i] : null;
    if (!row) { mixer[t] = { ...defaults[t] }; return; }
    const inst = INSTRUMENTS[clamp(Math.round(Number(row[0]) || 0), 0, INSTRUMENTS.length - 1)];
    const fallback = defaults[t];
    const okKind = inst && INSTRUMENTS.find((x) => x.id === fallback.instrumentId)?.kind === inst.kind;
    const track: TrackMix = {
      instrumentId: okKind ? inst.id : fallback.instrumentId,
      volume: Number(row[1]), pan: Number(row[2]), reverb: Number(row[3]), mute: !!row[4], solo: !!row[5],
    };
    mixer[t] = track;
  });
  const pr = Array.isArray(p.pr) ? p.pr : [0, 1, score.bars.length, 0, 2];
  const view: DisplayView = {
    instrument: (p.vw?.[0] === 'Bb' || p.vw?.[0] === 'Eb' || p.vw?.[0] === 'guitar' || p.vw?.[0] === 'concert') ? p.vw[0] : 'concert',
    capo: clampCapo(Number(p.vw?.[1]) || 0),
    spelling: p.vw?.[2] === 'sharp' || p.vw?.[2] === 'flat' ? p.vw[2] : 'auto',
  };
  return normalizeSharedDoc({
    v: 1, score, keyOffset: p.o, view, swing: p.sw, pushScope: p.ps, barLength: p.bl, loopCount: p.lc, mixer,
    practice: { abEnabled: !!pr[0], aBar: pr[1], bBar: pr[2], speedUpEnabled: !!pr[3], speedUpStep: pr[4] === 5 ? 5 : 2 },
  });
}

/** Encode a document into a compressed URI fragment (`#s=…`). */
export function encodeShareHash(doc: SharedDoc): string {
  const json = JSON.stringify(packHashPayload(doc));
  const compressed = LZString.compressToEncodedURIComponent(json);
  return `#s=${compressed}`;
}

/** Decode a hash or full URL. Returns null for malformed / unrelated fragments. */
export function decodeShareHash(hashOrUrl: string): SharedDoc | null {
  if (!hashOrUrl) return null;
  let payload = '';
  const m = /[#&]s=([^&\s]+)/.exec(hashOrUrl);
  if (m) payload = m[1];
  else if (hashOrUrl.startsWith('s=')) payload = hashOrUrl.slice(2);
  else if (hashOrUrl.startsWith('#s=')) payload = hashOrUrl.slice(3);
  if (!payload) return null;
  try {
    const json = LZString.decompressFromEncodedURIComponent(payload);
    if (!json) return null;
    const p = JSON.parse(json) as CompactPayload;
    if (!p || p.v !== 1) return null;
    return unpackHashPayload(p);
  } catch {
    return null;
  }
}

/** Build an absolute share URL from a base URL (existing hash/query preserved except hash). */
export function buildShareUrl(baseHref: string, doc: SharedDoc): string {
  let base = baseHref;
  try {
    const u = new URL(baseHref);
    u.hash = '';
    base = u.toString();
  } catch {
    base = baseHref.split('#')[0];
  }
  return `${base}${encodeShareHash(doc)}`;
}

export function shareHashLength(doc: SharedDoc): number {
  return encodeShareHash(doc).length;
}

/** Display sounding key offset (used in tests for consistency). */
export function soundingOffsetForView(doc: SharedDoc): number {
  return mod(doc.keyOffset + viewSemitones(doc.view));
}
