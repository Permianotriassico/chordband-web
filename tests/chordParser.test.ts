import { describe, expect, it } from 'vitest';
import {
  ChordParseError,
  formatChordSymbol,
  formatChordText,
  getChordIntervals,
  getChordPitchClasses,
  getBassPitchClass,
  parseChord,
  tryParseChord,
} from '../src/core/chordParser';

describe('chordParser — core triads & sevenths', () => {
  const cases: Array<[string, string, Partial<Record<string, unknown>>]> = [
    ['C', 'C', { quality: 'maj', extensions: [], bass: null }],
    ['G', 'G', { root: 7, quality: 'maj' }],
    ['Bbmaj7', 'Bbmaj7', { root: 10, major7th: true, extensions: [7] }],
    ['A♭maj7', 'Abmaj7', { root: 8, major7th: true }],
    ['F#m7', 'F#m7', { root: 6, quality: 'min', extensions: [7], major7th: false }],
    ['Cm', 'Cm', { quality: 'min', extensions: [] }],
    ['C-', 'Cm', { quality: 'min' }],
    ['Cmin7', 'Cm7', { quality: 'min', extensions: [7] }],
    ['C-7', 'Cm7', { quality: 'min', extensions: [7] }],
    ['C+', 'Caug', { quality: 'aug' }],
    ['Caug', 'Caug', { quality: 'aug' }],
    ['Co', 'Cdim', { quality: 'dim' }],
    ['Cdim', 'Cdim', { quality: 'dim', extensions: [] }],
    ['C°', 'Cdim', { quality: 'dim' }],
    ['C5', 'C5', { quality: 'power', extensions: [] }],
    ['C7', 'C7', { quality: 'maj', extensions: [7], major7th: false }],
    ['Cmaj7', 'Cmaj7', { extensions: [7], major7th: true }],
    ['CM7', 'Cmaj7', { major7th: true }],
    ['CΔ', 'Cmaj7', { extensions: [7], major7th: true }],
    ['CΔ7', 'Cmaj7', { major7th: true }],
    ['Cm7', 'Cm7', { extensions: [7] }],
    ['Cm7b5', 'Cm7b5', { quality: 'halfdim', extensions: [7], alterations: [] }],
    ['Cø', 'Cm7b5', { quality: 'halfdim', extensions: [7] }],
    ['Cø7', 'Cm7b5', { quality: 'halfdim' }],
    ['C-7b5', 'Cm7b5', { quality: 'halfdim' }],
    ['Co7', 'Cdim7', { quality: 'dim', extensions: [7] }],
    ['Cdim7', 'Cdim7', { quality: 'dim', extensions: [7] }],
    ['C°7', 'Cdim7', { quality: 'dim', extensions: [7] }],
    ['CmMaj7', 'CmMaj7', { quality: 'min', major7th: true, extensions: [7] }],
    ['CmΔ7', 'CmMaj7', { quality: 'min', major7th: true }],
    ['CmM7', 'CmMaj7', { quality: 'min', major7th: true }],
  ];

  it.each(cases)('parses %s as %s', (input, canonical, expected) => {
    const chord = parseChord(input);
    expect(chord.canonical).toBe(canonical);
    expect(formatChordText(chord)).toBe(canonical);
    for (const [k, v] of Object.entries(expected)) {
      expect(chord[k as keyof typeof chord], `${input}.${k}`).toEqual(v);
    }
  });
});

describe('chordParser — sus, sixths, added tones & extensions', () => {
  const cases: Array<[string, string, Partial<Record<string, unknown>>]> = [
    ['Csus2', 'Csus2', { quality: 'sus2' }],
    ['Csus4', 'Csus4', { quality: 'sus4' }],
    ['Csus', 'Csus4', { quality: 'sus4' }],
    ['C7sus4', 'C7sus4', { quality: 'sus4', extensions: [7] }],
    ['C9sus4', 'C9sus4', { quality: 'sus4', extensions: [9] }],
    ['C6', 'C6', { extensions: [6], major7th: false }],
    ['Cm6', 'Cm6', { quality: 'min', extensions: [6] }],
    ['C69', 'C69', { extensions: [6, 9] }],
    ['C6/9', 'C69', { extensions: [6, 9] }],
    ['Cm69', 'Cm69', { quality: 'min', extensions: [6, 9] }],
    ['Cm6/9', 'Cm69', { quality: 'min', extensions: [6, 9] }],
    ['Cadd9', 'Cadd9', { added: [9], extensions: [] }],
    ['Cmadd9', 'Cmadd9', { quality: 'min', added: [9] }],
    ['Cadd11', 'Cadd11', { added: [11] }],
    ['Cadd13', 'Cadd13', { added: [13] }],
    ['C9', 'C9', { extensions: [9], major7th: false }],
    ['Cmaj9', 'Cmaj9', { extensions: [9], major7th: true }],
    ['Cm9', 'Cm9', { quality: 'min', extensions: [9] }],
    ['C11', 'C11', { extensions: [11], major7th: false }],
    ['Cm11', 'Cm11', { quality: 'min', extensions: [11] }],
    ['C13', 'C13', { extensions: [13], major7th: false }],
    ['Cmaj13', 'Cmaj13', { extensions: [13], major7th: true }],
    ['Cm13', 'Cm13', { quality: 'min', extensions: [13] }],
  ];

  it.each(cases)('parses %s as %s', (input, canonical, expected) => {
    const chord = parseChord(input);
    expect(chord.canonical).toBe(canonical);
    for (const [k, v] of Object.entries(expected)) {
      expect(chord[k as keyof typeof chord]).toEqual(v);
    }
    expect(chord.canonical).not.toMatch(/NaN|undefined/);
  });
});

