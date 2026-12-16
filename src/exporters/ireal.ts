/**
 * Community `irealb://` chord-chart interoperability (independent implementation).
 *
 * URL shape: irealb://Title=Composer=Style=Key=n=<ObfuscatedChordData>
 * The chord body follows the publicly documented community format: a magic
 * prefix plus a symmetric byte shuffle over leading 50-character segments.
 * Anticipations (^ / ^^) cannot be represented in this format and are stripped
 * onto their nominal beat (the count is reported for the export dialog).
 */
import { tryParseChord } from '../core/chordParser';
import { keyName, type AccidentalPreference, type KeySignature } from '../core/pitch';
import { createBar, createEmptyScore } from '../core/scoreUtils';
import {
  isTimeSignature, slotCountFor, type Score, type TimeSignature, clampBpm,
} from '../core/types';
import { getStyleMeta, STYLE_CATALOG, type StyleId } from '../styles/catalog';
import {
  cellsToSlotGrid, compactTokensToCells, parseKeyToken, sanitizeFilename,
  stripChordModifiers, styleIdFromName, transposedScoreForExport,
} from './common';
import { IREAL_HUSSLE_SEGMENT, IREAL_MAGIC, IREAL_MAX_BARS_PER_PART, APP_EXPORT_NAME } from './constants';

const TS_TO_TOKEN: Record<TimeSignature, string> = {
  '4/4': 'T44', '3/4': 'T34', '2/4': 'T24', '6/8': 'T68', '12/8': 'T128', '5/4': 'T54',
};
const TOKEN_TO_TS: Record<string, TimeSignature> = {
  T44: '4/4', T34: '3/4', T24: '2/4', T68: '6/8', T128: '12/8', T54: '5/4',
};
const SECTION_TO_IREAL: Record<string, string> = {
  in: 'i', A: 'A', B: 'B', C: 'C', D: 'D', V: 'V', Segno: 'S', Coda: 'Q',
};
const IREAL_TO_SECTION: Record<string, string> = {
  i: 'in', in: 'in', A: 'A', B: 'B', C: 'C', D: 'D', V: 'V', S: 'Segno', Q: 'Coda',
};

function reverseString(s: string): string {
  return s.split('').reverse().join('');
}

/**
 * Symmetric byte shuffle over leading 50-character segments. Segments shorter
 * than 50 characters (the tail) are left untouched; running it twice restores
 * the original string.
 */
export function hussle(input: string): string {
  let rest = input;
  let out = '';
  while (rest.length > IREAL_HUSSLE_SEGMENT) {
    const seg = rest.slice(0, IREAL_HUSSLE_SEGMENT);
    rest = rest.slice(IREAL_HUSSLE_SEGMENT);
    if (rest.length < 2) {
      out += seg;
      continue;
    }
    out +=
      reverseString(seg.slice(45, 50)) +
      seg.slice(5, 10) +
      reverseString(seg.slice(26, 40)) +
      seg.slice(24, 26) +
      reverseString(seg.slice(10, 24)) +
      seg.slice(40, 45) +
      reverseString(seg.slice(0, 5));
  }
  return out + rest;
}

/** Obfuscate a plain progression body (literal substitutions + hussle + magic prefix). */
export function obfuscateIrealBody(plain: string): string {
  let t = plain;
  t = t.split('   ').join('XyQ');
  t = t.split(' |').join('LZ');
  t = t.split('| x').join('Kcl');
  return IREAL_MAGIC + hussle(t);
}

/** Reverse of {@link obfuscateIrealBody}; accepts payloads with or without the magic prefix. */
export function deobfuscateIrealBody(payload: string): string {
  let t = payload;
  if (t.startsWith(IREAL_MAGIC)) t = t.slice(IREAL_MAGIC.length);
  t = hussle(t);
  t = t.split('XyQ').join('   ');
  t = t.split('LZ').join(' |');
  t = t.split('Kcl').join('| x');
  return t;
}

