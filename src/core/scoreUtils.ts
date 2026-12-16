/** Score cloning, validation and normalization helpers shared by storage, imports and share links. */
import type { KeySignature, Mode } from './pitch';
import { mod } from './pitch';
import {
  type Bar,
  type PushScope,
  type Score,
  type TimeSignature,
  clampBpm,
  ensureCellsLength,
  ensureScopesLength,
  isTimeSignature,
  makeId,
  slotCountFor,
} from './types';

export const MAX_HISTORY = 80;

export function cloneBar(bar: Bar): Bar {
  return {
    ...bar,
    cells: [...bar.cells],
    scopes: bar.scopes ? [...bar.scopes] : undefined,
  };
}

export function cloneBars(bars: readonly Bar[]): Bar[] {
  return bars.map(cloneBar);
}

export function cloneScore(score: Score): Score {
  return {
    ...score,
    key: { ...score.key },
    bars: cloneBars(score.bars),
  };
}

export function createBar(cells: string[] = [], sig?: TimeSignature): Bar {
  return { id: makeId('bar'), cells: sig ? ensureCellsLength(cells, sig) : [...cells] };
}

export function createEmptyScore(barCount = 16, overrides: Partial<Score> = {}): Score {
  const timeSig = overrides.timeSig ?? '4/4';
  const count = Math.max(1, Math.min(512, Math.floor(barCount)));
  const bars: Bar[] = Array.from({ length: count }, () => ({
    id: makeId('bar'),
    cells: ensureCellsLength([], timeSig),
  }));
  const base: Score = {
    version: 1,
    title: 'Untitled',
    composer: '',
    key: { tonic: 0, mode: 'major' },
    bpm: 100,
    styleId: 'medium-swing',
    timeSig,
    bars,
    formNote: '',
    ...overrides,
  };
  return {
    ...base,
    key: overrides.key ? { ...overrides.key } : { tonic: 0, mode: 'major' },
    bars: overrides.bars ? cloneBars(overrides.bars) : bars,
  };
}

const VALID_SCOPES: readonly PushScope[] = ['all', 'rhythm', 'harmony'];

function sanitizeScopes(input: unknown, sig: TimeSignature): (PushScope | undefined)[] | undefined {
  if (!Array.isArray(input)) return undefined;
  const n = slotCountFor(sig);
  const out: (PushScope | undefined)[] = [];
  for (let i = 0; i < n; i += 1) {
    const v = input[i];
    out.push(typeof v === 'string' && (VALID_SCOPES as readonly string[]).includes(v) ? (v as PushScope) : undefined);
  }
  return out;
}

/**
 * Best-effort normalization of untrusted score JSON (localStorage, URL hash, imported files).
 * Returns null only when the input is not an object with a bars array.
 */
export function sanitizeScore(raw: unknown): Score | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.bars)) return null;

  const globalSig: TimeSignature = isTimeSignature(obj.timeSig) ? obj.timeSig : '4/4';
  const rawKey = obj.key && typeof obj.key === 'object' ? (obj.key as Record<string, unknown>) : null;
  const tonicRaw = rawKey && typeof rawKey.tonic === 'number' && Number.isFinite(rawKey.tonic) ? Math.round(rawKey.tonic) : 0;
  const modeRaw = rawKey?.mode === 'minor' ? 'minor' : 'major';
  const key: KeySignature = { tonic: mod(tonicRaw), mode: modeRaw as Mode };

  const rawBars = obj.bars.slice(0, 512);
  const seenIds = new Set<string>();
  const bars: Bar[] = rawBars.map((entry) => {
    const b = entry && typeof entry === 'object' ? (entry as Record<string, unknown>) : {};
    const timeSig = isTimeSignature(b.timeSig) ? b.timeSig : undefined;
    const sig = timeSig ?? globalSig;
    const rawCells = Array.isArray(b.cells) ? b.cells.map((c) => (typeof c === 'string' ? c.trim() : '')) : [];
    const cells = ensureCellsLength(rawCells, sig);
    const scopes = sanitizeScopes(b.scopes, sig);

    let id = typeof b.id === 'string' && b.id ? b.id : makeId('bar');
    if (seenIds.has(id)) id = makeId('bar');
    seenIds.add(id);

    const section = typeof b.section === 'string' ? b.section.trim().slice(0, 24) : '';
    const bar: Bar = {
      id,
      cells,
      ...(timeSig ? { timeSig } : {}),
      ...(scopes ? { scopes } : {}),
      ...(b.repeatStart ? { repeatStart: true } : {}),
      ...(b.repeatEnd ? { repeatEnd: true } : {}),
      ...(b.ending === 1 || b.ending === 2 ? { ending: b.ending as 1 | 2 } : {}),
      ...(b.barline === 'double' || b.barline === 'final' ? { barline: b.barline } : {}),
      ...(section ? { section } : {}),
    };
    return bar;
  });

  if (bars.length === 0) {
    bars.push({ id: makeId('bar'), cells: ensureCellsLength([], globalSig) });
  }

  return {
    version: 1,
    title: typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim().slice(0, 120) : 'Untitled',
    composer: typeof obj.composer === 'string' ? obj.composer.trim().slice(0, 120) : '',
    key,
    bpm: clampBpm(typeof obj.bpm === 'number' ? obj.bpm : 100),
    styleId: typeof obj.styleId === 'string' && obj.styleId ? obj.styleId : 'medium-swing',
    timeSig: globalSig,
    bars,
    formNote: typeof obj.formNote === 'string' ? obj.formNote.slice(0, 300) : '',
  };
}

/** Resize a bar's cells/scopes after its meter changes, keeping the destination content where possible. */
export function resizeBarForMeter(bar: Bar, sig: TimeSignature): Bar {
  return {
    ...bar,
    cells: ensureCellsLength(bar.cells, sig),
    scopes: bar.scopes ? ensureScopesLength(bar.scopes, sig) : undefined,
  };
}

/** Deep value equality via JSON (scores are plain JSON data). */
export function scoresEqual(a: Score, b: Score): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}
