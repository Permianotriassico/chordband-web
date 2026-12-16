import { describe, expect, it } from 'vitest';
import { parseChord } from '../src/core/chordParser';
import {
  FLAT_NAMES,
  SHARP_NAMES,
  allKeys,
  isFlatKey,
  isSharpKey,
  keyName,
  keySignatureAccidentals,
  spellPitchClass,
  type KeySignature,
} from '../src/core/pitch';
import {
  DEFAULT_VIEW,
  deltaToTonic,
  displayChordText,
  displayKeyName,
  normalizeSemitones,
  toOriginalChordText,
  transposeChord,
  transposeKey,
  viewTranspose,
} from '../src/core/transposer';

const C_MAJOR: KeySignature = { tonic: 0, mode: 'major' };
const Bb_MAJOR: KeySignature = { tonic: 10, mode: 'major' };

describe('pitch spelling — smart enharmonic circle of fifths', () => {
  it('names the 12 major keys in semitone order', () => {
    expect(allKeys('major').map((k) => k.name)).toEqual([
      'C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B',
    ]);
  });

  it('names the 12 minor keys in semitone order', () => {
    expect(allKeys('minor').map((k) => k.name)).toEqual([
      'Cm', 'C#m', 'Dm', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m', 'Am', 'Bbm', 'Bm',
    ]);
    expect(keyName(3, 'minor')).toBe('Ebm');
  });

  it('computes key-signature accidentals for all 12 major keys', () => {
    const expected = [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5];
    expect(Array.from({ length: 12 }, (_, t) => keySignatureAccidentals(t, 'major'))).toEqual(expected);
  });

  it('computes minor key-signature accidentals', () => {
    expect(keySignatureAccidentals(9, 'minor')).toBe(0); // Am
    expect(keySignatureAccidentals(4, 'minor')).toBe(1); // Em
    expect(keySignatureAccidentals(11, 'minor')).toBe(2); // Bm
    expect(keySignatureAccidentals(6, 'minor')).toBe(3); // F#m
    expect(keySignatureAccidentals(1, 'minor')).toBe(4); // C#m
    expect(keySignatureAccidentals(8, 'minor')).toBe(5); // G#m
    expect(keySignatureAccidentals(2, 'minor')).toBe(-1); // Dm
    expect(keySignatureAccidentals(7, 'minor')).toBe(-2); // Gm
    expect(keySignatureAccidentals(0, 'minor')).toBe(-3); // Cm
    expect(keySignatureAccidentals(5, 'minor')).toBe(-4); // Fm
    expect(keySignatureAccidentals(10, 'minor')).toBe(-5); // Bbm
    expect(keySignatureAccidentals(3, 'minor')).toBe(-6); // Ebm
  });

  it.each([5, 10, 3, 8, 1])('flat major key pc %i uses only flat spellings', (tonic) => {
    expect(isFlatKey(tonic, 'major')).toBe(true);
    expect(isSharpKey(tonic, 'major')).toBe(false);
    for (let pc = 0; pc < 12; pc += 1) {
      expect(spellPitchClass(pc, { tonic, mode: 'major' }, 'auto')).toBe(FLAT_NAMES[pc]);
    }
  });

  it.each([7, 2, 9, 4, 11, 6])('sharp major key pc %i uses only sharp spellings', (tonic) => {
    expect(isSharpKey(tonic, 'major')).toBe(true);
    expect(isFlatKey(tonic, 'major')).toBe(false);
    for (let pc = 0; pc < 12; pc += 1) {
      expect(spellPitchClass(pc, { tonic, mode: 'major' }, 'auto')).toBe(SHARP_NAMES[pc]);
    }
  });

  it('never emits E#, B#, Cb or Fb for any key / mode / pitch class / preference', () => {
    const forbidden = ['E#', 'B#', 'Cb', 'Fb'];
    for (let tonic = 0; tonic < 12; tonic += 1) {
      for (const mode of ['major', 'minor'] as const) {
        for (let pc = 0; pc < 12; pc += 1) {
          for (const pref of ['auto', 'sharp', 'flat'] as const) {
            expect(forbidden).not.toContain(spellPitchClass(pc, { tonic, mode }, pref));
          }
        }
      }
    }
  });

  it('C major / A minor are neutral but idiomatic (Bb, Eb, Ab, F#, C#)', () => {
    expect(spellPitchClass(10, C_MAJOR)).toBe('Bb');
    expect(spellPitchClass(3, C_MAJOR)).toBe('Eb');
    expect(spellPitchClass(8, C_MAJOR)).toBe('Ab');
    expect(spellPitchClass(6, C_MAJOR)).toBe('F#');
    expect(spellPitchClass(1, C_MAJOR)).toBe('C#');
    expect(isFlatKey(9, 'minor')).toBe(false);
    expect(isSharpKey(9, 'minor')).toBe(false);
  });
});

