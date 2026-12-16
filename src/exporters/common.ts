/**
 * Shared helpers for every export / import format.
 * Chart formats export in the *sounding* (concert) key after quick transposition;
 * MIDI / WAV apply the same offset to notes so all outputs agree.
 */
import { type KeySignature, type AccidentalPreference, mod } from '../core/pitch';
import { displayChordText, transposeKey } from '../core/transposer';
import { cloneScore } from '../core/scoreUtils';
import { type Score, type TimeSignature, isTimeSignature, slotCountFor } from '../core/types';
import { STYLE_CATALOG, type StyleId } from '../styles/catalog';

const LETTER_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Parse key labels such as `Bb`, `F#`, `Am`, `A-`, `C# minor`. */
export function parseKeyToken(raw: string | null | undefined, fallback: KeySignature = { tonic: 0, mode: 'major' }): KeySignature {
  if (!raw) return fallback;
  const s = raw.trim().replace(/♯/g, '#').replace(/♭/g, 'b').replace(/\s+/g, ' ');
  const m = /^([A-Ga-g])([#b]?)\s*(.*)$/.exec(s);
  if (!m) return fallback;
  const letter = m[1].toUpperCase();
  let pc = LETTER_PC[letter] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  pc = mod(pc);
  const rest = m[3].trim().toLowerCase();
  const minor = rest === 'm' || rest === 'min' || rest === 'minor' || rest === '-' || rest === '−' || rest === ' moll';
  return { tonic: pc, mode: minor ? 'minor' : 'major' };
}

/** Match a style name (any language, fuzzy) to a StyleId. */
export function styleIdFromName(raw: string | null | undefined): StyleId {
  if (!raw) return 'medium-swing';
  const text = raw.trim().toLowerCase();
  if (!text) return 'medium-swing';
  const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]/g, '');
  const n = norm(text);
  for (const s of STYLE_CATALOG) {
    if (s.id === text || norm(s.id) === n || norm(s.name) === n || norm(s.nameZh) === n) return s.id;
  }
  const hints: Array<[RegExp, StyleId]> = [
    [/bossa/, 'bossa-nova'], [/waltz/, 'jazz-waltz'], [/gypsy|manouche/, 'gypsy-jazz'],
    [/fusion/, 'jazz-funk-fusion'], [/ballad.*jazz|slow.*jazz|jazz.*ballad/, 'slow-jazz-ballad'],
    [/up.?tempo|bebop/, 'up-tempo-swing'], [/swing/, 'medium-swing'],
    [/j.?pop|japanese|日系/, 'jpop-power-ballad'], [/city.?pop|都市/, 'city-pop'],
    [/folk|acoustic/, 'acoustic-folk'], [/indie/, 'indie-pop'], [/disco/, 'disco'],
    [/pop.?ballad|抒情/, 'pop-ballad'], [/j.?rock|visual/, 'j-rock'], [/metal|hard.?rock/, 'hard-rock-metal'],
    [/12.?8/, 'rock-12-8'], [/blues|shuffle/, 'blues-shuffle'], [/pop.?rock/, 'pop-rock'], [/classic.?rock/, 'classic-rock'],
    [/glam/, 'glam-funk'], [/funk/, 'funk'], [/neo.?soul|rnb|r&b/, 'rnb-neo-soul'], [/reggae/, 'reggae'], [/motown|soul/, 'motown-soul'],
    [/salsa|montuno|son\b/, 'salsa-montuno'], [/samba/, 'samba'], [/afro|calypso/, 'afrobeat-calypso'],
    [/drum.?(&|and|n).?bass|dnb|breakbeat/, 'drum-and-bass'], [/synthwave|retro|80s/, 'synthwave'],
    [/lofi|lo.?fi|hip.?hop/, 'lofi-hiphop'], [/future.?bass|edm/, 'future-bass'], [/house|techno|4.?on/, 'house'],
  ];
  for (const [re, id] of hints) if (re.test(text) || re.test(n)) return id;
  return 'medium-swing';
}

