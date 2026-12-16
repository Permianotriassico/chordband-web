/**
 * Full chord-symbol parser.
 *
 * Grammar (leading to trailing):
 *   [^|^^] ROOT ACC? SUFFIX? (/BASSLETTER ACC?)? [.|..|...]
 *   specials: N.C. | %
 *
 * Leading `^` is ALWAYS an anticipation, never a major-seventh marker; inside
 * the suffix major sevenths are written `maj7` or `Δ`. This removes the classic
 * iReal-style ambiguity between pushes and major chords.
 */

export type ChordQuality = 'maj' | 'min' | 'dim' | 'aug' | 'sus2' | 'sus4' | 'power' | 'halfdim';
export type ChordAlteration = 'b5' | '#5' | 'b9' | '#9' | '#11' | 'b13' | 'alt';
export type PushAmount = 0 | 1 | 2;
export type RestAmount = 0 | 1 | 2 | 3;
export type ChordSpecial = 'none' | 'nc' | 'repeat';

export interface ParsedChord {
  readonly raw: string;
  /** Canonical text including push/rest modifiers. */
  readonly canonical: string;
  /** Special chord kind; `none` for ordinary harmony. */
  readonly special: ChordSpecial;
  /** Pitch class 0..11, null for N.C. and % */
  readonly root: number | null;
  readonly rootSpelling: string;
  readonly quality: ChordQuality;
  /** [6], [6,9], [7], [9], [11] or [13] — empty for a plain triad. */
  readonly extensions: readonly number[];
  /** Extra added tones: 9, 11 or 13. */
  readonly added: readonly number[];
  readonly alterations: readonly ChordAlteration[];
  /** true for maj7/maj9/… and mMaj7; false for dominant 7/9/11/13. */
  readonly major7th: boolean;
  readonly bass: number | null;
  readonly bassSpelling: string | null;
  readonly push: PushAmount;
  /** 0 none, 1 rest (`.`), 2 shot (`..`), 3 hold (`...`). */
  readonly rest: RestAmount;
}

export class ChordParseError extends Error {
  constructor(public readonly input: string, message: string) {
    super(message);
    this.name = 'ChordParseError';
  }
}

const LETTER_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const ALT_TOKENS: readonly ChordAlteration[] = ['#11', 'b13', 'b9', '#9', 'b5', '#5'];
const ALT_ORDER: readonly ChordAlteration[] = ['b5', '#5', 'b9', '#9', '#11', 'b13', 'alt'];

