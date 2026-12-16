/**
 * Voice-leading voicing factory for the style engine.
 *
 * Voicings are generated from actual chord-tone pitch classes, then placed in
 * the register nearest the previous voicing so adjacent chords move by the
 * smallest possible intervals (no static root-position block chords).
 */
import { getChordIntervals, type ParsedChord } from '../core/chordParser';
import { mod } from '../core/pitch';

export type VoicingStyle =
  | 'jazzRootless'
  | 'jazzShell'
  | 'popTriad'
  | 'popOpen'
  | 'guitarStrum'
  | 'powerChord'
  | 'funkDyad'
  | 'clavinet'
  | 'organ'
  | 'stringPad'
  | 'synthStack'
  | 'brassStab';

export const VOICING_RANGES: Record<VoicingStyle, [number, number]> = {
  jazzRootless: [52, 79],
  jazzShell: [50, 78],
  popTriad: [48, 74],
  popOpen: [48, 77],
  guitarStrum: [50, 76],
  powerChord: [38, 64],
  funkDyad: [55, 78],
  clavinet: [57, 80],
  organ: [52, 76],
  stringPad: [52, 81],
  synthStack: [50, 79],
  brassStab: [54, 79],
};

interface ToneClasses {
  root: number;
  third?: number;
  fifth?: number;
  seventh?: number;
  /** Characteristic colours (6, 9, 11, 13, alterations), high interval first. */
  colors: number[];
}

function classify(chord: ParsedChord, intervals: number[]): ToneClasses {
  const root = chord.root ?? 0;
  const has = (iv: number) => intervals.includes(iv);
  const q = chord.quality;

  let third: number | undefined;
  if (q === 'sus2') third = has(2) ? 2 : undefined;
  else if (q === 'sus4') third = has(5) ? 5 : undefined;
  else if (q === 'power') third = undefined;
  else if (q === 'min' || q === 'dim' || q === 'halfdim') third = has(3) ? 3 : undefined;
  else third = has(4) ? 4 : undefined;

  let seventh: number | undefined;
  if (has(11)) seventh = 11;
  else if (has(10)) seventh = 10;
  else if (q === 'dim' && has(9)) seventh = 9;

  let fifth: number | undefined;
  if (has(7)) fifth = 7;
  else if (has(6)) fifth = 6;
  else if (has(8)) fifth = 8;

  const used = new Set<number>([0, third, seventh, fifth].filter((x): x is number => x !== undefined));
  const colors = intervals.filter((iv) => !used.has(iv)).sort((a, b) => b - a);
  return { root, third, fifth, seventh, colors };
}

/** Voicing intervals (relative to chord root, 0..11) for each harmonic style. */
function voicingIntervals(chord: ParsedChord, style: VoicingStyle): number[] {
  const intervals = getChordIntervals(chord);
  if (intervals.length === 0) return [];
  const c = classify(chord, intervals);
  const uniq = (arr: (number | undefined)[]): number[] => {
    const out: number[] = [];
    for (const v of arr) {
      if (v !== undefined && !out.includes(v)) out.push(v);
    }
    return out;
  };

  switch (style) {
    case 'jazzRootless': {
      let list = uniq([c.third, c.seventh, ...c.colors]);
      if (list.length < 3) list = uniq([...list, c.fifth]);
      if (list.length < 3 && chord.quality !== 'power') list = uniq([...list, 2]); // add 9 as colour
      if (list.length < 3) list = uniq([...list, 0]);
      return list.slice(0, 4);
    }
    case 'jazzShell': {
      const list = uniq([c.third, c.seventh, c.colors[0]]);
      if (list.length < 3) {
        const withFifth = uniq([...list, c.fifth]);
        if (withFifth.length >= 2) return withFifth.slice(0, 3);
        return uniq([...withFifth, 0]).slice(0, 3);
      }
      return list.slice(0, 3);
    }
    case 'funkDyad':
    case 'clavinet': {
      const n = style === 'funkDyad' ? 3 : 3;
      let list = uniq([c.third, c.seventh, ...c.colors, c.fifth]);
      if (list.length === 0) list = [c.root, 7];
      return list.slice(0, n);
    }
    case 'powerChord': {
      return uniq([0, c.fifth ?? 7, c.seventh, ...c.colors.slice(0, 1)]).slice(0, 4);
    }
    case 'popTriad':
      return uniq([0, c.third, c.fifth, c.seventh, ...c.colors]).slice(0, 4);
    case 'organ':
    case 'brassStab':
      return uniq([0, c.third, c.fifth, c.seventh, ...c.colors]).slice(0, 4);
    case 'popOpen':
    case 'guitarStrum':
    case 'stringPad':
      return uniq([0, c.third, c.fifth, c.seventh, ...c.colors]).slice(0, 5);
    case 'synthStack':
      return uniq([0, c.third, c.fifth, c.seventh, ...c.colors]).slice(0, 6);
    default:
      return intervals;
  }
}