describe('chordParser — altered / compound chords, slash bass & specials', () => {
  const cases: Array<[string, string, Partial<Record<string, unknown>>]> = [
    ['C7b9', 'C7b9', { extensions: [7], alterations: ['b9'] }],
    ['C7#9', 'C7#9', { alterations: ['#9'] }],
    ['C7#11', 'C7#11', { alterations: ['#11'] }],
    ['C7b13', 'C7b13', { alterations: ['b13'] }],
    ['C7alt', 'C7alt', { extensions: [7], alterations: ['alt'] }],
    ['C7b5', 'C7b5', { alterations: ['b5'] }],
    ['C7#5', 'C7#5', { alterations: ['#5'] }],
    ['G7b9b13', 'G7b9b13', { root: 7, extensions: [7], alterations: ['b9', 'b13'] }],
    ['Cmaj9#11', 'Cmaj9#11', { extensions: [9], alterations: ['#11'], major7th: true }],
    ['F#maj7#11', 'F#maj7#11', { root: 6, major7th: true }],
    ['C7b9#11', 'C7b9#11', { alterations: ['b9', '#11'] }],
    ['C13b9', 'C13b9', { extensions: [13], alterations: ['b9'], major7th: false }],
    ['C7#9#5', 'C7#5#9', { alterations: ['#5', '#9'] }],
    ['Cm9b5', 'Cm9b5', { quality: 'halfdim', extensions: [9] }],
    ['D/G', 'D/G', { root: 2, bass: 7, bassSpelling: 'G' }],
    ['C/G', 'C/G', { root: 0, bass: 7 }],
    ['Am7/D', 'Am7/D', { root: 9, quality: 'min', bass: 2, bassSpelling: 'D' }],
    ['Em/Db', 'Em/Db', { root: 4, bass: 1, bassSpelling: 'Db' }],
    ['G/B', 'G/B', { root: 7, bass: 11 }],
    ['Bbmaj7/F', 'Bbmaj7/F', { root: 10, bass: 5, major7th: true }],
    ['F#m7/C#', 'F#m7/C#', { root: 6, bass: 1 }],
    ['N.C.', 'N.C.', { special: 'nc', root: null }],
    ['n.c.', 'N.C.', { special: 'nc' }],
    ['N.C', 'N.C.', { special: 'nc' }],
    ['%', '%', { special: 'repeat', root: null }],
  ];

  it.each(cases)('parses %s as %s', (input, canonical, expected) => {
    const chord = parseChord(input);
    expect(chord.canonical).toBe(canonical);
    expect(formatChordText(chord)).toBe(canonical);
    for (const [k, v] of Object.entries(expected)) {
      expect(chord[k as keyof typeof chord]).toEqual(v);
    }
  });

  it('keeps slash bass distinct from the 6/9 extension', () => {
    const c69 = parseChord('C6/9');
    expect(c69.extensions).toEqual([6, 9]);
    expect(c69.bass).toBeNull();
    const slash = parseChord('C69/G');
    expect(slash.extensions).toEqual([6, 9]);
    expect(slash.bass).toBe(7);
    expect(slash.canonical).toBe('C69/G');
  });

  it('parses accidentals with unicode sharp/flat', () => {
    expect(parseChord('F♯m7').root).toBe(6);
    expect(parseChord('E♭maj7').root).toBe(3);
    expect(parseChord('D♭/A♭').bass).toBe(8);
  });
});

