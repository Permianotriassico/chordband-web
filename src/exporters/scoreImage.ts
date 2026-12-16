/**
 * High-resolution PNG & printable A4 PDF chord-chart overview.
 * 4 bars per row, large chord type, slash basses, push/rest badges, section
 * marks, repeats/endings and the form note. Two palettes: print (white, ink
 * saving) and stage (dark, high contrast).
 */
import { keyName, type AccidentalPreference } from '../core/pitch';
import { getStyleMeta } from '../styles/catalog';
import { timeSigInfo, type Score, type TimeSignature } from '../core/types';
import { APP_EXPORT_NAME } from './constants';
import { sanitizeFilename, transposedScoreForExport } from './common';

export type ChartTheme = 'print' | 'stage';

export interface ChartImageOptions {
  keyOffset?: number;
  spelling?: AccidentalPreference;
  theme?: ChartTheme;
}

const BARS_PER_ROW = 4;
const PAGE_W = 1400;
const PAGE_H = 990;
const MARGIN_X = 46;
const HEADER_H = 118;
const FORM_H = 38;
const ROW_H = 116;
const FOOTER_H = 34;

interface Palette {
  bg: string; ink: string; muted: string; faint: string; accent: string; accentInk: string; bass: string;
  line: string; badgeBg: string; panel: string; hold: string; danger: string;
}

const PALETTES: Record<ChartTheme, Palette> = {
  print: {
    bg: '#ffffff', ink: '#111111', muted: '#4b5563', faint: '#6b7280', accent: '#b45309', accentInk: '#ffffff',
    bass: '#1d4ed8', line: '#d1d5db', badgeBg: '#fef3c7', panel: '#f8fafc', hold: '#0e7490', danger: '#b91c1c',
  },
  stage: {
    bg: '#0b0e14', ink: '#ffffff', muted: '#a3acbb', faint: '#6b7484', accent: '#ffb547', accentInk: '#1a1305',
    bass: '#7dd3fc', line: '#293142', badgeBg: '#382b12', panel: '#121722', hold: '#67e8f9', danger: '#fca5a5',
  },
};

interface ChordParts { push: 0 | 1 | 2; dots: 0 | 1 | 2 | 3; core: string; bass: string; kind: 'chord' | 'rest' | 'nc' | 'repeat' }

function splitChord(display: string): ChordParts {
  const s = display.trim();
  if (!s) return { push: 0, dots: 0, core: '', bass: '', kind: 'rest' };
  if (/^n\.?c\.?$/i.test(s)) return { push: 0, dots: 0, core: 'N.C.', bass: '', kind: 'nc' };
  if (s === '%') return { push: 0, dots: 0, core: '%', bass: '', kind: 'repeat' };
  let rest = s;
  let push: 0 | 1 | 2 = 0;
  if (rest.startsWith('^^')) { push = 2; rest = rest.slice(2); }
  else if (rest.startsWith('^')) { push = 1; rest = rest.slice(1); }
  let dots: 0 | 1 | 2 | 3 = 0;
  if (rest.endsWith('...')) { dots = 3; rest = rest.slice(0, -3); }
  else if (rest.endsWith('..')) { dots = 2; rest = rest.slice(0, -2); }
  else if (rest.endsWith('.')) { dots = 1; rest = rest.slice(0, -1); }
  rest = rest.trim();
  const slash = rest.indexOf('/');
  const core = slash > 0 ? rest.slice(0, slash) : rest;
  const bass = slash > 0 ? rest.slice(slash) : '';
  if (!core) return { push, dots: 1, core: '', bass: '', kind: 'rest' };
  return { push, dots, core, bass, kind: 'chord' };
}

function chordFontPx(parts: ChordParts): number {
  const units = parts.core.length + parts.bass.length * 0.62;
  if (units <= 2.2) return 38;
  if (units <= 4.4) return 33;
  if (units <= 6.4) return 27;
  if (units <= 8.4) return 22;
  return 18;
}