function nearestMidi(pc: number, center: number, low: number, high: number): number {
  let midi = low + mod(pc - low, 12);
  let best = midi;
  let bestDist = Math.abs(midi - center);
  while (midi + 12 <= high) {
    midi += 12;
    const d = Math.abs(midi - center);
    if (d < bestDist) {
      best = midi;
      bestDist = d;
    }
  }
  return best;
}

function placePcs(pcs: number[], prev: number[] | undefined, low: number, high: number): number[] {
  if (pcs.length === 0) return [];
  const centers: number[] = [];
  if (prev && prev.length > 0) {
    const avg = prev.reduce((a, b) => a + b, 0) / prev.length;
    centers.push(avg - 5, avg, avg + 5, 60, 64);
  } else {
    centers.push(60, 64, 57);
  }
  let best: number[] | null = null;
  let bestCost = Infinity;
  const seen = new Set<string>();
  for (const centerRaw of centers) {
    const center = Math.max(low, Math.min(high, centerRaw));
    const cand = pcs.map((pc) => nearestMidi(pc, center, low, high)).sort((a, b) => a - b);
    const key = cand.join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    let cost = 0;
    if (prev && prev.length > 0) {
      const n = Math.max(cand.length, prev.length);
      for (let i = 0; i < n; i += 1) {
        const a = cand[Math.min(i, cand.length - 1)];
        const b = prev[Math.min(i, prev.length - 1)];
        cost += Math.abs(a - b);
      }
      const avg = prev.reduce((x, y) => x + y, 0) / prev.length;
      cost += cand.reduce((s, m) => s + Math.abs(m - avg), 0) * 0.05;
    } else {
      cost = cand.reduce((s, m) => s + Math.abs(m - 62) + (m > 72 ? (m - 72) * 2 : 0), 0);
    }
    if (cost < bestCost) {
      bestCost = cost;
      best = cand;
    }
  }
  return best ?? [];
}

/** Power-chord stack: root + fifth (+ altered fifth) + octave + optional 7th/colour. */
function powerChordMidis(chord: ParsedChord, prev?: number[]): number[] {
  const rootPc = chord.root ?? 0;
  // Root in the guitar low register (E2..D#3).
  let root = 40 + mod(rootPc - 4, 12);
  if (prev && prev.length > 0) {
    // Keep power chords connected: move the root to the nearest octave to the previous stack.
    const prevRoot = Math.min(...prev);
    const candidates = [root, root - 12, root + 12].filter((m) => m >= 36 && m <= 55);
    if (candidates.length > 0) {
      candidates.sort((a, b) => Math.abs(a - prevRoot) - Math.abs(b - prevRoot));
      root = candidates[0];
    }
  }
  const intervals = getChordIntervals(chord);
  let fifthOffset = 7;
  if (intervals.includes(6) && !intervals.includes(7)) fifthOffset = 6;
  else if (intervals.includes(8) && !intervals.includes(7)) fifthOffset = 8;
  const notes = [root, root + fifthOffset, root + 12];
  const has7th = intervals.includes(10) || intervals.includes(11);
  if (has7th) {
    const sev = intervals.includes(11) ? 11 : 10;
    notes.push(root + 12 + sev);
  } else {
    const color = intervals.find((iv) => ![0, 3, 4, 5, 6, 7, 8].includes(iv));
    if (color !== undefined) notes.push(root + 12 + color);
  }
  return notes.slice(0, 4).sort((a, b) => a - b);
}

/** Build a voiced MIDI note list (ascending) for a chord in a given harmonic style. */
export function buildVoicing(chord: ParsedChord, style: VoicingStyle, prev?: number[]): number[] {
  if (chord.special !== 'none' || chord.root === null) return [];
  if (style === 'powerChord') return powerChordMidis(chord, prev);
  const [low, high] = VOICING_RANGES[style];
  const rel = voicingIntervals(chord, style);
  const pcs = rel.map((iv) => mod(chord.root! + iv, 12));
  const midis = placePcs(pcs, prev, low, high);
  return midis.sort((a, b) => a - b);
}

/**
 * Stateful voice-leading helper. `state` is a plain record keyed by
 * track+style so comping and pad keep independent voice trajectories.
 */
export function nextVoicing(
  state: Record<string, number[]>,
  key: string,
  chord: ParsedChord,
  style: VoicingStyle,
): number[] {
  const prev = state[key];
  const midis = buildVoicing(chord, style, prev);
  if (midis.length > 0) state[key] = midis;
  return midis;
}

/** First voicing helper for special shot/hold events that shouldn't disturb regular voice-leading state. */
export function voicingForSpecial(chord: ParsedChord, style: VoicingStyle, state: Record<string, number[]>, key: string): number[] {
  const prev = state[`special:${key}`] ?? state[key];
  const midis = buildVoicing(chord, style, prev);
  if (midis.length > 0) state[`special:${key}`] = midis;
  return midis;
}

/** Check whether a parsed chord yields at least one voicing pitch (diagnostics/tests). */
export function hasVoicing(chord: ParsedChord, style: VoicingStyle): boolean {
  return buildVoicing(chord, style).length > 0;
}