describe('chordParser — anticipation and rest modifiers', () => {
  it('parses single and double pushes', () => {
    const single = parseChord('^C7');
    expect(single.push).toBe(1);
    expect(single.canonical).toBe('^C7');
    expect(single.root).toBe(0);
    expect(single.major7th).toBe(false);

    const dbl = parseChord('^^Dsus4');
    expect(dbl.push).toBe(2);
    expect(dbl.quality).toBe('sus4');
    expect(dbl.canonical).toBe('^^Dsus4');
  });

  it('parses rest, shot and hold dots', () => {
    expect(parseChord('C.')).toMatchObject({ rest: 1, canonical: 'C.' });
    expect(parseChord('G7..')).toMatchObject({ rest: 2, canonical: 'G7..' });
    expect(parseChord('Em...')).toMatchObject({ rest: 3, canonical: 'Em...' });
    expect(parseChord('C.')).toMatchObject({ push: 0 });
  });

  it('combines push, complex suffix, slash bass and dots', () => {
    const chord = parseChord('^^G7b9b13/B..');
    expect(chord.canonical).toBe('^^G7b9b13/B..');
    expect(chord.push).toBe(2);
    expect(chord.rest).toBe(2);
    expect(chord.bass).toBe(11);
    expect(chord.alterations).toEqual(['b9', 'b13']);
  });

  it('supports pushed rests / N.C. and repeats with push', () => {
    expect(parseChord('^N.C.')).toMatchObject({ special: 'nc', push: 1, canonical: '^N.C.' });
    expect(parseChord('^.')).toMatchObject({ rest: 1, push: 1 });
    expect(parseChord('^%')).toMatchObject({ special: 'repeat', canonical: '^%' });
  });
});

describe('chordParser — invalid inputs are rejected cleanly', () => {
  const invalid = ['H7', 'C7b', 'C####', '^', '^^^C', 'C....', 'C^7', 'C/', 'C/H', 'Cfoobar', 'C7h', 'Cadd', 'C7altmaj', 'N.C..', 'C/9', 'Xm7', 'C##/G'];
  it.each(invalid)('rejects %s', (input) => {
    expect(() => parseChord(input)).toThrow(ChordParseError);
    expect(tryParseChord(input)).toBeNull();
  });

  it('returns null for empty input without throwing', () => {
    expect(tryParseChord('')).toBeNull();
    expect(tryParseChord('   ')).toBeNull();
  });
});

describe('chordParser — chord-tone intervals', () => {
  it('computes core chord tones', () => {
    expect(getChordIntervals(parseChord('C'))).toEqual([0, 4, 7]);
    expect(getChordIntervals(parseChord('Cm'))).toEqual([0, 3, 7]);
    expect(getChordIntervals(parseChord('Cdim7'))).toEqual([0, 3, 6, 9]);
    expect(getChordIntervals(parseChord('Cm7b5'))).toEqual([0, 3, 6, 10]);
    expect(getChordIntervals(parseChord('Cmaj7'))).toEqual([0, 4, 7, 11]);
    expect(getChordIntervals(parseChord('C7'))).toEqual([0, 4, 7, 10]);
    expect(getChordIntervals(parseChord('C69'))).toEqual([0, 2, 4, 7, 9]);
    expect(getChordIntervals(parseChord('Cadd9'))).toEqual([0, 2, 4, 7]);
    expect(getChordIntervals(parseChord('C7b9'))).toEqual([0, 1, 4, 7, 10]);
    expect(getChordIntervals(parseChord('Cmaj9#11'))).toEqual([0, 2, 4, 6, 7, 11]);
    expect(getChordIntervals(parseChord('C7b9b13'))).toEqual([0, 1, 4, 7, 8, 10]);
    expect(getChordIntervals(parseChord('N.C.'))).toEqual([]);
  });

  it('computes absolute pitch classes and honours slash bass', () => {
    expect(getChordPitchClasses(parseChord('D/G'))).toEqual([2, 6, 9]);
    expect(getBassPitchClass(parseChord('D/G'))).toBe(7);
    expect(getBassPitchClass(parseChord('D'))).toBe(2);
    expect(getBassPitchClass(parseChord('N.C.'))).toBeNull();
  });

  it('handles altered dominant tones (7alt)', () => {
    const tones = getChordIntervals(parseChord('G7alt'));
    expect(tones).toEqual(expect.arrayContaining([0, 1, 3, 4, 6, 8, 10]));
    expect(tones).not.toContain(7);
  });

  it('formatChordSymbol works without modifiers', () => {
    const chord = parseChord('^Abmaj9#11/Eb.');
    expect(formatChordSymbol(chord)).toBe('Abmaj9#11/Eb');
    expect(formatChordSymbol(chord, 'G#', 'D#')).toBe('G#maj9#11/D#');
  });
});
