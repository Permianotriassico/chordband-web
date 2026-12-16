import { describe, expect, it } from 'vitest';
import { getHarmonyHint } from '../src/core/harmonyHint';
import { keyName } from '../src/core/pitch';
import { transposeKey } from '../src/core/transposer';

const C = { tonic: 0, mode: 'major' as const };

describe('harmony hint (chord tones + improvising scale)', () => {
  it('lists chord tones and Ionian for a plain major chord', () => {
    const h = getHarmonyHint('Cmaj7', C)!;
    expect(h.symbol).toBe('Cmaj7');
    expect(h.tones).toEqual(['C', 'E', 'G', 'B']);
    expect(h.scaleName).toBe('Ionian (Major)');
    expect(h.scaleNotes).toEqual(['C', 'D', 'E', 'F', 'G', 'A', 'B']);
  });

  it('suggests Dorian for minor seventh, Mixolydian for dominant, Altered for 7alt', () => {
    expect(getHarmonyHint('Dm7', C)!.scaleName).toBe('Dorian');
    expect(getHarmonyHint('Dm7', C)!.tones).toEqual(['D', 'F', 'A', 'C']);
    const g7 = getHarmonyHint('G7', C)!;
    expect(g7.scaleName).toBe('Mixolydian');
    expect(g7.tones).toEqual(['G', 'B', 'D', 'F']);
    expect(getHarmonyHint('G7alt', C)!.scaleName).toBe('Altered (Super Locrian)');
    expect(getHarmonyHint('G7b9', C)!.scaleName).toBe('Half-Whole Diminished');
    expect(getHarmonyHint('Cmaj7#11', C)!.scaleName).toBe('Lydian');
    expect(getHarmonyHint('Bm7b5', C)!.scaleName).toBe('Locrian');
    expect(getHarmonyHint('Bdim7', C)!.scaleName).toBe('Whole-Half Diminished');
    expect(getHarmonyHint('CmMaj7', C)!.scaleName).toBe('Melodic Minor');
  });

  it('handles modifiers, slash chords, N.C., repetitions and invalid input', () => {
    const slash = getHarmonyHint('^D/G..', C)!;
    expect(slash.symbol).toBe('D/G');
    expect(slash.tones).toEqual(['D', 'F#', 'A']);
    expect(getHarmonyHint('N.C.', C)).toBeNull();
    expect(getHarmonyHint('%', C)).toBeNull();
    expect(getHarmonyHint('', C)).toBeNull();
    expect(getHarmonyHint('Hxyz', C)).toBeNull();
    expect(getHarmonyHint('C.', C)!.symbol).toBe('C'); // rest modifier does not hide the chord tones
  });

  it('uses the sounding key for enharmonic spelling and transposition helpers agree', () => {
    const flatKey = transposeKey(C, 3); // Eb major
    expect(keyName(flatKey.tonic, flatKey.mode)).toBe('Eb');
    const h = getHarmonyHint('Bbmaj7', flatKey)!;
    expect(h.tones).toEqual(['Bb', 'D', 'F', 'A']);
    expect(h.scaleName).toBe('Ionian (Major)');
    const sharp = getHarmonyHint('Dmaj7', flatKey, 'sharp')!;
    expect(sharp.tones).toEqual(['D', 'F#', 'A', 'C#']);
  });
});