describe('transposition — 12 keys & slash bass respelling', () => {
  const expected = [
    ['C', 0], ['Db', 1], ['D', 2], ['Eb', 3], ['E', 4], ['F', 5],
    ['F#', 6], ['G', 7], ['Ab', 8], ['A', 9], ['Bb', 10], ['B', 11],
  ] as const;

  it.each(expected)('Cmaj7 +%i semitones → %s for a score originally in C', (name, semi) => {
    expect(displayChordText('Cmaj7', semi, C_MAJOR)).toBe(`${name}maj7`);
    expect(displayKeyName((0 + semi) % 12, 'major')).toBe(name);
  });

  it('uses flat spelling in F / Bb / Eb / Ab / Db major', () => {
    // F major (+5)
    expect(displayChordText('F', 5, C_MAJOR)).toBe('Bb');
    expect(displayChordText('Bb', 5, C_MAJOR)).toBe('Eb');
    // Bb major (+10)
    expect(displayChordText('F', 10, C_MAJOR)).toBe('Eb');
    expect(displayChordText('C', 10, C_MAJOR)).toBe('Bb');
    // Eb major (+3)
    expect(displayChordText('C', 3, C_MAJOR)).toBe('Eb');
    expect(displayChordText('F', 3, C_MAJOR)).toBe('Ab');
    expect(displayChordText('G', 3, C_MAJOR)).toBe('Bb');
    // Ab major (+8)
    expect(displayChordText('C', 8, C_MAJOR)).toBe('Ab');
    expect(displayChordText('F', 8, C_MAJOR)).toBe('Db');
    expect(displayChordText('G', 8, C_MAJOR)).toBe('Eb');
    // Db major (+1)
    expect(displayChordText('C', 1, C_MAJOR)).toBe('Db');
    expect(displayChordText('G', 1, C_MAJOR)).toBe('Ab');
    expect(displayChordText('A', 1, C_MAJOR)).toBe('Bb');
  });

  it('uses sharp spelling in G / D / A / E / B / F# major', () => {
    // G major (+7): F#, C#, G#
    expect(displayChordText('B', 7, C_MAJOR)).toBe('F#');
    expect(displayChordText('C#', 7, C_MAJOR)).toBe('G#');
    // D major (+2): F#, C#
    expect(displayChordText('E', 2, C_MAJOR)).toBe('F#');
    expect(displayChordText('B', 2, C_MAJOR)).toBe('C#');
    // A major (+9): F#, C#, G#
    expect(displayChordText('A', 9, C_MAJOR)).toBe('F#');
    expect(displayChordText('E', 9, C_MAJOR)).toBe('C#');
    expect(displayChordText('B', 9, C_MAJOR)).toBe('G#');
    // E major (+4): F#, G#, C#, D#
    expect(displayChordText('C', 4, C_MAJOR)).toBe('E');
    expect(displayChordText('F', 4, C_MAJOR)).toBe('A');
    expect(spellPitchClass(3, { tonic: 4, mode: 'major' })).toBe('D#');
    // flat keys never leak sharps and sharp keys never leak flats
    for (let pc = 0; pc < 12; pc += 1) {
      expect(spellPitchClass(pc, { tonic: 4, mode: 'major' })).toBe(SHARP_NAMES[pc]);
      expect(spellPitchClass(pc, { tonic: 3, mode: 'major' })).toBe(FLAT_NAMES[pc]);
    }
  });

  it('honours manual sharp / flat override', () => {
    expect(displayChordText('C#', 7, C_MAJOR, 'sharp')).toBe('G#');
    expect(displayChordText('C#', 7, C_MAJOR, 'flat')).toBe('Ab');
    expect(displayChordText('C#', 2, C_MAJOR, 'flat')).toBe('Eb');
    expect(displayChordText('C#', 2, C_MAJOR, 'sharp')).toBe('D#');
  });

  it('respells extended and altered qualities without losing their structure', () => {
    expect(displayChordText('^G7b9b13', 2, C_MAJOR)).toBe('^A7b9b13');
    expect(displayChordText('^^Cmaj9#11', 2, C_MAJOR)).toBe('^^Dmaj9#11');
    expect(displayChordText('Cm7b5', 3, C_MAJOR)).toBe('Ebm7b5');
    expect(displayChordText('Cø', 1, C_MAJOR)).toBe('Dbm7b5');
    expect(displayChordText('F#m7', 1, C_MAJOR)).toBe('Gm7');
    expect(displayChordText('Bbmaj7', 2, C_MAJOR)).toBe('Cmaj7');
    expect(displayChordText('C6/9', 2, C_MAJOR)).toBe('D69');
  });

  it('transposes slash bass independently (D/G + whole tone → E/A)', () => {
    expect(displayChordText('D/G', 2, C_MAJOR)).toBe('E/A');
    expect(displayChordText('C/G', 2, C_MAJOR)).toBe('D/A');
    expect(displayChordText('Am7/D', 2, C_MAJOR)).toBe('Bm7/E');
    expect(displayChordText('Em/Db', 1, C_MAJOR)).toBe('Fm/D');
    expect(displayChordText('G/B', 2, C_MAJOR)).toBe('A/C#');
    expect(displayChordText('D/G', 2, Bb_MAJOR)).toBe('E/A');
  });

  it('keeps special symbols and modifiers intact', () => {
    expect(displayChordText('N.C.', 5, C_MAJOR)).toBe('N.C.');
    expect(displayChordText('%', 5, C_MAJOR)).toBe('%');
    expect(displayChordText('G7..', 2, C_MAJOR)).toBe('A7..');
    expect(displayChordText('Em...', 4, C_MAJOR)).toBe('G#m...');
    expect(displayChordText('', 4, C_MAJOR)).toBe('');
  });

  it('normalises semitone deltas and transposes key signatures', () => {
    expect(deltaToTonic(0, 7)).toBe(7);
    expect(deltaToTonic(10, 0)).toBe(2);
    expect(normalizeSemitones(-2)).toBe(10);
    expect(transposeKey(C_MAJOR, 7)).toEqual({ tonic: 7, mode: 'major' });
    expect(transposeKey(Bb_MAJOR, 2)).toEqual({ tonic: 0, mode: 'major' });
  });

  it('transposeChord respells root and bass using the target key and preference', () => {
    const chord = transposeChord(parseChord('Em/Db'), 1, { tonic: 1, mode: 'major' });
    expect(chord.canonical).toBe('Fm/D');
    expect(chord.root).toBe(5);
    expect(chord.bass).toBe(2);
    expect(transposeChord(parseChord('N.C.'), 5, C_MAJOR).special).toBe('nc');
  });

  it('round-trips display ↔ original for all 12 keys and a batch of complex chords', () => {
    const originals = [
      'C', 'Cmaj7', 'Dm7', 'G7b9b13', 'Cmaj9#11', 'F#m7', 'Bbmaj7', 'Ebm7', 'Ab7',
      'D/G', 'Am7/D', 'Em/Db', 'Bm7b5', 'Bb13', '^G7', '^^Dsus4', 'C..', 'Em...', 'N.C.', '%',
    ];
    for (const text of originals) {
      const normalized = displayChordText(text, 0, C_MAJOR);
      for (let semi = 0; semi < 12; semi += 1) {
        const displayed = displayChordText(text, semi, C_MAJOR);
        const back = toOriginalChordText(displayed, semi, C_MAJOR);
        expect(back, `${text} @ +${semi} via ${displayed}`).toBe(normalized);
        const a = parseChord(back);
        const b = parseChord(normalized);
        if (a.special === 'none' && b.special === 'none') {
          expect(a.root).toBe(b.root);
          expect(a.bass).toBe(b.bass);
          expect(a.quality).toBe(b.quality);
          expect(a.extensions).toEqual(b.extensions);
          expect(a.alterations).toEqual(b.alterations);
        }
      }
    }
  });

  it('editing a transposed page stores concert chords correctly (toOriginalChordText)', () => {
    expect(toOriginalChordText('E/A', 2, C_MAJOR)).toBe('D/G');
    expect(toOriginalChordText('Bm7/E', 2, C_MAJOR)).toBe('Am7/D');
    expect(toOriginalChordText('Dmaj7', 2, C_MAJOR)).toBe('Cmaj7');
    expect(toOriginalChordText('^F7', 5, C_MAJOR)).toBe('^C7');
  });
});