function parseNoteToken(token: string): { pc: number; spelling: string } | null {
  const m = /^([A-Ga-g])([#b♯♭]?)$/.exec(token);
  if (!m) return null;
  const letter = m[1].toUpperCase();
  let acc = m[2] ?? '';
  if (acc === '♯') acc = '#';
  if (acc === '♭') acc = 'b';
  let pc = LETTER_PC[letter];
  if (acc === '#') pc += 1;
  if (acc === 'b') pc -= 1;
  return { pc: ((pc % 12) + 12) % 12, spelling: letter + acc };
}

const EMPTY_EXTS: readonly number[] = [];
const EMPTY_ALTS: readonly ChordAlteration[] = [];

function makeSpecial(
  raw: string,
  special: 'nc' | 'repeat',
  push: PushAmount,
  rest: RestAmount,
): ParsedChord {
  const prefix = '^'.repeat(push);
  const canonical = special === 'nc' ? `${prefix}N.C.${'.'.repeat(rest)}` : `${prefix}%`;
  return {
    raw,
    canonical,
    special,
    root: null,
    rootSpelling: '',
    quality: 'maj',
    extensions: EMPTY_EXTS,
    added: EMPTY_EXTS,
    alterations: EMPTY_ALTS,
    major7th: false,
    bass: null,
    bassSpelling: null,
    push,
    rest,
  };
}

interface SuffixResult {
  quality: ChordQuality;
  extensions: number[];
  added: number[];
  alterations: ChordAlteration[];
  major7th: boolean;
}

function parseSuffix(rawSuffix: string, input: string): SuffixResult {
  // Normalize unicode accidentals / symbols. `Δ` and `°` carry meaning before lowercasing.
  let s = rawSuffix
    .replace(/♭/g, 'b')
    .replace(/♯/g, '#')
    .replace(/[–−]/g, '-')
    .replace(/°/g, 'dim')
    .replace(/º/g, 'dim')
    .replace(/Δ/g, 'maj');
  const hadDelta = rawSuffix.includes('Δ');

  // Case-sensitive shorthands that must be resolved before lowercasing.
  // CM7/CM9/CM11/CM13 = Cmaj7... ; CmM7 = CmMaj7.
  s = s.replace(/^M(?=(?:7|9|11|13))/, 'maj');
  s = s.replace(/^mM(?=(?:7|9|11|13))/, 'mmaj');
  s = s.replace(/^M$/, 'maj');
  s = s.toLowerCase();
  s = s.replace(/^min/, 'm').replace(/^-/, 'm');

  let quality: ChordQuality = 'maj';
  let explicitMaj = false;
  let explicitMin = false;
  let rest = s;
  let susPrefixExt: number | undefined;
  let fromHalfDim = false;

  if (rest.startsWith('ø')) {
    quality = 'halfdim';
    fromHalfDim = true;
    rest = rest.slice(1);
  } else if (rest.startsWith('maj')) {
    quality = 'maj';
    explicitMaj = true;
    rest = rest.slice(3);
  } else if (rest.startsWith('m')) {
    quality = 'min';
    explicitMin = true;
    rest = rest.slice(1);
  } else if (rest.startsWith('dim')) {
    quality = 'dim';
    rest = rest.slice(3);
  } else if (rest.startsWith('o')) {
    quality = 'dim';
    rest = rest.slice(1);
  } else if (rest.startsWith('aug')) {
    quality = 'aug';
    rest = rest.slice(3);
  } else if (rest.startsWith('+')) {
    quality = 'aug';
    rest = rest.slice(1);
  } else {
    const susMatch = /^(7|9|11|13)?sus(2|4)?/.exec(rest);
    if (susMatch) {
      quality = susMatch[2] === '2' ? 'sus2' : 'sus4';
      if (susMatch[1]) susPrefixExt = Number(susMatch[1]);
      rest = rest.slice(susMatch[0].length);
    } else if (rest.startsWith('5') && !/^5\d/.test(rest)) {
      quality = 'power';
      rest = rest.slice(1);
    }
  }

  const extSet = new Set<number>();
  const addSet = new Set<number>();
  const alts: ChordAlteration[] = [];
  let major7th = false;

  if (susPrefixExt !== undefined) extSet.add(susPrefixExt);

  let i = 0;
  while (i < rest.length) {
    const tail = rest.slice(i);

    if (tail.startsWith('add')) {
      const m = /^add(9|11|13|2|4|6)/.exec(tail);
      if (!m) throw new ChordParseError(input, `无法识别的加音: "${tail}"`);
      const n = Number(m[1]);
      addSet.add(n === 2 ? 9 : n === 4 ? 11 : n === 6 ? 13 : n);
      i += m[0].length;
      continue;
    }
    if (tail.startsWith('6/9')) {
      extSet.add(6);
      extSet.add(9);
      i += 3;
      continue;
    }
    if (tail.startsWith('69')) {
      extSet.add(6);
      extSet.add(9);
      i += 2;
      continue;
    }
    if (/^[0-9]/.test(tail)) {
      const m = /^(13|11|9|7|6)/.exec(tail);
      if (!m) throw new ChordParseError(input, `无法识别的延伸音: "${tail}"`);
      extSet.add(Number(m[1]));
      i += m[1].length;
      continue;
    }
    if (tail.startsWith('maj')) {
      // Only minor chords may carry a trailing major token: CmMaj7, Cm7maj13.
      if (quality !== 'min') throw new ChordParseError(input, `无法识别的和弦后缀: "${tail}"`);
      major7th = true;
      i += 3;
      continue;
    }
    if (tail.startsWith('alt')) {
      if (!alts.includes('alt')) alts.push('alt');
      i += 3;
      continue;
    }
    const alt = ALT_TOKENS.find((t) => tail.startsWith(t));
    if (alt) {
      if (!alts.includes(alt)) alts.push(alt);
      i += alt.length;
      continue;
    }
    throw new ChordParseError(input, `无法识别的和弦后缀: "${tail}"`);
  }

  // Resolve quality-specific defaults.
  if (quality === 'maj' && explicitMaj) major7th = true;
  if (explicitMin) {
    // major7th may be set by a `maj` token after m (CmMaj7).
  } else if (quality !== 'min') {
    major7th = false;
  }
  if (hadDelta && !([...extSet].some((e) => e >= 6))) extSet.add(7);
  if (fromHalfDim && extSet.size === 0) extSet.add(7);

  const extensions = [...extSet].sort((a, b) => a - b);
  const added = [...addSet].sort((a, b) => a - b);
  let finalQuality = quality;

  // m7b5 / m9b5 / m11b5 → half-diminished.
  if (
    finalQuality === 'min' &&
    alts.includes('b5') &&
    !major7th &&
    extensions.some((e) => e >= 7)
  ) {
    finalQuality = 'halfdim';
    alts.splice(alts.indexOf('b5'), 1);
  }

  if (finalQuality === 'halfdim') {
    if (major7th) throw new ChordParseError(input, '半减和弦不能带大七度');
    if (extensions.length === 0) extSet.add(7);
  }
  if (finalQuality === 'dim' && extensions.some((e) => ![7, 9].includes(e))) {
    throw new ChordParseError(input, '减和弦仅支持 dim / dim7');
  }
  if (finalQuality === 'power' && (extensions.length > 0 || alts.length > 0)) {
    throw new ChordParseError(input, '强力和弦不支持延伸音或变化音');
  }
  if (alts.includes('alt')) {
    // 7alt is a dominant chord; add the implicit 7 when omitted.
    if (!extSet.has(7)) {
      extSet.add(7);
      if (!extensions.includes(7)) extensions.push(7);
      extensions.sort((a, b) => a - b);
    }
    if (major7th || finalQuality !== 'maj') {
      throw new ChordParseError(input, 'alt 仅适用于属七和弦');
    }
  }
  if (quality === 'dim' && extSet.size > 0 && !extSet.has(7)) {
    // dim9 is tolerated in parsing but canonicalized as dim7.
    extSet.clear();
    extSet.add(7);
  }
  if (fromHalfDim && extensions.length === 0) extensions.push(7);
  if (extSet.has(7) && !extensions.includes(7)) {
    extensions.unshift(7);
    extensions.sort((a, b) => a - b);
  }

  alts.sort((a, b) => ALT_ORDER.indexOf(a) - ALT_ORDER.indexOf(b));

  return {
    quality: finalQuality,
    extensions,
    added,
    alterations: alts,
    major7th: finalQuality === 'maj' ? explicitMaj || (hadDelta && extensions.some((e) => e >= 7)) : major7th,
  };
}

function formatCoreParts(
  quality: ChordQuality,
  extensions: readonly number[],
  added: readonly number[],
  alterations: readonly ChordAlteration[],
  major7th: boolean,
): string {
  const exts = new Set(extensions);
  const top = extensions.length ? Math.max(...extensions) : 0;
  let suffix = '';

  switch (quality) {
    case 'maj': {
      if (exts.has(6) && exts.has(9)) suffix = '69';
      else if (exts.has(6)) suffix = '6';
      else if (top >= 7) suffix = `${major7th ? 'maj' : ''}${top}`;
      break;
    }
    case 'min': {
      if (exts.has(6) && exts.has(9)) suffix = 'm69';
      else if (exts.has(6)) suffix = 'm6';
      else if (top >= 7) suffix = `m${major7th ? 'Maj' : ''}${top}`;
      else suffix = 'm';
      break;
    }
    case 'halfdim': {
      const t = top >= 9 ? top : 7;
      suffix = `m${t}b5`;
      break;
    }
    case 'dim':
      suffix = exts.has(7) ? 'dim7' : 'dim';
      break;
    case 'aug':
      suffix = exts.has(7) ? 'aug7' : 'aug';
      break;
    case 'sus2':
      suffix = top >= 7 ? `${top}sus2` : 'sus2';
      break;
    case 'sus4':
      suffix = top >= 7 ? `${top}sus4` : 'sus4';
      break;
    case 'power':
      suffix = '5';
      break;
  }

  for (const a of alterations) suffix += a;
  for (const a of added) suffix += `add${a}`;
  if (quality === 'power' || quality === 'maj' || quality === 'min' || quality === 'sus2' || quality === 'sus4') {
    // suffix already assembled
  }
  return suffix;
}

/** Format only the chord symbol (no push/rest modifiers). */
export function formatChordSymbol(chord: ParsedChord, rootName?: string, bassName?: string): string {
  if (chord.special === 'nc') return 'N.C.';
  if (chord.special === 'repeat') return '%';
  const rn = rootName ?? chord.rootSpelling;
  const suffix = formatCoreParts(
    chord.quality,
    chord.extensions,
    chord.added,
    chord.alterations,
    chord.major7th,
  );
  const bn = bassName ?? chord.bassSpelling;
  if (bn && chord.bass !== chord.root) return `${rn}${suffix}/${bn}`;
  // Preserve explicit slash when the bass was written even if it equals the root? Canonical drops it.
  return `${rn}${suffix}`;
}

/** Format the canonical chord text including leading pushes and trailing rest dots. */
export function formatChordText(chord: ParsedChord, rootName?: string, bassName?: string): string {
  if (chord.special === 'repeat') return '%';
  const prefix = '^'.repeat(chord.push);
  if (chord.special === 'nc') return `${prefix}N.C.`;
  const core = formatChordSymbol(chord, rootName, bassName);
  return `${prefix}${core}${'.'.repeat(chord.rest)}`;
}

function parseChordUncached(rawInput: string): ParsedChord {
  const raw = rawInput.trim();
  if (!raw) throw new ChordParseError(rawInput, '和弦不能为空');
  if (/\s/.test(raw)) throw new ChordParseError(rawInput, '和弦中不能包含空格');

  let s = raw;
  let pushCount = 0;
  while (s.startsWith('^')) {
    pushCount += 1;
    s = s.slice(1);
  }
  if (pushCount > 2) throw new ChordParseError(rawInput, '抢拍最多为 ^ 或 ^^');
  const push = pushCount as PushAmount;

  if (/^n\.?c\.?$/i.test(s)) return makeSpecial(raw, 'nc', push, 0);
  if (s === '%') return makeSpecial(raw, 'repeat', push, 0);

  // Trailing dots are rest(1) / shot(2) / hold(3).
  let restCount = 0;
  while (s.endsWith('.')) {
    restCount += 1;
    s = s.slice(0, -1);
  }
  if (restCount > 3) throw new ChordParseError(rawInput, '休止/齐奏/长音最多为三个点（. / .. / ...）');
  if (!s) {
    if (restCount === 0) throw new ChordParseError(rawInput, '缺少和弦根音');
    // Bare rest with no chord symbol: `.`, `^.`, `..`, ...
    return {
      raw,
      canonical: `${'^'.repeat(push)}${'.'.repeat(restCount)}`,
      special: 'none',
      root: null,
      rootSpelling: '',
      quality: 'maj',
      extensions: EMPTY_EXTS,
      added: EMPTY_EXTS,
      alterations: EMPTY_ALTS,
      major7th: false,
      bass: null,
      bassSpelling: null,
      push,
      rest: restCount as RestAmount,
    };
  }
  if (s.endsWith('%')) throw new ChordParseError(rawInput, '重复记号 % 不支持休止后缀');

  const rootMatch = /^([A-Ga-g])([#b♯♭]?)/.exec(s);
  if (!rootMatch) throw new ChordParseError(rawInput, `无法识别的根音: "${s}"`);
  const root = parseNoteToken(rootMatch[0]);
  if (!root) throw new ChordParseError(rawInput, `无法识别的根音: "${s}"`);
  let remainder = s.slice(rootMatch[0].length);

  // Slash bass is a note letter after the final slash. `6/9` is NOT a slash bass.
  let bass: { pc: number; spelling: string } | null = null;
  const bassMatch = /\/([A-Ga-g])([#b♯♭]?)$/.exec(remainder);
  if (bassMatch) {
    bass = parseNoteToken(bassMatch[1] + (bassMatch[2] ?? ''));
    remainder = remainder.slice(0, bassMatch.index);
  }
  // `6/9` is the only legal slash inside a suffix; any other leftover slash is a malformed bass.
  if (remainder.includes('/') && !remainder.endsWith('6/9')) {
    throw new ChordParseError(rawInput, `无法识别的斜杠低音: "${rawInput}"`);
  }

  const parsed = parseSuffix(remainder, rawInput);
  const rest = restCount as RestAmount;

  const partial: ParsedChord = {
    raw,
    canonical: '',
    special: 'none',
    root: root.pc,
    rootSpelling: root.spelling,
    quality: parsed.quality,
    extensions: parsed.extensions,
    added: parsed.added,
    alterations: parsed.alterations,
    major7th: parsed.major7th,
    bass: bass ? bass.pc : null,
    bassSpelling: bass ? bass.spelling : null,
    push,
    rest,
  };
  const canonical = formatChordText(partial, root.spelling, bass?.spelling);
  return { ...partial, canonical };
}

const parseCache = new Map<string, ParsedChord | null>();
const MAX_CACHE = 6000;

/** Non-throwing parse. Returns null for empty or invalid input. */
export function tryParseChord(input: string | null | undefined): ParsedChord | null {
  if (input == null) return null;
  const key = input.trim();
  if (!key) return null;
  if (parseCache.has(key)) return parseCache.get(key) ?? null;
  let result: ParsedChord | null;
  try {
    result = parseChordUncached(key);
  } catch {
    result = null;
  }
  if (parseCache.size >= MAX_CACHE) parseCache.clear();
  parseCache.set(key, result);
  return result;
}

/** Strict parse. Throws ChordParseError on invalid input. */
export function parseChord(input: string): ParsedChord {
  const key = typeof input === 'string' ? input.trim() : '';
  if (!key) throw new ChordParseError(String(input), '和弦不能为空');
  const cached = parseCache.get(key);
  if (cached) return cached;
  const result = parseChordUncached(key);
  if (parseCache.size >= MAX_CACHE) parseCache.clear();
  parseCache.set(key, result);
  return result;
}

export function isValidChord(input: string): boolean {
  return tryParseChord(input) !== null;
}

/** Highest extension (0 when there is none). */
export function highestExtension(chord: ParsedChord): number {
  return chord.extensions.length ? Math.max(...chord.extensions) : 0;
}

/**
 * Chord-tone intervals relative to the root, reduced to pitch classes 0..11.
 * Always includes 0 as the first element for real chords; [] for N.C./%.
 */
export function getChordIntervals(chord: ParsedChord): number[] {
  if (chord.special !== 'none' || chord.root === null) return [];
  const exts = new Set(chord.extensions);
  const top = chord.extensions.length ? Math.max(...chord.extensions) : 0;
  const tones = new Set<number>([0]);

  const addExt = (semitone: number) => tones.add(((semitone % 12) + 12) % 12);

  switch (chord.quality) {
    case 'maj': {
      [4, 7].forEach(addExt);
      if (exts.has(6) && exts.has(9)) {
        addExt(9);
        addExt(14);
      } else if (exts.has(6)) {
        addExt(9);
      } else if (top >= 7) {
        addExt(chord.major7th ? 11 : 10);
        if (top >= 9) addExt(14);
        if (top >= 11) addExt(17);
        if (top >= 13) addExt(21);
      }
      break;
    }
    case 'min': {
      [3, 7].forEach(addExt);
      if (exts.has(6) && exts.has(9)) {
        addExt(9);
        addExt(14);
      } else if (exts.has(6)) {
        addExt(9);
      } else if (top >= 7) {
        addExt(chord.major7th ? 11 : 10);
        if (top >= 9) addExt(14);
        if (top >= 11) addExt(17);
        if (top >= 13) addExt(21);
      }
      break;
    }
    case 'halfdim': {
      [3, 6, 10].forEach(addExt);
      if (top >= 9) addExt(14);
      if (top >= 11) addExt(17);
      if (top >= 13) addExt(21);
      break;
    }
    case 'dim': {
      [3, 6].forEach(addExt);
      if (exts.has(7) || top >= 7) addExt(9);
      break;
    }
    case 'aug': {
      [4, 8].forEach(addExt);
      if (exts.has(7)) addExt(10);
      break;
    }
    case 'sus2': {
      [2, 7].forEach(addExt);
      if (top >= 7) addExt(10);
      if (top >= 11) addExt(17);
      if (top >= 13) addExt(21);
      break;
    }
    case 'sus4': {
      [5, 7].forEach(addExt);
      if (top >= 7) addExt(10);
      if (top >= 9) addExt(14);
      if (top >= 11) addExt(17);
      if (top >= 13) addExt(21);
      break;
    }
    case 'power': {
      [7].forEach(addExt);
      break;
    }
  }

  for (const add of chord.added) {
    if (add === 9) addExt(14);
    if (add === 11) addExt(17);
    if (add === 13) addExt(21);
  }

  const alts = new Set(chord.alterations);
  if (alts.has('alt')) {
    // Altered dominant: b9 #9 b5 #5(b13), no natural fifth / ninth / thirteenth.
    tones.delete(7);
    tones.delete(2);
    tones.delete(9);
    if (chord.quality !== 'min') {
      addExt(1);
      addExt(3);
      addExt(6);
      addExt(8);
    }
  }
  if (alts.has('b5')) {
    tones.delete(7);
    addExt(6);
  }
  if (alts.has('#5')) {
    tones.delete(7);
    addExt(8);
  }
  if (alts.has('b9')) {
    tones.delete(2);
    addExt(13);
  }
  if (alts.has('#9')) {
    tones.delete(2);
    addExt(15);
  }
  if (alts.has('#11')) {
    tones.delete(5);
    addExt(18);
  }
  if (alts.has('b13')) {
    tones.delete(9);
    addExt(20);
  }

  return [...tones].sort((a, b) => a - b);
}

/** Absolute chord-tone pitch classes, ordered by chord-tone interval. */
export function getChordPitchClasses(chord: ParsedChord, rootPcOverride?: number): number[] {
  const root = rootPcOverride ?? chord.root;
  if (root === null) return [];
  return getChordIntervals(chord).map((iv) => (root + iv) % 12);
}

/** Bass pitch class actually sounded: explicit slash bass wins. */
export function getBassPitchClass(chord: ParsedChord, rootPcOverride?: number): number | null {
  if (chord.special !== 'none') return null;
  if (chord.bass !== null) return chord.bass;
  return rootPcOverride ?? chord.root;
}

/** Human-readable list of the available modifiers, used by tooltips/help. */
export const CHORD_QUALITY_LABEL: Record<ChordQuality, string> = {
  maj: '大三/属和弦',
  min: '小三和弦',
  dim: '减三和弦',
  aug: '增三和弦',
  sus2: '挂二',
  sus4: '挂四',
  power: '强力和弦',
  halfdim: '半减七',
};