/** Convert one of our chord symbols to the iReal-flavoured symbol. */
export function toIrealChordSymbol(text: string): string {
  const raw = (text || '').trim();
  if (!raw) return '';
  const parsed = tryParseChord(raw);
  if (parsed) {
    if (parsed.special === 'repeat') return 'x';
    if (parsed.special === 'nc' || parsed.root === null) return 'n';
  }
  const { base } = stripChordModifiers(raw);
  if (!base) return 'n';
  if (/^(n\.?c\.?|nc)$/i.test(base)) return 'n';
  if (base === '%') return 'x';
  let out = base;
  out = out.replace(/mMaj/g, '-^');
  out = out.replace(/maj/g, '^');
  out = out.replace(/m7b5/g, 'h7');
  out = out.replace(/dim/g, 'o');
  out = out.replace(/aug/g, '+');
  out = out.replace(/m/g, '-');
  return out;
}

/** Convert an iReal-flavoured chord symbol back to ChordBand syntax. */
export function fromIrealChordSymbol(token: string): string {
  let s = (token || '').trim();
  if (!s) return '';
  const lower = s.toLowerCase();
  if (lower === 'n' || lower === 'nc' || lower === 'n.c.' || lower === 't') return 'N.C.';
  if (lower === 'x' || lower === 'r') return '%';
  s = s.replace(/\s+/g, '');
  // Strip alternate-chord parentheses / small-chord markers if present.
  s = s.replace(/^[(*]+/, '').replace(/[)*]+$/, '');
  s = s.replace(/-(\^)/g, 'mMaj');
  s = s.replace(/\^/g, 'maj');
  if (/maj$/.test(s)) s += '7';
  s = s.replace(/-/g, 'm');
  s = s.replace(/h7/g, 'm7b5');
  s = s.replace(/h(?!\d)/g, 'm7b5');
  s = s.replace(/o7/g, 'dim7');
  s = s.replace(/o(?!\d)/g, 'dim');
  s = s.replace(/\+/g, 'aug');
  // iReal sometimes uses "sus" for sus4 and "69" for 6/9 — both parse directly.
  return s;
}

function keyToIrealField(key: KeySignature): string {
  const name = keyName(key.tonic, key.mode, 'auto');
  if (key.mode === 'major') return name;
  // iReal convention: minor keys are written with a trailing dash (Am -> A-).
  return name.endsWith('m') ? `${name.slice(0, -1)}-` : name;
}