describe('transposing instruments & guitar capo views', () => {
  it('maps concert / Bb / Eb / guitar capo to written-page offsets', () => {
    expect(viewTranspose(DEFAULT_VIEW)).toBe(0);
    expect(viewTranspose({ instrument: 'Bb', capo: 0 })).toBe(2);
    expect(viewTranspose({ instrument: 'Eb', capo: 0 })).toBe(9);
    expect(viewTranspose({ instrument: 'guitar', capo: 2 })).toBe(-2);
    expect(viewTranspose({ instrument: 'guitar', capo: 99 })).toBe(-9);
    expect(viewTranspose({ instrument: 'guitar', capo: -4 })).toBe(0);
  });

  it('Bb instrument in concert C reads D-major shapes while audio stays in C', () => {
    const writtenSemi = normalizeSemitones(0 + viewTranspose({ instrument: 'Bb', capo: 0 }));
    expect(writtenSemi).toBe(2);
    expect(displayChordText('D/G', writtenSemi, C_MAJOR)).toBe('E/A');
    expect(displayKeyName((0 + writtenSemi) % 12, 'major')).toBe('D');
  });

  it('Eb alto sax in concert C reads A-major shapes', () => {
    const writtenSemi = normalizeSemitones(0 + viewTranspose({ instrument: 'Eb', capo: 0 }));
    expect(writtenSemi).toBe(9);
    expect(displayChordText('C', writtenSemi, C_MAJOR)).toBe('A');
    expect(displayKeyName((0 + writtenSemi) % 12, 'major')).toBe('A');
    expect(displayChordText('D/G', writtenSemi, C_MAJOR)).toBe('B/E');
  });

  it('guitar capo 2 shows F shapes for a sounding G chord', () => {
    const writtenSemi = normalizeSemitones(0 + viewTranspose({ instrument: 'guitar', capo: 2 }));
    expect(writtenSemi).toBe(10);
    expect(displayChordText('G', writtenSemi, C_MAJOR)).toBe('F');
    expect(displayKeyName((0 + writtenSemi) % 12, 'major')).toBe('Bb');
  });

  it('capo view composes with concert key transposition', () => {
    // Original score in C with chord G. Transposed +7 → sounds D (key G). Capo 2 → read C shapes.
    const keyOffset = 7;
    const soundingSemi = normalizeSemitones(keyOffset);
    expect(displayChordText('G', soundingSemi, C_MAJOR)).toBe('D');
    expect(displayKeyName(7, 'major')).toBe('G');
    const pageSemi = normalizeSemitones(keyOffset + viewTranspose({ instrument: 'guitar', capo: 2 }));
    expect(pageSemi).toBe(5);
    expect(displayChordText('G', pageSemi, C_MAJOR)).toBe('C');
    expect(displayKeyName(5, 'major')).toBe('F');
    // A keyboard/typist entering the C shape on that page stores the concert chord G back.
    expect(toOriginalChordText('C', pageSemi, C_MAJOR)).toBe('G');
  });
});