const SANS = '"Avenir Next", "Segoe UI", "Helvetica Neue", Arial, sans-serif';
const MONO = '"JetBrains Mono", "Cascadia Code", Consolas, monospace';

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawHeader(ctx: CanvasRenderingContext2D, score: Score, p: Palette): void {
  ctx.fillStyle = p.bg;
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  const style = getStyleMeta(score.styleId);
  ctx.fillStyle = p.accent;
  roundRect(ctx, MARGIN_X, 28, 5, 42, 2.5);
  ctx.fill();
  ctx.fillStyle = p.ink;
  ctx.font = `800 30px ${SANS}`;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillText(score.title || 'Untitled', MARGIN_X + 18, 54);
  ctx.font = `600 14px ${SANS}`;
  ctx.fillStyle = p.muted;
  const sub = [score.composer, style.nameZh, `${score.bars.length} bars`].filter(Boolean).join('  ·  ');
  ctx.fillText(sub, MARGIN_X + 18, 75);

  // Key / tempo capsule (right aligned)
  const keyTxt = keyName(score.key.tonic, score.key.mode, 'auto');
  ctx.font = `800 24px ${SANS}`;
  const keyW = ctx.measureText(keyTxt).width;
  ctx.fillStyle = p.badgeBg;
  roundRect(ctx, PAGE_W - MARGIN_X - keyW - 30, 26, keyW + 30, 38, 10);
  ctx.fill();
  ctx.fillStyle = p.accent;
  ctx.textAlign = 'center';
  ctx.fillText(keyTxt, PAGE_W - MARGIN_X - 15 - keyW / 2, 53);
  ctx.font = `700 16px ${MONO}`;
  ctx.fillStyle = p.muted;
  ctx.textAlign = 'right';
  ctx.fillText(`${score.bpm} BPM · ${score.timeSig}`, PAGE_W - MARGIN_X, 84);
  ctx.strokeStyle = p.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(MARGIN_X, HEADER_H - 6);
  ctx.lineTo(PAGE_W - MARGIN_X, HEADER_H - 6);
  ctx.stroke();
  void timeSigInfo;
}

function drawFormNote(ctx: CanvasRenderingContext2D, score: Score, p: Palette, y: number): void {
  if (!score.formNote.trim()) return;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = p.accent;
  ctx.font = `700 15px ${MONO}`;
  ctx.fillText(`FORM  ${score.formNote}`, MARGIN_X, y + FORM_H / 2 - 2);
}