function encodeField(s: string): string {
  return encodeURIComponent((s || '').replace(/[\r\n]+/g, ' ').trim());
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export interface IrealPart {
  index: number;
  title: string;
  body: string;
  url: string;
  bars: number;
  degradedPushCount: number;
  keyField: string;
}

export interface IrealBuildOptions {
  keyOffset?: number;
  spelling?: AccidentalPreference;
  /** Auto-split charts longer than 48 bars into (Part 1), (Part 2)… (default true). */
  splitLong?: boolean;
  maxBarsPerPart?: number;
  styleNameOverride?: string;
}

export interface IrealBuildResult {
  parts: IrealPart[];
  /** Sum of ^ / ^^ markers that were snapped to their nominal beat. */
  degradedPushCount: number;
  split: boolean;
  totalBars: number;
  wasLong: boolean;
}

/** Encode a (transposed) score body into the plain iReal chord text. */
export function scoreToIrealPlain(score: Score): { plain: string; degradedPushCount: number } {
  let out = '';
  let degradedPushCount = 0;
  let prevTs: TimeSignature | null = null;
  const globalTs = isTimeSignature(score.timeSig) ? score.timeSig : '4/4';
  for (let i = 0; i < score.bars.length; i += 1) {
    const bar = score.bars[i];
    const ts: TimeSignature = bar.timeSig ?? globalTs;
    const slots = slotCountFor(ts);
    const cells = bar.cells.slice(0, slots).map((c) => c.trim());
    while (cells.length < slots) cells.push('');

    // Count pushes, then strip all modifiers (push, rest, shot, hold).
    for (const c of cells) {
      if (!c) continue;
      const { base, push } = stripChordModifiers(c);
      if (push > 0) degradedPushCount += 1;
      void base;
    }
    const irealCells = cells.map((c) => {
      if (!c) return ' ';
      const sym = toIrealChordSymbol(c);
      return sym || ' ';
    });

    // Standard four cells per measure (iReal's 16-cell/line layout => 4 bars/line).
    let cellText: string;
    if (slots > 4) {
      // 5/4: pack five cells at small size; our importer understands s…l.
      cellText = `s${irealCells.join(',')}l`;
    } else if (slots === 4) {
      cellText = irealCells.join(',');
    } else {
      const tokens = irealCells.map((c) => c.trim()).filter((c) => c.length > 0);
      const four = compactTokensToCells(tokens, 4).map((c) => (c ? c : ' '));
      cellText = four.join(',');
    }

    let seg = '';
    if (bar.section && SECTION_TO_IREAL[bar.section]) seg += `*${SECTION_TO_IREAL[bar.section]}`;
    const repeatStart = !!bar.repeatStart;
    if (repeatStart) seg += '{';
    else if (i === 0) seg += '[';
    else if (bar.section) seg += '[';
    if (i === 0 || ts !== prevTs) {
      seg += TS_TO_TOKEN[ts];
      prevTs = ts;
    }
    if (bar.ending === 1) seg += 'N1';
    else if (bar.ending === 2) seg += 'N2';
    seg += cellText;
    if (bar.repeatEnd) seg += '}';
    else if (bar.barline === 'double') seg += ']';
    else if (bar.barline === 'final' || i === score.bars.length - 1) seg += 'Z';
    else seg += '|';
    out += seg;
  }
  return { plain: out, degradedPushCount };
}

function buildUrlFor(title: string, composer: string, styleName: string, keyField: string, obfuscated: string): string {
  return `irealb://${[title, composer, styleName, keyField, 'n', obfuscated].map(encodeField).join('=')}`;
}

/**
 * Build one or more iReal-compatible parts/links. Charts over 48 bars are
 * automatically split (unless `splitLong: false`).
 */
export function buildIrealParts(score: Score, options: IrealBuildOptions = {}): IrealBuildResult {
  const keyOffset = options.keyOffset ?? 0;
  const transposed = transposedScoreForExport(score, keyOffset, options.spelling ?? 'auto');
  const maxBars = Math.max(1, options.maxBarsPerPart ?? IREAL_MAX_BARS_PER_PART);
  const wasLong = transposed.bars.length > maxBars;
  const split = wasLong && options.splitLong !== false;
  const meta = getStyleMeta(transposed.styleId);
  const styleName = options.styleNameOverride ?? meta.name;
  const keyField = keyToIrealField(transposed.key);
  const baseTitle = transposed.title.trim() || 'Untitled';

  const chunks: Array<{ title: string; bars: Score['bars'] }> = [];
  if (split) {
    for (let start = 0, idx = 1; start < transposed.bars.length; start += maxBars, idx += 1) {
      chunks.push({ title: `${baseTitle} (Part ${idx})`, bars: transposed.bars.slice(start, start + maxBars) });
    }
  } else {
    chunks.push({ title: baseTitle, bars: transposed.bars });
  }

  let degradedPushCount = 0;
  const parts: IrealPart[] = chunks.map((chunk, i) => {
    const partScore: Score = { ...transposed, title: chunk.title, bars: chunk.bars };
    const { plain, degradedPushCount: deg } = scoreToIrealPlain(partScore);
    degradedPushCount += deg;
    const obfuscated = obfuscateIrealBody(plain);
    const url = buildUrlFor(chunk.title, transposed.composer || '', styleName, keyField, obfuscated);
    return { index: i, title: chunk.title, body: plain, url, bars: chunk.bars.length, degradedPushCount: deg, keyField };
  });

  return { parts, degradedPushCount, split, totalBars: transposed.bars.length, wasLong };
}

// ── Importing ───────────────────────────────────────────────────────────────
export interface IrealDecoded {
  title: string;
  composer: string;
  styleName: string;
  styleId: StyleId;
  keyField: string;
  key: KeySignature;
  payload: string;
  plain: string;
}

/** Parse the fields and deobfuscate the body of an `irealb://` link. */
export function decodeIrealUrl(url: string): IrealDecoded {
  const match = /irealb?(?:ook)?:\/\/[^\s"'<>]+/i.exec(url || '');
  if (!match) throw new Error('未找到 irealb:// 链接');
  const raw = match[0].replace(/^irealb?(?:ook)?:\/\//i, '');
  const rawParts = raw.split('=');
  if (rawParts.length < 6) throw new Error('irealb:// 链接字段不足');
  const parts = rawParts.map(safeDecode);
  let title: string;
  let composer: string;
  let styleName: string;
  let keyField: string;
  let payload: string;
  if (rawParts.length === 6 && parts[4] === 'n') {
    [title, composer, styleName, keyField] = parts;
    payload = parts[5];
  } else if (rawParts.length >= 7) {
    // 7–9 field modern layout: title=composer==style=key==body…
    title = parts[0];
    composer = parts[1];
    styleName = parts[3] || parts[2] || '';
    keyField = parts[4] || '';
    payload = parts[parts.length - 1];
  } else {
    [title, composer, styleName, keyField] = parts;
    payload = parts[5];
  }
  const plain = deobfuscateIrealBody(payload);
  return {
    title: title.trim() || 'Untitled Chart',
    composer: (composer || '').trim(),
    styleName: (styleName || '').trim(),
    styleId: styleIdFromName(styleName),
    keyField: (keyField || '').trim(),
    key: parseKeyToken(keyField, { tonic: 0, mode: 'major' }),
    payload,
    plain,
  };
}

interface RawIrealBar {
  cells: string[];
  ts: TimeSignature;
  repeatStart: boolean;
  repeatEnd: boolean;
  ending?: 1 | 2;
  close: string;
  section?: string;
}

function parseIrealCells(text: string): string[] {
  let body = text.trim();
  if (!body) return [];
  // Small-chord packed measure: sChord,Chord,...l
  if (body.startsWith('s') && body.endsWith('l') && body.length > 2) {
    body = body.slice(1, -1);
  }
  return body.split(',').map((c) => c.trim());
}

function parseIrealPlainBody(plain: string): RawIrealBar[] {
  const bars: RawIrealBar[] = [];
  let body = '';
  let pendingSection: string | undefined;
  let pendingRepeatStart = false;
  let pendingEnding: 1 | 2 | undefined;
  let pendingTs: TimeSignature | undefined;
  let currentTs: TimeSignature = '4/4';
  let i = 0;
  const s = plain || '';

  const atMarkerPosition = () => body.trim().length === 0;

  const finalize = (close: string) => {
    const cellText = body;
    body = '';
    const cells = parseIrealCells(cellText);
    const ts = pendingTs ?? currentTs;
    currentTs = ts;
    const slotCount = slotCountFor(ts);
    const grid = cells.length === 0
      ? new Array<string>(slotCount).fill('')
      : cellsToSlotGrid(cells, slotCount).map((c) => fromIrealChordSymbol(c));
    bars.push({
      cells: grid,
      ts,
      repeatStart: pendingRepeatStart,
      repeatEnd: close === '}',
      ending: pendingEnding,
      close,
      section: pendingSection,
    });
    pendingSection = undefined;
    pendingRepeatStart = false;
    pendingEnding = undefined;
    pendingTs = undefined;
  };

  while (i < s.length) {
    const ch = s[i];
    if (ch === '\r' || ch === '\n') { i += 1; continue; }

    // Leading whitespace before a bar/marker is layout noise, not an empty cell.
    if (atMarkerPosition() && (ch === ' ' || ch === '\t')) { i += 1; continue; }

    if (ch === '<') {
      const end = s.indexOf('>', i);
      i = end >= 0 ? end + 1 : s.length;
      continue;
    }

    if (atMarkerPosition() && ch === '*') {
      const m = /^\*([A-Za-z]+)/.exec(s.slice(i));
      if (m) {
        const code = m[1];
        const mapped = IREAL_TO_SECTION[code] ?? IREAL_TO_SECTION[code.slice(0, 1)] ?? code;
        pendingSection = mapped;
        i += m[0].length;
        continue;
      }
    }
    if (atMarkerPosition() && (ch === 'T' || ch === 't')) {
      const m = /^[Tt](\d{2,3})/.exec(s.slice(i));
      if (m) {
        const tok = `T${m[1]}`;
        if (TOKEN_TO_TS[tok]) pendingTs = TOKEN_TO_TS[tok];
        i += m[0].length;
        continue;
      }
    }
    if (atMarkerPosition() && ch === 'N') {
      const m = /^N([12])/.exec(s.slice(i));
      if (m) {
        pendingEnding = m[1] === '1' ? 1 : 2;
        i += m[0].length;
        continue;
      }
    }
    if (atMarkerPosition() && (ch === 'S' || ch === 'Q')) {
      // Segno / coda signs are not bar content.
      i += 1;
      continue;
    }

    if (ch === '|' || ch === '{' || ch === '[' || ch === '}' || ch === ']' || ch === 'Z') {
      if (ch === '{') {
        if (body.trim().length > 0) finalize('|');
        pendingRepeatStart = true;
        i += 1;
        continue;
      }
      if (ch === '[') {
        if (body.trim().length > 0) finalize('|');
        i += 1;
        continue;
      }
      if (ch === '|') {
        if (body.trim().length > 0 || pendingSection || pendingRepeatStart || pendingEnding || pendingTs) {
          finalize('|');
        }
        i += 1;
        continue;
      }
      if (body.trim().length > 0 || pendingSection || pendingRepeatStart || pendingEnding || pendingTs) {
        finalize(ch);
      }
      i += 1;
      continue;
    }

    body += ch;
    i += 1;
  }
  if (body.trim().length > 0 || pendingSection || pendingRepeatStart || pendingEnding || pendingTs) {
    finalize('|');
  }
  return bars;
}

function barsToScore(decoded: IrealDecoded, meta?: { bpm?: number }): Score {
  const rawBars = parseIrealPlainBody(decoded.plain);
  const styleMeta = getStyleMeta(decoded.styleId);
  const globalTs: TimeSignature = rawBars[0]?.ts ?? '4/4';
  const score = createEmptyScore(0, {
    title: decoded.title,
    composer: decoded.composer,
    key: decoded.key,
    bpm: clampBpm(meta?.bpm ?? styleMeta.bpm),
    styleId: decoded.styleId,
    timeSig: globalTs,
    formNote: '',
  });
  if (rawBars.length === 0) {
    score.bars = [createBar(new Array<string>(slotCountFor(globalTs)).fill(''))];
    return score;
  }
  score.bars = rawBars.map((rb) => {
    const bar = createBar(rb.cells);
    if (rb.ts !== globalTs) bar.timeSig = rb.ts;
    if (rb.repeatStart) bar.repeatStart = true;
    if (rb.repeatEnd) bar.repeatEnd = true;
    if (rb.ending) bar.ending = rb.ending;
    if (rb.section) bar.section = rb.section;
    if (rb.close === '}') bar.repeatEnd = true;
    else if (rb.close === ']') bar.barline = 'double';
    else if (rb.close === 'Z') bar.barline = 'final';
    return bar;
  });
  return score;
}

/** Decode a single `irealb://` URL into a Score. */
export function irealUrlToScore(url: string): Score {
  return barsToScore(decodeIrealUrl(url));
}

/** Extract all `irealb://` links from an HTML playlist / text blob. */
export function extractIrealUrls(input: string): string[] {
  const text = (input || '').replace(/&amp;/g, '&');
  const urls: string[] = [];
  const re = /irealb?(?:ook)?:\/\/[^\s"'<>]+/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const u = m[0].replace(/[),.;]+$/, '');
    if (!urls.includes(u)) urls.push(u);
  }
  return urls;
}

/** Parse every song link in an HTML playlist, returning one Score per link. */
export function irealHtmlToScores(html: string): Score[] {
  return extractIrealUrls(html).map((u) => irealUrlToScore(u));
}

/**
 * Import from a pasted `irealb://` link or an HTML playlist. Multi-part
 * playlists (`Title (Part 1)`, `(Part 2)`…) are rejoined into one chart.
 */
export function irealInputToScore(input: string): { score: Score; partCount: number } {
  const urls = extractIrealUrls(input);
  if (urls.length === 0) throw new Error('未找到 irealb:// 链接');
  const decoded = urls.map((u) => decodeIrealUrl(u));
  const scores = decoded.map((d) => barsToScore(d));
  if (scores.length === 1) return { score: scores[0], partCount: 1 };
  // Rejoin numbered parts when titles match apart from the " (Part N)" suffix.
  const baseOf = (t: string) => t.replace(/\s*\(Part\s*\d+\)\s*$/i, '').trim();
  const base = baseOf(scores[0].title);
  const sameSet = scores.every((s) => baseOf(s.title) === base);
  if (!sameSet) return { score: scores[0], partCount: scores.length };
  const merged: Score = { ...scores[0], title: base, bars: [] };
  const globalTs = scores[0].timeSig;
  for (const s of scores) {
    for (const bar of s.bars) {
      const b = { ...bar, cells: [...bar.cells], scopes: bar.scopes ? [...bar.scopes] : undefined };
      if (!b.timeSig && s.timeSig !== globalTs) b.timeSig = s.timeSig;
      merged.bars.push(b);
    }
  }
  return { score: merged, partCount: scores.length };
}

// ── HTML playlist ───────────────────────────────────────────────────────────
function escapeHtml(s: string): string {
  return (s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Build a playlist HTML document containing standard `<a href="irealb://…">` links. */
export function buildIrealHtml(parts: IrealPart[], playlistTitle = 'ChordBand Web Playlist'): string {
  const items = parts.map((p) => `    <li><a href="${escapeHtml(p.url)}">${escapeHtml(p.title)}</a><span class="meta">${p.bars} bars${p.degradedPushCount ? ` · ${p.degradedPushCount} push(es) flattened` : ''}</span></li>`).join('\n');
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(playlistTitle)}</title>
  <style>
    body { font-family: -apple-system, "Segoe UI", sans-serif; background:#0d0f14; color:#f5f7fb; margin:0; padding:28px 18px; }
    main { max-width: 720px; margin: 0 auto; }
    h1 { font-size: 20px; margin: 0 0 6px; }
    p.note { color:#9aa3b2; font-size: 12px; line-height:1.6; margin: 0 0 18px; }
    ol { list-style: none; padding: 0; margin: 0; display: grid; gap: 10px; }
    li { display:flex; align-items:center; justify-content:space-between; gap: 12px; background:#161a22; border:1px solid #262c38; border-radius: 12px; padding: 12px 14px; }
    a { color:#ffb547; font-weight:700; text-decoration:none; font-size: 15px; }
    a:hover { text-decoration: underline; }
    .meta { color:#8b94a5; font-size: 11px; white-space:nowrap; }
  </style>
</head>
<body>
<main>
  <h1>${escapeHtml(playlistTitle)}</h1>
  <p class="note">Generated by ${APP_EXPORT_NAME}. Tap a chart title on a device with the compatible chart app installed to import it. ${parts.length} chart(s).</p>
  <ol>
${items}
  </ol>
</main>
</body>
</html>
`;
}

export function irealHtmlFilename(score: Score): string {
  return `${sanitizeFilename(score.title)}.html`;
}

/** All style names in the catalog (used by importers/tests). */
export const IREAL_STYLE_NAMES: readonly string[] = STYLE_CATALOG.map((s) => s.name);
