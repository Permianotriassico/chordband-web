/**
 * ChordPro (`.cho`) export / import.
 *
 * Standard metadata directives + a 4-bar-per-line chord grid:
 *   {title: City Lights}
 *   {artist: ChordBand Web}
 *   {key: G}
 *   {tempo: 112}
 *   {time: 4/4}
 *
 *   | [G] [D/G] | [C/G] [D/G] | [Em7] | [C69] |
 *
 * Compatible with MobileSheets, OnSong and other ChordPro viewers.
 */
import { clampBpm, slotCountFor, type Score, type TimeSignature } from '../core/types';
import { createBar, createEmptyScore } from '../core/scoreUtils';
import { keyName, type AccidentalPreference } from '../core/pitch';
import type { StyleId } from '../styles/catalog';
import {
  compactTokensToCells, parseKeyToken, parseTimeSigToken, sanitizeFilename, styleIdFromName, transposedScoreForExport,
} from './common';
import { BAR_TOKENS_PER_LINE } from './constants';

export interface ChordProExportOptions {
  keyOffset?: number;
  spelling?: AccidentalPreference;
}

export function exportChordPro(score: Score, options: ChordProExportOptions = {}): string {
  const s = transposedScoreForExport(score, options.keyOffset ?? 0, options.spelling ?? 'auto');
  const lines: string[] = [];
  const clean = (v: string) => (v || '').replace(/[\r\n{}]+/g, ' ').trim();
  lines.push(`{title: ${clean(s.title)}}`);
  if (s.composer.trim()) lines.push(`{artist: ${clean(s.composer)}}`);
  lines.push(`{key: ${keyName(s.key.tonic, s.key.mode, 'auto')}}`);
  lines.push(`{tempo: ${s.bpm}}`);
  lines.push(`{time: ${s.timeSig}}`);
  if (s.formNote.trim()) lines.push(`{comment: Form ${clean(s.formNote)}}`);
  lines.push('');

  for (let start = 0; start < s.bars.length; start += BAR_TOKENS_PER_LINE) {
    const chunk = s.bars.slice(start, start + BAR_TOKENS_PER_LINE);
    const barTexts = chunk.map((bar) => {
      const tokens = bar.cells.map((c) => c.trim()).filter((c) => c.length > 0);
      return tokens.map((t) => `[${t}]`).join(' ');
    });
    lines.push(`| ${barTexts.join(' | ')} |`);
  }
  return `${lines.join('\n')}\n`;
}

export interface ChordProImportOptions {
  styleId?: StyleId;
  bpm?: number;
  timeSig?: TimeSignature;
}

export function importChordPro(text: string, base: ChordProImportOptions = {}): Score {
  const rawLines = (text || '').replace(/\r\n?/g, '\n').split('\n');
  const meta: Record<string, string> = {};
  const chordLines: string[] = [];
  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const dir = /^\{([^:}]+)(?::\s*([^}]*))?\}$/.exec(trimmed);
    if (dir) {
      const k = dir[1].trim().toLowerCase();
      const v = (dir[2] ?? '').trim();
      if (k === 'comment' || k === 'c' || k === 'ci') {
        const form = /^form\s*:?\s*(.*)$/i.exec(v);
        if (form) meta.form = form[1].trim();
        continue;
      }
      if (k === 'title' || k === 't') meta.title = v;
      else if (k === 'artist' || k === 'composer' || k === 'subtitle' || k === 'st') meta.artist = meta.artist ?? v;
      else if (k === 'key') meta.key = v;
      else if (k === 'tempo' || k === 'bpm') meta.tempo = v;
      else if (k === 'time' || k === 'timesig') meta.time = v;
      continue;
    }
    if (trimmed.includes('[') || trimmed.includes('|')) chordLines.push(trimmed);
  }

  const timeSig: TimeSignature = parseTimeSigToken(meta.time) ?? parseTimeSigToken(base.timeSig) ?? '4/4';
  const slots = slotCountFor(timeSig);
  const bpmRaw = meta.tempo ? parseInt(meta.tempo, 10) : NaN;
  const bpm = clampBpm(Number.isFinite(bpmRaw) ? bpmRaw : (base.bpm ?? 120));
  const title = meta.title || 'Untitled Chart';
  const composer = meta.artist || '';
  const key = parseKeyToken(meta.key, { tonic: 0, mode: 'major' });
  const styleId: StyleId = base.styleId ?? styleIdFromName('medium-swing');
  const score = createEmptyScore(0, { title, composer, key, bpm, styleId, timeSig, formNote: meta.form || '' });

  const bars: Score['bars'] = [];
  for (const line of chordLines) {
    let segments = line.split('|');
    if (segments.length === 1 && !line.includes('|')) {
      // One bar per line without pipes.
      segments = [line];
    } else {
      if (segments.length > 0 && segments[0].trim() === '') segments.shift();
      if (segments.length > 0 && segments[segments.length - 1].trim() === '') segments.pop();
    }
    for (const segment of segments) {
      const tokens: string[] = [];
      const re = /\[([^\]]*)\]/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(segment)) !== null) {
        const tok = m[1].trim();
        if (tok) tokens.push(tok);
      }
      bars.push(createBar(compactTokensToCells(tokens, slots)));
    }
  }
  if (bars.length === 0) bars.push(createBar(new Array<string>(slots).fill('')));
  score.bars = bars;
  return score;
}

export function chordProFilename(score: Score): string {
  return `${sanitizeFilename(score.title)}.cho`;
}
