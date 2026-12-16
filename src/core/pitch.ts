/** Pitch-class utilities and key-aware enharmonic spelling. */

export type Mode = 'major' | 'minor';
export type AccidentalPreference = 'auto' | 'sharp' | 'flat';

export interface KeySignature {
  tonic: number; // 0..11 pitch class
  mode: Mode;
}

export const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
export const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;
/** C major / A minor: the most idiomatic everyday mix without E# / Cb / Fb. */
export const NEUTRAL_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;
export const MAJOR_KEY_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;
export const MINOR_KEY_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'] as const;

export const mod = (n: number, m = 12): number => ((n % m) + m) % m;
export const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

/** Chord-quality layout of the twelve major keys. -5 = five flats, +6 = six sharps. */
const MAJOR_SIGNATURE: Record<number, number> = {
  0: 0, 1: -5, 2: 2, 3: -3, 4: 4, 5: -1, 6: 6, 7: 1, 8: -4, 9: 3, 10: -2, 11: 5,
};

/** Number of sharps (+) / flats (-) in a key signature. */
export function keySignatureAccidentals(tonic: number, mode: Mode = 'major'): number {
  const t = mod(tonic);
  if (mode === 'major') return MAJOR_SIGNATURE[t];
  if (t === 3) return -6; // Eb minor (six flats) is preferred over D# minor
  const relMajor = mod(t + 3);
  return MAJOR_SIGNATURE[relMajor];
}

/** Whether a key prefers flat spelling. C major / A minor are neutral. */
export function isFlatKey(tonic: number, mode: Mode = 'major'): boolean {
  const t = mod(tonic);
  if (mode === 'major') return [5, 10, 3, 8, 1].includes(t);
  return [0, 2, 3, 5, 7, 10].includes(t);
}

/** Whether a key prefers sharp spelling. C major / A minor are neutral. */
export function isSharpKey(tonic: number, mode: Mode = 'major'): boolean {
  const t = mod(tonic);
  if (mode === 'major') return [7, 2, 9, 4, 11, 6].includes(t);
  return [1, 4, 6, 8, 11].includes(t);
}

/**
 * Spell a pitch class. Never emits E#, B#, Cb or Fb: those pitch classes are
 * always rendered as their natural/idiomatic equivalents (F, C, B, E).
 */
export function spellPitchClass(
  pc: number,
  key?: KeySignature,
  preference: AccidentalPreference = 'auto',
): string {
  const p = mod(pc);
  if (preference === 'sharp') return SHARP_NAMES[p];
  if (preference === 'flat') return FLAT_NAMES[p];
  if (!key) return NEUTRAL_NAMES[p];
  if (isFlatKey(key.tonic, key.mode)) return FLAT_NAMES[p];
  if (isSharpKey(key.tonic, key.mode)) return SHARP_NAMES[p];
  return NEUTRAL_NAMES[p];
}

/** Canonical key name for UI capsules and metadata. */
export function keyName(tonic: number, mode: Mode = 'major', preference: AccidentalPreference = 'auto'): string {
  const t = mod(tonic);
  if (preference === 'sharp') return `${SHARP_NAMES[t]}${mode === 'minor' ? 'm' : ''}`;
  if (preference === 'flat') return `${FLAT_NAMES[t]}${mode === 'minor' ? 'm' : ''}`;
  const base = mode === 'minor' ? MINOR_KEY_NAMES[t] : MAJOR_KEY_NAMES[t];
  return `${base}${mode === 'minor' ? 'm' : ''}`;
}

/** All twelve selectable keys in the quick-transpose disc. */
export function allKeys(mode: Mode = 'major', preference: AccidentalPreference = 'auto'): Array<{ tonic: number; name: string }> {
  return Array.from({ length: 12 }, (_, tonic) => ({ tonic, name: keyName(tonic, mode, preference) }));
}

/** Relative major/minor helper (used for scale hints). */
export function relativeKey(key: KeySignature): KeySignature {
  return key.mode === 'major'
    ? { tonic: mod(key.tonic + 9), mode: 'minor' }
    : { tonic: mod(key.tonic + 3), mode: 'major' };
}

export function keyLabel(key: KeySignature, preference: AccidentalPreference = 'auto'): string {
  return keyName(key.tonic, key.mode, preference);
}
