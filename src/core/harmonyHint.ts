/**
 * Chord tones + recommended improvising scale for the hint strip.
 */
import { getChordIntervals, tryParseChord, type ParsedChord } from './chordParser';
import { mod, spellPitchClass, type AccidentalPreference, type KeySignature } from './pitch';

export interface HarmonyHint {
  /** Chord symbol without push/rest modifiers. */
  symbol: string;
  rootPc: number;
  tones: string[];
  scaleName: string;
  scaleNotes: string[];
}

interface ScaleDef {
  name: string;
  intervals: number[];
}

const SCALES: Record<string, ScaleDef> = {
  ionian: { name: 'Ionian (Major)', intervals: [0, 2, 4, 5, 7, 9, 11] },
  dorian: { name: 'Dorian', intervals: [0, 2, 3, 5, 7, 9, 10] },
  aeolian: { name: 'Aeolian (Natural Minor)', intervals: [0, 2, 3, 5, 7, 8, 10] },
  melodicMinor: { name: 'Melodic Minor', intervals: [0, 2, 3, 5, 7, 9, 11] },
  lydian: { name: 'Lydian', intervals: [0, 2, 4, 6, 7, 9, 11] },
  mixolydian: { name: 'Mixolydian', intervals: [0, 2, 4, 5, 7, 9, 10] },
  lydianDominant: { name: 'Lydian Dominant', intervals: [0, 2, 4, 6, 7, 9, 10] },
  altered: { name: 'Altered (Super Locrian)', intervals: [0, 1, 3, 4, 6, 8, 10] },
  halfWhole: { name: 'Half-Whole Diminished', intervals: [0, 1, 3, 4, 6, 7, 9, 10] },
  wholeHalf: { name: 'Whole-Half Diminished', intervals: [0, 2, 3, 5, 6, 8, 9, 11] },
  locrian: { name: 'Locrian', intervals: [0, 1, 3, 5, 6, 8, 10] },
  wholeTone: { name: 'Whole Tone', intervals: [0, 2, 4, 6, 8, 10] },
  phrygian: { name: 'Phrygian', intervals: [0, 1, 3, 5, 7, 8, 10] },
};

function chooseScale(chord: ParsedChord): ScaleDef {
  const ext = new Set(chord.extensions);
  const alt = new Set(chord.alterations);
  const has = (n: number) => ext.has(n);
  const q = chord.quality;

  if (alt.has('alt')) return SCALES.altered;
  if (q === 'maj') {
    if (!chord.major7th && has(7)) {
      if (alt.has('b9') || alt.has('b13') || alt.has('#9')) return SCALES.halfWhole;
      if (alt.has('#11')) return SCALES.lydianDominant;
      return SCALES.mixolydian;
    }
    if (alt.has('#11')) return SCALES.lydian;
    return SCALES.ionian;
  }
  if (q === 'min') {
    if (chord.major7th) return SCALES.melodicMinor;
    if (has(6) || has(7) || has(9) || has(11) || has(13)) return SCALES.dorian;
    return SCALES.aeolian;
  }
  if (q === 'dim') return has(7) ? SCALES.wholeHalf : SCALES.locrian;
  if (q === 'halfdim') return SCALES.locrian;
  if (q === 'aug') return SCALES.wholeTone;
  if (q === 'sus2' || q === 'sus4') return SCALES.mixolydian;
  if (q === 'power') return SCALES.mixolydian;
  return SCALES.ionian;
}

function stripForHint(text: string): string {
  let s = (text || '').trim();
  if (s.startsWith('^^')) s = s.slice(2);
  else if (s.startsWith('^')) s = s.slice(1);
  if (s.endsWith('...')) s = s.slice(0, -3);
  else if (s.endsWith('..')) s = s.slice(0, -2);
  else if (s.endsWith('.')) s = s.slice(0, -1);
  return s.trim();
}

/** Compute chord tones and a scale suggestion for a displayed (already transposed) chord symbol. */
export function getHarmonyHint(
  displayChordText: string,
  soundingKey: KeySignature,
  preference: AccidentalPreference = 'auto',
): HarmonyHint | null {
  const symbol = stripForHint(displayChordText);
  if (!symbol) return null;
  const chord = tryParseChord(symbol);
  if (!chord || chord.special !== 'none' || chord.root === null) return null;
  const intervals = getChordIntervals(chord);
  if (intervals.length === 0) return null;
  const rootPc = chord.root;
  const tones = intervals.map((iv) => spellPitchClass(mod(rootPc + iv, 12), soundingKey, preference));
  const scale = chooseScale(chord);
  const scaleNotes = scale.intervals.map((iv) => spellPitchClass(mod(rootPc + iv, 12), soundingKey, preference));
  return { symbol, rootPc, tones, scaleName: scale.name, scaleNotes };
}
