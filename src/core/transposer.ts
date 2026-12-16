/**
 * Lossless 12-semitone transposition, smart enharmonic spelling and
 * transposing-instrument / guitar-capo display views.
 *
 * Scores are always stored in their ORIGINAL written key. Changing the key
 * capsule only changes a display/playback offset, so transposition is instant
 * and reversible (including mid-playback).
 */
import {
  type AccidentalPreference,
  type KeySignature,
  type Mode,
  clamp,
  keyName,
  mod,
  spellPitchClass,
} from './pitch';
import {
  type ParsedChord,
  ChordParseError,
  formatChordText,
  parseChord,
  tryParseChord,
} from './chordParser';

export type InstrumentView = 'concert' | 'Bb' | 'Eb' | 'guitar';

export interface DisplayView {
  instrument: InstrumentView;
  /** Capo fret 0..9; only meaningful when instrument === 'guitar'. */
  capo: number;
  /** User override of automatic circle-of-fifths spelling. */
  spelling: AccidentalPreference;
}

export const DEFAULT_VIEW: DisplayView = { instrument: 'concert', capo: 0, spelling: 'auto' };

export const INSTRUMENT_VIEWS: ReadonlyArray<{ id: InstrumentView; label: string; short: string }> = [
  { id: 'concert', label: 'C（实音）', short: 'Concert' },
  { id: 'Bb', label: 'Bb（次中音萨克斯 / 小号）', short: 'Bb 移调' },
  { id: 'Eb', label: 'Eb（中音萨克斯）', short: 'Eb 移调' },
  { id: 'guitar', label: '吉他 Capo 指法', short: 'Capo' },
];

export function clampCapo(capo: number): number {
  return clamp(Math.round(Number.isFinite(capo) ? capo : 0), 0, 9);
}

/**
 * Semitones added to the SOUNDING score to obtain the written page.
 *  - Bb instrument reads a major second higher.
 *  - Eb instrument reads a major sixth higher.
 *  - Guitar capo N: shapes = sounding − N (a capo raises the shapes by N).
 */
export function viewTranspose(view: Pick<DisplayView, 'instrument' | 'capo'>): number {
  switch (view.instrument) {
    case 'Bb':
      return 2;
    case 'Eb':
      return 9;
    case 'guitar': {
      const capo = clampCapo(view.capo);
      return capo === 0 ? 0 : -capo;
    }
    default:
      return 0;
  }
}

export function viewSemitones(view: DisplayView): number {
  return viewTranspose(view);
}

export function normalizeSemitones(semitones: number): number {
  return mod(Math.round(Number.isFinite(semitones) ? semitones : 0), 12);
}

/** Key after adding an arbitrary semitone offset (result tonic normalized 0..11). */
export function transposeKey(key: KeySignature, semitones: number): KeySignature {
  return { tonic: mod(key.tonic + Math.round(semitones)), mode: key.mode };
}

/** Semitone delta that maps `from` to `to` using the nearest path upward (0..11). */
export function deltaToTonic(from: number, to: number): number {
  return mod(to - from);
}

/** Spelled key label, e.g. `Bb` or `F#m`. */
export function displayKeyName(tonic: number, mode: Mode, spelling: AccidentalPreference = 'auto'): string {
  return keyName(tonic, mode, spelling);
}

/**
 * Transpose a parsed chord by `semitones` and respell it for `targetKey`.
 * Slash bass notes are transposed and respelled independently.
 */
export function transposeChord(
  chord: ParsedChord,
  semitones: number,
  targetKey: KeySignature,
  preference: AccidentalPreference = 'auto',
): ParsedChord {
  if (chord.special !== 'none' || chord.root === null) {
    return { ...chord };
  }
  const semi = Math.round(semitones);
  const rootPc = mod(chord.root + semi);
  const rootSpelling = spellPitchClass(rootPc, targetKey, preference);
  let bass: number | null = null;
  let bassSpelling: string | null = null;
  if (chord.bass !== null) {
    bass = mod(chord.bass + semi);
    bassSpelling = spellPitchClass(bass, targetKey, preference);
  }
  const base: ParsedChord = {
    ...chord,
    root: rootPc,
    rootSpelling,
    bass,
    bassSpelling,
    raw: '',
    canonical: '',
  };
  const canonical = formatChordText(base, rootSpelling, bassSpelling ?? undefined);
  return { ...base, canonical, raw: canonical };
}

const displayCache = new Map<string, string>();
const DISPLAY_CACHE_MAX = 8000;

/**
 * Convert a stored/original chord text to the page version sounding at
 * `semitones` above the original key and spelled for the resulting key.
 * Invalid text is returned untouched so half-typed cells never break the grid.
 */
export function displayChordText(
  originalText: string,
  semitones: number,
  originalKey: KeySignature,
  preference: AccidentalPreference = 'auto',
): string {
  const text = originalText.trim();
  if (!text) return '';
  const semi = normalizeSemitones(semitones);
  const key = transposeKey(originalKey, semi);
  const cacheKey = `${text}|${semi}|${key.tonic}|${key.mode}|${preference}`;
  const cached = displayCache.get(cacheKey);
  if (cached !== undefined) return cached;

  const parsed = tryParseChord(text);
  let result: string;
  if (!parsed) {
    result = text;
  } else if (parsed.special !== 'none') {
    result = parsed.special === 'nc' ? `${'^'.repeat(parsed.push)}N.C.${'.'.repeat(parsed.rest)}` : '%';
  } else {
    result = transposeChord(parsed, semi, key, preference).canonical;
  }
  if (displayCache.size >= DISPLAY_CACHE_MAX) displayCache.clear();
  displayCache.set(cacheKey, result);
  return result;
}

/**
 * Inverse of displayChordText for the cell editor: the musician typed a chord
 * as they want it to SOUND/read on the current transposed page, and we store
 * the equivalent chord in the original key.
 */
export function toOriginalChordText(
  displayText: string,
  displaySemitones: number,
  originalKey: KeySignature,
  preference: AccidentalPreference = 'auto',
): string {
  const parsed = parseChord(displayText);
  if (parsed.special !== 'none') return parsed.canonical;
  const semi = normalizeSemitones(displaySemitones);
  const converted = transposeChord(parsed, -semi, originalKey, preference);
  return converted.canonical;
}

/** Convenience: display text for a chord in a specific sounding key offset (no view). */
export function chordAtOffset(text: string, keyOffset: number, originalKey: KeySignature, preference: AccidentalPreference = 'auto'): string {
  return displayChordText(text, keyOffset, originalKey, preference);
}

/** Parse a user-typed chord in the current page context and return canonical display or throw. */
export function normalizeDisplayChordText(displayText: string): string {
  return parseChord(displayText).canonical;
}

/** Split text into bass + upper structure helper for assertions and tests. */
export function describeTransposition(
  text: string,
  semitones: number,
  originalKey: KeySignature,
  preference: AccidentalPreference = 'auto',
): { from: ParsedChord; to: ParsedChord; displayed: string } {
  const from = parseChord(text);
  const key = transposeKey(originalKey, semitones);
  const to = transposeChord(from, semitones, key, preference);
  return { from, to, displayed: to.canonical };
}

export { ChordParseError };