/** Distribute compact chord tokens across `slots`, keeping musical half-bar placement. */
export function compactTokensToCells(tokens: string[], slots: number): string[] {
  const cells = new Array<string>(slots).fill('');
  const list = tokens.slice(0, slots);
  const k = list.length;
  if (k === 0) return cells;
  if (k === slots) {
    list.forEach((t, i) => { cells[i] = t; });
    return cells;
  }
  if (k === 2) {
    // Two chord changes: beat 1 and the second half of the bar (4/4 → beat 3, 3/4 → beat 3).
    cells[0] = list[0];
    cells[slots >= 4 ? Math.floor(slots / 2) : slots - 1] = list[1];
    return cells;
  }
  for (let i = 0; i < k; i += 1) {
    const slot = Math.min(slots - 1, Math.floor((i * slots) / k));
    cells[slot] = list[i];
  }
  return cells;
}

/**
 * Convert a fixed-cell measure (e.g. four iReal cells) into our slot grid.
 * When the source already has exactly `slots` cells, positions are preserved.
 */
export function cellsToSlotGrid(sourceCells: string[], slots: number): string[] {
  if (sourceCells.length === slots) {
    return sourceCells.map((c) => c.trim());
  }
  const tokens = sourceCells.map((c) => c.trim()).filter((c) => c.length > 0);
  return compactTokensToCells(tokens, slots);
}

export function soundingKey(score: Score, keyOffset = 0): KeySignature {
  return transposeKey(score.key, keyOffset);
}

/**
 * Return a clone of the score transposed into its sounding key with smart
 * enharmonic spelling. Used by every chart (symbol-based) exporter.
 */
export function transposedScoreForExport(score: Score, keyOffset = 0, spelling: AccidentalPreference = 'auto'): Score {
  const out = cloneScore(score);
  if (!keyOffset) return out;
  const originalKey = score.key;
  out.key = transposeKey(originalKey, keyOffset);
  for (const bar of out.bars) {
    bar.cells = bar.cells.map((cell) => {
      const t = cell.trim();
      if (!t) return '';
      try {
        return displayChordText(t, keyOffset, originalKey, spelling);
      } catch {
        return cell;
      }
    });
  }
  return out;
}

export function parseTimeSigToken(raw: string | null | undefined): TimeSignature | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/\s+/g, '');
  const m = /^(\d{1,2})\/(\d{1,2})$/.exec(cleaned);
  if (!m) return null;
  const sig = `${m[1]}/${m[2]}`;
  return isTimeSignature(sig) ? sig : null;
}

export function slotsOf(sig: TimeSignature): number {
  return slotCountFor(sig);
}

export function sanitizeFilename(raw: string, fallback = 'chordband-chart'): string {
  const t = (raw || '').trim().replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/\s+/g, ' ').slice(0, 80).trim();
  return t || fallback;
}

/** Format a bar index (0-based) as a human bar number. */
export function barLabel(index: number): string {
  return String(index + 1);
}

/** Helper for exports that need plain chord symbols without push/rest modifiers. */
export function stripChordModifiers(text: string): { base: string; push: 0 | 1 | 2; rest: 0 | 1 | 2 | 3 } {
  let s = (text || '').trim();
  let push: 0 | 1 | 2 = 0;
  let rest: 0 | 1 | 2 | 3 = 0;
  if (s.startsWith('^^')) { push = 2; s = s.slice(2); }
  else if (s.startsWith('^')) { push = 1; s = s.slice(1); }
  if (s.endsWith('...')) { rest = 3; s = s.slice(0, -3); }
  else if (s.endsWith('..')) { rest = 2; s = s.slice(0, -2); }
  else if (s.endsWith('.')) { rest = 1; s = s.slice(0, -1); }
  return { base: s.trim(), push, rest };
}
