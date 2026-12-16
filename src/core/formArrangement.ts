/**
 * Form-note arrangement engine.
 *
 * When a score has section markers (`in`, `A`, `B`, `C`, `D`, `V`, or custom
 * names) and a valid form script such as `A-A-B-A`, the written chart stays
 * compact while playback (realtime + MIDI + WAV) expands to A → A → B → A.
 *
 * A note is treated as an arrangement script only when it is a clean sequence
 * of existing, uniquely-named sections. Prose notes ("Through-composed · 200
 * bars") or references to missing/duplicated sections are kept as display
 * notes and playback falls back to written order.
 */
import type { Bar, Score } from './types';

export type FormReason =
  | ''
  | 'empty'
  | 'no-sections'
  | 'invalid-syntax'
  | 'unknown-section'
  | 'duplicate-sections'
  | 'too-long';

export interface FormArrangement {
  applied: boolean;
  /** Normalised script (e.g. `A-A-B-A`); empty when not an arrangement. */
  script: string;
  /** Expanded section order with display names (e.g. ['A','A','B','A']). */
  tokens: string[];
  writtenBars: number;
  /** Bars in the arrangement before internal repeats (equals writtenBars when not applied). */
  performedBars: number;
  reason: FormReason;
  /** Section name that could not be resolved (for helpful UI messages). */
  missingToken?: string;
  /** Maps each effective/arranged bar index to its original written bar index. */
  sourceOrder: number[];
  /** Score fed to the timeline compiler (expanded bars when applied, otherwise the original). */
  effectiveScore: Score;
}

export type FormSummary = Omit<FormArrangement, 'sourceOrder' | 'effectiveScore'>;

const MAX_PERFORMED_BARS = 2048;
const MAX_REPEAT_COUNT = 8;

function cloneBar(bar: Bar): Bar {
  const out: Bar = { ...bar, cells: [...bar.cells] };
  if (bar.scopes) out.scopes = [...bar.scopes];
  return out;
}

function normSectionName(raw: string): string {
  return raw.trim().normalize('NFKC').toLowerCase();
}

function displayName(raw: string): string {
  return raw.trim();
}

export function analyzeFormArrangement(score: Score): FormArrangement {
  const writtenBars = score.bars.length;
  const rawNote = (score.formNote || '').trim();

  const fallback = (reason: FormReason, extra: Partial<FormArrangement> = {}): FormArrangement => ({
    applied: false,
    script: '',
    tokens: [],
    writtenBars,
    performedBars: writtenBars,
    reason,
    sourceOrder: [],
    effectiveScore: score,
    ...extra,
  });

  if (!rawNote) return fallback('empty');

  // ── 1. Collect section blocks from the written bars ─────────────────────
  const firstSectionIdx = score.bars.findIndex((b) => typeof b.section === 'string' && b.section.trim().length > 0);
  if (firstSectionIdx < 0) return fallback('no-sections');

  const leadIndices: number[] = [];
  for (let i = 0; i < firstSectionIdx; i += 1) leadIndices.push(i);

  const blocks = new Map<string, number[]>();
  const names = new Map<string, string>();
  let duplicate = false;
  let currentKey: string | null = null;
  for (let i = firstSectionIdx; i < score.bars.length; i += 1) {
    const sec = score.bars[i].section;
    if (typeof sec === 'string' && sec.trim().length > 0) {
      const key = normSectionName(sec);
      if (blocks.has(key)) duplicate = true;
      else blocks.set(key, []);
      names.set(key, displayName(sec));
      currentKey = key;
    }
    if (currentKey) blocks.get(currentKey)?.push(i);
  }
  if (duplicate) return fallback('duplicate-sections', { script: rawNote });
  if (blocks.size === 0) return fallback('no-sections');

  // ── 2. Parse the form script ────────────────────────────────────────────
  // Parenthetical annotations like "(solo)" are descriptive only.
  const cleaned = rawNote.replace(/[（(][^）)]*[）)]/g, ' ');
  const rawTokens = cleaned
    .split(/[\s,，、;；>|/／\-–—→]+/u)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
  if (rawTokens.length === 0) return fallback('invalid-syntax', { script: rawNote });

  const resolveSection = (token: string): string | null => {
    const low = normSectionName(token);
    if (blocks.has(low)) return low;
    if (low === 'intro' || low === 'introduction') {
      if (blocks.has('in')) return 'in';
      if (blocks.has('intro')) return 'intro';
    }
    if (low === 'segno' && blocks.has('segno')) return 'segno';
    if (low === 'coda' && blocks.has('coda')) return 'coda';
    return null;
  };

  // Compact AABA / ABAB scripts (no separators): split into single letters only
  // when every letter is an existing single-letter section marker.
  let scriptTokens = rawTokens;
  if (rawTokens.length === 1) {
    const compact = rawTokens[0];
    if (compact.length >= 2 && /^[A-Za-z0-9]+$/.test(compact) && resolveSection(compact) === null) {
      const letters = compact.split('');
      if (letters.every((ch) => resolveSection(ch) !== null)) scriptTokens = letters;
    }
  }

  const parsedTokens: Array<{ base: string; count: number }> = [];
  for (const tok of scriptTokens) {
    const m = /^(.+?)(?:[×*]|[xX])(\d{1,2})$/.exec(tok);
    if (m && m[1].trim().length > 0) {
      const count = parseInt(m[2], 10);
      if (!Number.isFinite(count) || count < 1 || count > MAX_REPEAT_COUNT) {
        return fallback('invalid-syntax', { script: rawNote });
      }
      parsedTokens.push({ base: m[1].trim(), count });
    } else {
      parsedTokens.push({ base: tok, count: 1 });
    }
  }

  const expandedKeys: string[] = [];
  const scriptParts: string[] = [];
  for (const { base, count } of parsedTokens) {
    const key = resolveSection(base);
    if (!key) return fallback('unknown-section', { script: rawNote, missingToken: base });
    for (let r = 0; r < count; r += 1) expandedKeys.push(key);
    scriptParts.push(count > 1 ? `${names.get(key) ?? base}×${count}` : `${names.get(key) ?? base}`);
  }

  // ── 3. Compose the performance order ────────────────────────────────────
  const sourceOrder: number[] = [...leadIndices];
  const tokens: string[] = [];
  for (const key of expandedKeys) {
    const indices = blocks.get(key);
    if (!indices || indices.length === 0) continue;
    tokens.push(names.get(key) ?? key);
    sourceOrder.push(...indices);
  }
  if (sourceOrder.length === 0) return fallback('invalid-syntax', { script: rawNote });
  if (sourceOrder.length > MAX_PERFORMED_BARS) {
    return fallback('too-long', { script: rawNote });
  }

  const effectiveBars = sourceOrder.map((idx) => cloneBar(score.bars[idx]));
  const effectiveScore: Score = { ...score, bars: effectiveBars };
  const script = scriptParts.join('-');

  return {
    applied: true,
    script,
    tokens,
    writtenBars,
    performedBars: sourceOrder.length,
    reason: '',
    sourceOrder,
    effectiveScore,
  };
}

