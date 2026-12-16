/**
 * Plain-text chord chart format (`.txt`).
 *
 *   # Title: Autumn Steps
 *   # Key: C
 *   # BPM: 112
 *   # Time: 4/4
 *   | G  D/G | C/G  D/G | Am7  D7 | G |
 *
 * Four bars per line. A bar lists its chord changes in order; the importer
 * spreads two chords over the half-bar positions (beats 1 & 3 in 4/4).
 */
import { clampBpm, slotCountFor, type Score, type TimeSignature } from '../core/types';
import { createBar, createEmptyScore } from '../core/scoreUtils';
import { keyName, type AccidentalPreference } from '../core/pitch';
import { STYLE_CATALOG, isStyleId, type StyleId } from '../styles/catalog';
import {
  compactTokensToCells, parseKeyToken, parseTimeSigToken, styleIdFromName,
  transposedScoreForExport, sanitizeFilename,
} from './common';
import { BAR_TOKENS_PER_LINE } from './constants';

export interface TextExportOptions {
  keyOffset?: number;
  spelling?: AccidentalPreference;
}

function cleanLineValue(v: string): string {
  return (v || '').replace(/[\r\n]+/g, ' ').trim();
}

export function exportText(score: Score, options: TextExportOptions = {}): string {
  const s = transposedScoreForExport(score, options.keyOffset ?? 0, options.spelling ?? 'auto');
  const lines: string[] = [];
  lines.push(`# Title: ${cleanLineValue(s.title)}`);
  lines.push(`# Composer: ${cleanLineValue(s.composer)}`);
  lines.push(`# Key: ${keyName(s.key.tonic, s.key.mode, 'auto')}`);
  lines.push(`# BPM: ${s.bpm}`);
  lines.push(`# Style: ${s.styleId}`);
  lines.push(`# Time: ${s.timeSig}`);
  if (s.formNote.trim()) lines.push(`# Form: ${cleanLineValue(s.formNote)}`);
  s.bars.forEach((bar, i) => {
    if (bar.section) lines.push(`# Section: ${i + 1}=${cleanLineValue(bar.section)}`);
  });
  lines.push('');

  // 4 bars per line. Empty bars are kept as an empty segment between pipes.
  for (let start = 0; start < s.bars.length; start += BAR_TOKENS_PER_LINE) {
    const chunk = s.bars.slice(start, start + BAR_TOKENS_PER_LINE);
    const barTexts = chunk.map((bar) => {
      const tokens = bar.cells
        .map((c) => c.trim())
        .filter((c) => c.length > 0);
      return tokens.join('  ');
    });
    lines.push(`| ${barTexts.join(' | ')} |`);
  }
  return `${lines.join('\n')}\n`;
}

export interface TextImportOptions {
  title?: string;
  composer?: string;
  key?: Score['key'];
  bpm?: number;
  styleId?: StyleId;
  timeSig?: TimeSignature;
  formNote?: string;
}

export function importText(text: string, base: TextImportOptions = {}): Score {
  const rawLines = (text || '').replace(/\r\n?/g, '\n').split('\n');
  const header: Record<string, string> = {};
  const sections = new Map<number, string>();
  const bodyLines: string[] = [];

  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('#')) {
      const m = /^#\s*([A-Za-z]+)\s*:\s*(.*)$/.exec(trimmed);
      if (!m) continue;
      const key = m[1].toLowerCase();
      const value = m[2].trim();
      if (key === 'section') {
        const sm = /^(\d+)\s*=\s*(.+)$/.exec(value);
        if (sm) {
          const idx = parseInt(sm[1], 10) - 1;
          if (idx >= 0) sections.set(idx, sm[2].trim());
        }
      } else {
        header[key] = value;
      }
      continue;
    }
    if (trimmed.includes('|')) bodyLines.push(trimmed);
  }

  const timeSig: TimeSignature = parseTimeSigToken(header.time) ?? parseTimeSigToken(base.timeSig) ?? '4/4';
  const slots = slotCountFor(timeSig);
  const bpmRaw = header.bpm ? parseInt(header.bpm, 10) : NaN;
  const bpm = clampBpm(Number.isFinite(bpmRaw) ? bpmRaw : (base.bpm ?? 120));
  const styleRaw = header.style;
  const styleId: StyleId = styleRaw && isStyleId(styleRaw)
    ? styleRaw
    : styleRaw
      ? styleIdFromName(styleRaw)
      : (base.styleId ?? 'medium-swing');
  const key = parseKeyToken(header.key, base.key ?? { tonic: 0, mode: 'major' });
  const title = header.title || base.title || 'Untitled Chart';
  const composer = header.composer ?? base.composer ?? '';
  const formNote = header.form || base.formNote || '';
  const score = createEmptyScore(0, { title, composer, key, bpm, styleId, timeSig, formNote });

  const bars: Score['bars'] = [];
  for (const line of bodyLines) {
    const segments = line.split('|');
    // A line is `| bar | bar | bar | bar |`; drop the empty outer segments.
    if (segments.length > 0 && segments[0].trim() === '') segments.shift();
    if (segments.length > 0 && segments[segments.length - 1].trim() === '') segments.pop();
    for (const segment of segments) {
      const tokens = segment.trim().length === 0 ? [] : segment.trim().split(/\s+/).filter(Boolean);
      const cells = compactTokensToCells(tokens, slots);
      const bar = createBar(cells);
      const idx = bars.length;
      const section = sections.get(idx);
      if (section) bar.section = section;
      bars.push(bar);
    }
  }
  if (bars.length === 0) bars.push(createBar(new Array<string>(slots).fill('')));
  score.bars = bars;
  return score;
}

export function textFilename(score: Score): string {
  return `${sanitizeFilename(score.title)}.txt`;
}

/** List of built-in style ids for importers that need defaults. */
export const TEXT_STYLE_IDS: readonly StyleId[] = STYLE_CATALOG.map((s) => s.id);