function drawRow(ctx: CanvasRenderingContext2D, score: Score, p: Palette, rowIndex: number, yTop: number): void {
  const startBar = rowIndex * BARS_PER_ROW;
  const barW = (PAGE_W - MARGIN_X * 2) / BARS_PER_ROW;
  const bodyH = ROW_H - 4;
  const headH = 22;
  for (let b = 0; b < BARS_PER_ROW; b += 1) {
    const barIndex = startBar + b;
    if (barIndex >= score.bars.length) break;
    const bar = score.bars[barIndex];
    const x = MARGIN_X + b * barW;
    const y = yTop + 2;
    ctx.strokeStyle = p.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, barW - 1, bodyH - 1);
    if (bar.barline === 'double') {
      ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(x + barW - 5, y + 2); ctx.lineTo(x + barW - 5, y + bodyH - 2); ctx.stroke();
    } else if (bar.barline === 'final') {
      ctx.lineWidth = 4.5; ctx.beginPath(); ctx.moveTo(x + barW - 5, y + 2); ctx.lineTo(x + barW - 5, y + bodyH - 2); ctx.stroke();
    }

    // Bar header: number, section badge, markers
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.font = `700 11px ${MONO}`;
    ctx.fillStyle = p.faint;
    let hx = x + 8;
    ctx.fillText(String(barIndex + 1), hx, y + 12);
    hx += ctx.measureText(String(barIndex + 1)).width + 8;
    if (bar.section) {
      ctx.font = `800 10px ${MONO}`;
      const bw = Math.max(20, ctx.measureText(bar.section).width + 10);
      ctx.fillStyle = p.accent;
      roundRect(ctx, hx, y + 4, bw, 15, 4);
      ctx.fill();
      ctx.fillStyle = p.accentInk;
      ctx.textAlign = 'center';
      ctx.fillText(bar.section.toUpperCase().slice(0, 5), hx + bw / 2, y + 12);
      ctx.textAlign = 'left';
      hx += bw + 6;
    }
    ctx.font = `700 10px ${MONO}`;
    const markers: string[] = [];
    if (bar.repeatStart) markers.push('|:');
    if (bar.ending) markers.push(`${bar.ending}.`);
    if (bar.timeSig) markers.push(bar.timeSig);
    if (markers.length) {
      ctx.fillStyle = p.muted;
      ctx.fillText(markers.join('  '), hx, y + 12);
    }
    if (bar.repeatEnd) {
      ctx.textAlign = 'right';
      ctx.fillStyle = p.accent;
      ctx.font = `800 12px ${MONO}`;
      ctx.fillText(':|', x + barW - 9, y + 12);
      ctx.textAlign = 'left';
    }

    // Chords
    const ts: TimeSignature = bar.timeSig ?? score.timeSig;
    const slots = timeSigInfo(ts).slots;
    const cellW = (barW - 8) / slots;
    for (let s = 0; s < slots; s += 1) {
      const txt = (bar.cells[s] ?? '').trim();
      if (!txt) continue;
      const parts = splitChord(txt);
      const cx = x + 4 + cellW * s + cellW / 2;
      const cy = y + headH + (bodyH - headH) / 2 + 4;

      // Badges
      if (parts.push > 0) {
        ctx.font = `800 10px ${MONO}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const label = parts.push === 2 ? '^^ 1/16' : '^ 1/8';
        const bw = ctx.measureText(label).width + 8;
        ctx.fillStyle = p.badgeBg;
        roundRect(ctx, x + 4 + cellW * s + 3, y + headH - 2, bw, 15, 4);
        ctx.fill();
        ctx.fillStyle = p.accent;
        ctx.fillText(label, x + 4 + cellW * s + 3 + bw / 2, y + headH + 6);
      }
      if (parts.dots > 0) {
        ctx.font = `800 10px ${MONO}`;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        const label = parts.dots === 1 ? '. REST' : parts.dots === 2 ? '.. SHOT' : '... HOLD';
        const bw = ctx.measureText(label).width + 8;
        const bx = x + 4 + cellW * (s + 1) - 3 - bw;
        ctx.fillStyle = p.badgeBg;
        roundRect(ctx, bx, y + headH - 2, bw, 15, 4);
        ctx.fill();
        ctx.fillStyle = parts.dots === 1 ? p.danger : parts.dots === 3 ? p.hold : p.accent;
        ctx.fillText(label, bx + bw - 4, y + headH + 6);
      }

      // Chord symbol
      let size = chordFontPx(parts);
      const maxW = cellW - 8;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      let coreFont = `800 ${size}px ${SANS}`;
      ctx.font = coreFont;
      const measureTotal = (fs: number) => {
        ctx.font = `800 ${fs}px ${SANS}`;
        const cw = ctx.measureText(parts.core || '—').width;
        ctx.font = `800 ${fs * 0.6}px ${SANS}`;
        const bw = parts.bass ? ctx.measureText(parts.bass).width : 0;
        return cw + bw + 2;
      };
      while (measureTotal(size) > maxW && size > 11) size -= 1;
      ctx.font = `800 ${size}px ${SANS}`;
      const cw = ctx.measureText(parts.core || '—').width;
      ctx.font = `800 ${size * 0.6}px ${SANS}`;
      const bw = parts.bass ? ctx.measureText(parts.bass).width : 0;
      const totalW = cw + bw + 2;
      const sx = cx - totalW / 2;
      const baseY = cy - (parts.bass && cellW < 70 ? size * 0.18 : 0);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.font = `800 ${size}px ${SANS}`;
      ctx.fillStyle = parts.kind === 'repeat' ? p.accent : parts.dots === 1 ? p.muted : p.ink;
      const coreTxt = parts.core || '—';
      ctx.fillText(coreTxt, sx, baseY + size * 0.34);
      if (parts.bass) {
        ctx.font = `800 ${size * 0.6}px ${SANS}`;
        ctx.fillStyle = p.bass;
        const bx = sx + cw + 2;
        const stacked = cellW < 56;
        ctx.fillText(parts.bass, stacked ? coreTxt.length <= 3 ? sx + (cw - bw) / 2 + 2 : bx : bx, stacked ? baseY + size * 0.34 + size * 0.62 : baseY + size * 0.34);
      }
      void coreFont;
    }
  }
}

function rowsPerPage(score: Score): number {
  const avail = PAGE_H - HEADER_H - (score.formNote.trim() ? FORM_H : 0) - FOOTER_H - 10;
  return Math.max(1, Math.floor(avail / ROW_H));
}

function drawPage(ctx: CanvasRenderingContext2D, score: Score, palette: Palette, rowStart: number, rowEnd: number, page: number, pages: number, totalRows: number): void {
  drawHeader(ctx, score, palette);
  let y = HEADER_H;
  const formOffset = score.formNote.trim() ? FORM_H : 0;
  drawFormNote(ctx, score, palette, y);
  y += formOffset;
  for (let r = rowStart; r < rowEnd; r += 1) {
    if (r >= totalRows) break;
    drawRow(ctx, score, palette, r, y + (r - rowStart) * ROW_H);
  }
  // page text (footer right side gets overwritten cleanly below)
  ctx.textBaseline = 'middle';
  ctx.font = `600 11px ${MONO}`;
  ctx.fillStyle = palette.faint;
  ctx.textAlign = 'left';
  ctx.fillText(`Generated by ${APP_EXPORT_NAME}`, MARGIN_X, PAGE_H - 17);
  ctx.textAlign = 'right';
  ctx.fillText(pages > 1 ? `Page ${page} / ${pages}` : `${score.bpm} BPM`, PAGE_W - MARGIN_X, PAGE_H - 17);
}

function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(width));
  c.height = Math.max(1, Math.round(height));
  return c;
}

function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) return reject(new Error('PNG 生成失败'));
      blob.arrayBuffer().then((buf) => resolve(new Uint8Array(buf))).catch(reject);
    }, 'image/png');
  });
}

/** High-resolution single PNG (all rows stacked; 4 bars per row). */
export async function renderScorePng(score: Score, options: ChartImageOptions = {}): Promise<Uint8Array> {
  if (typeof document === 'undefined') throw new Error('PNG 导出仅支持浏览器环境');
  const s = transposedScoreForExport(score, options.keyOffset ?? 0, options.spelling ?? 'auto');
  const palette = PALETTES[options.theme ?? 'stage'];
  const rows = Math.max(1, Math.ceil(s.bars.length / BARS_PER_ROW));
  const height = HEADER_H + (s.formNote.trim() ? FORM_H : 0) + rows * ROW_H + FOOTER_H + 8;
  const scale = 2;
  const canvas = makeCanvas(PAGE_W * scale, height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建画布上下文');
  ctx.scale(scale, scale);
  // Draw onto a virtual page of dynamic height: rows use y positions matching actual height.
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, PAGE_W, height);
  drawHeader(ctx, s, palette);
  let y = HEADER_H;
  if (s.formNote.trim()) { drawFormNote(ctx, s, palette, y); y += FORM_H; }
  for (let r = 0; r < rows; r += 1) drawRow(ctx, s, palette, r, y + r * ROW_H + 2);
  ctx.textBaseline = 'middle';
  ctx.font = `600 11px ${MONO}`;
  ctx.fillStyle = palette.faint;
  ctx.textAlign = 'left';
  ctx.fillText(`Generated by ${APP_EXPORT_NAME}`, MARGIN_X, height - 17);
  ctx.textAlign = 'right';
  ctx.fillText(`${s.bpm} BPM · ${s.bars.length} bars`, PAGE_W - MARGIN_X, height - 17);
  return canvasToPngBytes(canvas);
}

/** A4 landscape PDF (multi-page for long charts), 4 bars per row. */
export async function renderScorePdf(score: Score, options: ChartImageOptions = {}): Promise<Blob> {
  if (typeof document === 'undefined') throw new Error('PDF 导出仅支持浏览器环境');
  const s = transposedScoreForExport(score, options.keyOffset ?? 0, options.spelling ?? 'auto');
  const palette = PALETTES[options.theme ?? 'print'];
  const totalRows = Math.max(1, Math.ceil(s.bars.length / BARS_PER_ROW));
  const perPage = rowsPerPage(s);
  const pages = Math.max(1, Math.ceil(totalRows / perPage));
  // Code-split jsPDF so the chart editor's initial bundle stays small; PDF export loads it on demand.
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
  const scale = 2;
  for (let page = 0; page < pages; page += 1) {
    const rowStart = page * perPage;
    const rowEnd = Math.min(totalRows, rowStart + perPage);
    const canvas = makeCanvas(PAGE_W * scale, PAGE_H * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('无法创建画布上下文');
    ctx.scale(scale, scale);
    drawPage(ctx, s, palette, rowStart, rowEnd, page + 1, pages, totalRows);
    if (page > 0) pdf.addPage('a4', 'landscape');
    pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, 297, 210);
  }
  return pdf.output('blob');
}

export function scoreImageFilename(score: Score, ext: string): string {
  return `${sanitizeFilename(score.title)}.${ext}`;
}

/** Last page row capacity (exposed for tests/diagnostics). */
export function chartRowsPerPage(score: Score): number {
  return rowsPerPage(score);
}