/** Compact summary for Timeline.form / UI status (without heavy internals). */
export function summarizeFormArrangement(info: FormArrangement, actualPlaybackBars?: number): FormSummary {
  return {
    applied: info.applied,
    script: info.script,
    tokens: [...info.tokens],
    writtenBars: info.writtenBars,
    performedBars: actualPlaybackBars ?? info.performedBars,
    reason: info.reason,
    ...(info.missingToken ? { missingToken: info.missingToken } : {}),
  };
}

/** Human-readable Chinese status text used by the score info modal. */
export function describeFormArrangement(info: FormSummary): string {
  if (info.applied) {
    const seq = info.tokens.join(' → ');
    if (info.performedBars === info.writtenBars) {
      return `曲式生效：按 ${seq} 演奏，共 ${info.performedBars} 小节（与写定谱面顺序一致）。`;
    }
    return `曲式生效：按 ${seq} 演奏，共 ${info.performedBars} 小节（写定谱面 ${info.writtenBars} 小节）。播放、MIDI 与 WAV 导出都会按此曲式展开。`;
  }
  switch (info.reason) {
    case 'empty':
      return '留空则按写定谱面从头到尾演奏。填写 A-A-B-A 这类段落脚本，并在小节设置里标记 A / B 等段落后，播放与 MIDI / WAV 会自动按曲式展开。';
    case 'no-sections':
      return '曲式未生效（仅作为备注显示）：谱面还没有段落标记。请点击小节号，在「段落」中给 A、B 段的首小节加上标记。';
    case 'duplicate-sections':
      return '曲式未生效（仅作为备注显示）：谱面中存在重复的段落名称，无法确定要重复哪一段。请保证每个段落标记只出现一次。';
    case 'unknown-section':
      return `曲式未生效（仅作为备注显示）：找不到段落「${info.missingToken ?? '?'}」的标记，或名称不匹配。请检查拼写，或在对应小节标记该段落。`;
    case 'too-long':
      return '曲式未生效：按该曲式展开后的演奏小节数过多，请减少重复次数。';
    case 'invalid-syntax':
    default:
      return '曲式未生效（仅作为备注显示）：请使用如 A-A-B-A、intro-A-A-B-A×2 这样的纯段落序列，多个段落用「-」分隔。';
  }
}
