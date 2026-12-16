import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import { tryParseChord } from '../../core/chordParser';
import { displayChordText } from '../../core/transposer';
import { compileTimeline } from '../../core/timelineCompiler';
import { slotCountFor } from '../../core/types';
import { displaySemitonesFor, useAppStore } from '../../store/useAppStore';
import { usePlayheadStore } from '../../store/usePlayheadStore';
import { Icon } from '../Icon';

/** Desktop row height (4 bars per row). Kept exported for tests and tooling. */
export const ROW_HEIGHT = 108;
export const NARROW_ROW_HEIGHT = 128;
const OVERSCAN_ROWS = 2;

export interface GridLayout {
  barsPerRow: 2 | 4;
  rowHeight: number;
  /** Narrow layout (phones + portrait tablets) wraps the bar's beat cells into a 2×2 grid, keeping 4 bars per row. */
  wrapped: boolean;
}

/**
 * Compact chart geometry (matches the reference stage UI):
 *  - Always 4 bars per row so long charts fill the page densely.
 *  - >= 900px: 108px rows with the 4 beat cells across.
 *  - < 900px: 128px rows, beat cells 2×2 inside each bar and slash basses stacked below the root.
 */
export function computeGridLayout(viewportWidth: number): GridLayout {
  if (viewportWidth < 900) return { barsPerRow: 4, rowHeight: NARROW_ROW_HEIGHT, wrapped: true };
  return { barsPerRow: 4, rowHeight: ROW_HEIGHT, wrapped: false };
}

function readViewportWidth(): number {
  if (typeof window === 'undefined') return 1440;
  return window.innerWidth || 1440;
}

function useGridLayout(): GridLayout {
  const [layout, setLayout] = useState<GridLayout>(() => computeGridLayout(readViewportWidth()));
  useEffect(() => {
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const next = computeGridLayout(readViewportWidth());
        setLayout((prev) =>
          prev.barsPerRow === next.barsPerRow && prev.rowHeight === next.rowHeight && prev.wrapped === next.wrapped
            ? prev
            : next,
        );
      });
    };
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);
  return layout;
}

interface BarRegistry {
  register: (barIndex: number, el: HTMLElement) => void;
  unregister: (barIndex: number, el: HTMLElement) => void;
}

// ───────────────────────────── Display parsing ─────────────────────────────

interface CellDisplay {
  push: 0 | 1 | 2;
  dots: 0 | 1 | 2 | 3;
  core: string;
  /** Includes the leading slash, e.g. "/G" */
  bass: string;
  kind: 'chord' | 'rest' | 'shot' | 'hold' | 'nc' | 'repeat';
}

export function splitDisplayChord(display: string): CellDisplay | null {
  const raw = display.trim();
  if (!raw) return null;
  if (raw === '%' || raw === '^%' || raw === '^^%') {
    return { push: raw.startsWith('^^') ? 2 : raw.startsWith('^') ? 1 : 0, dots: 0, core: '%', bass: '', kind: 'repeat' };
  }
  let s = raw;
  let push: 0 | 1 | 2 = 0;
  while (s.startsWith('^') && push < 2) {
    push = (push + 1) as 1 | 2;
    s = s.slice(1);
  }
  if (/^N\.?C\.?$/i.test(s)) {
    return { push, dots: 0, core: 'N.C.', bass: '', kind: 'nc' };
  }
  let dots = 0;
  while (s.endsWith('.')) {
    dots += 1;
    s = s.slice(0, -1);
  }
  if (!s) {
    return { push, dots: (dots || 1) as 1 | 2 | 3, core: '—', bass: '', kind: 'rest' };
  }
  let core = s;
  let bass = '';
  const slash = s.indexOf('/');
  if (slash >= 0) {
    core = s.slice(0, slash);
    bass = s.slice(slash);
  }
  const kind: CellDisplay['kind'] =
    dots === 1 ? 'rest' : dots === 2 ? 'shot' : dots === 3 ? 'hold' : 'chord';
  return { push, dots: Math.min(3, dots) as 0 | 1 | 2 | 3, core, bass, kind };
}

/**
 * Big, legible chord type. Long symbols step down through five tiers (defined in
 * index.css) so even Bbmaj9#11/C# stays inside its slot, but the smallest tier
 * is still far larger than the old 0.68rem fallback.
 */
export function chordSizeClass(units: number): string {
  if (units <= 2.2) return 'chord-size-0';
  if (units <= 4.4) return 'chord-size-1';
  if (units <= 6.4) return 'chord-size-2';
  if (units <= 8.4) return 'chord-size-3';
  return 'chord-size-4';
}

function cellUnits(core: string, bass: string): number {
  const coreUnits = core === '%' || core === '—' ? 1 : core === 'N.C.' ? 3.2 : Array.from(core).length;
  return coreUnits + Math.max(0, Array.from(bass).length - 1) * 0.68;
}

// ───────────────────────────── Chord cell ─────────────────────────────

interface ChordCellProps {
  barIndex: number;
  slot: number;
  cellText: string;
  display: string;
  selected: boolean;
  editing: boolean;
  draft: string;
  selectAllOnOpen: boolean;
}

function ChordCell({
  barIndex,
  slot,
  cellText,
  display,
  selected,
  editing,
  draft,
  selectAllOnOpen,
}: ChordCellProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editing) return;
    const el = inputRef.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    const len = el.value.length;
    if (selectAllOnOpen && len > 0) el.select();
    else el.setSelectionRange(len, len);
    // Only on entering edit mode — never steal the caret while the user types.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  if (editing) {
    const trimmed = draft.trim();
    const invalid = trimmed.length > 0 && !tryParseChord(trimmed);
    const units = cellUnits(trimmed, '');
    const sizeClass = trimmed ? chordSizeClass(Math.max(units, 1)) : chordSizeClass(3);

    const onKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
      const st = useAppStore.getState();
      const key = e.key;
      const mod = e.ctrlKey || e.metaKey;

      if (key === ' ' || e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        st.nextSlot();
        return;
      }
      if (key === 'Tab') {
        e.preventDefault();
        e.stopPropagation();
        st.moveBar(e.shiftKey ? -1 : 1, !e.shiftKey);
        return;
      }
      if (key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        st.finishEdit();
        return;
      }
      if (key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        st.cancelEdit();
        return;
      }
      if (key === 'ArrowLeft' || key === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        st.moveSlot(key === 'ArrowLeft' ? -1 : 1);
        return;
      }
      if (key === 'ArrowUp' || key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        st.moveBar(key === 'ArrowUp' ? -1 : 1, false);
        return;
      }
      if (key === '^') {
        e.preventDefault();
        e.stopPropagation();
        st.cyclePush();
        return;
      }
      if (mod && key.toLowerCase() === 'c') {
        e.preventDefault();
        e.stopPropagation();
        st.copyBars();
        return;
      }
      if (mod && key.toLowerCase() === 'v') {
        e.preventDefault();
        e.stopPropagation();
        st.pasteBars();
        return;
      }
      if (mod && key.toLowerCase() === 'z') {
        e.preventDefault();
        e.stopPropagation();
        if (e.shiftKey) st.redo();
        else st.undo();
        return;
      }
      if (mod && key.toLowerCase() === 'y') {
        e.preventDefault();
        e.stopPropagation();
        st.redo();
        return;
      }
    };

    return (
      <div className={`chord-cell is-selected ${invalid ? 'is-invalid' : ''}`} data-slot={slot}>
        <input
          ref={inputRef}
          className={`chord-input ${sizeClass} ${invalid ? 'is-invalid' : ''}`}
          value={draft}
          onChange={(e) => useAppStore.getState().setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={() => {
            const st = useAppStore.getState();
            // Ignore stale blur events fired while navigation moves to another cell.
            if (st.editing && st.selected?.bar === barIndex && st.selected?.slot === slot) {
              st.blurEditing();
            }
          }}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="characters"
          spellCheck={false}
          inputMode="none"
          enterKeyHint="next"
          aria-label={`第 ${barIndex + 1} 小节第 ${slot + 1} 拍和弦`}
          aria-invalid={invalid}
          data-chord-input
        />
      </div>
    );
  }

  const info = splitDisplayChord(display);
  const units = info ? cellUnits(info.core, info.bass) : 3;
  const sizeClass = chordSizeClass(units);
  const modifierClass =
    info?.kind === 'rest' ? 'mod-rest' : info?.kind === 'shot' ? 'mod-shot' : info?.kind === 'hold' ? 'mod-hold' : '';
  const modifierText =
    info?.dots === 1 ? '. REST' : info?.dots === 2 ? '.. SHOT' : info?.dots === 3 ? '... HOLD' : '';
  const coreClass =
    info?.kind === 'repeat'
      ? 'chord-special-percent'
      : info?.kind === 'nc'
        ? 'chord-dim'
        : info?.kind === 'rest'
          ? 'chord-dim'
          : '';

  return (
    <button
      type="button"
      tabIndex={-1}
      className={`chord-cell ${selected ? 'is-selected' : ''} ${info?.kind === 'rest' ? 'chord-rest' : ''}`}
      data-slot={slot}
      onClick={() => useAppStore.getState().selectCell(barIndex, slot)}
      title={
        cellText
          ? `第 ${barIndex + 1} 小节 · 第 ${slot + 1} 拍：${display}（原始：${cellText}）`
          : `第 ${barIndex + 1} 小节 · 第 ${slot + 1} 拍（留空 = 延续上一个和弦）`
      }
      aria-label={
        cellText
          ? `第 ${barIndex + 1} 小节第 ${slot + 1} 拍 ${display}`
          : `第 ${barIndex + 1} 小节第 ${slot + 1} 拍 空白`
      }
    >
      {info && info.push > 0 && (
        <span className="chord-badge push" aria-hidden>
          {info.push === 1 ? '^ 1/8' : '^^ 1/16'}
        </span>
      )}
      {info && info.dots > 0 && (
        <span className={`chord-badge ${modifierClass}`} aria-hidden>
          {modifierText}
        </span>
      )}
      {info && (
        <span className={`chord-text ${sizeClass} ${coreClass}`}>
          <span className="chord-core">{info.core}</span>
          {info.bass && <span className="chord-bass">{info.bass}</span>}
        </span>
      )}
    </button>
  );
}

// ───────────────────────────── Bar card ─────────────────────────────

interface BarCardProps {
  barIndex: number;
  registry: BarRegistry;
  wrapped: boolean;
}

const BarCard = memo(function BarCard({ barIndex, registry, wrapped }: BarCardProps) {
  const rootRef = useRef<HTMLElement>(null);
  const bar = useAppStore((s) => s.score.bars[barIndex]);
  const globalSig = useAppStore((s) => s.score.timeSig);
  const key = useAppStore((s) => s.score.key);
  const keyOffset = useAppStore((s) => s.keyOffset);
  const view = useAppStore((s) => s.view);
  const selectedSlot = useAppStore((s) => (s.selected?.bar === barIndex ? s.selected.slot : -1));
  const editingSlot = useAppStore((s) => (s.editing && s.selected?.bar === barIndex ? s.selected.slot : -1));
  const draft = useAppStore((s) => (s.editing && s.selected?.bar === barIndex ? s.draft : ''));
  const selectAllOnOpen = useAppStore((s) => s.selectAllOnOpen);
  const inRange = useAppStore((s) =>
    Boolean(s.barRange && s.barRange.start <= barIndex && barIndex <= s.barRange.end),
  );

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    registry.register(barIndex, el);
    return () => registry.unregister(barIndex, el);
  }, [barIndex, registry]);

  if (!bar) return null;

  const sig = bar.timeSig ?? globalSig;
  const withinScore = slotCountFor(sig);
  const displaySemi = displaySemitonesFor(keyOffset, view);
  const cells: string[] = [];
  for (let i = 0; i < withinScore; i += 1) cells.push(bar.cells[i] ?? '');

  const openInspector = (e: ReactMouseEvent) => {
    e.stopPropagation();
    const st = useAppStore.getState();
    if (e.shiftKey) {
      st.selectBarRange(barIndex);
      return;
    }
    if (st.editing) st.blurEditing();
    const after = useAppStore.getState();
    useAppStore.setState({
      selected: { bar: barIndex, slot: Math.min(after.selected?.slot ?? 0, withinScore - 1) },
      editing: false,
      draft: '',
      barRange: null,
      modal: 'bar',
    });
  };

  return (
    <section
      ref={rootRef}
      className={`bar-card ${inRange ? 'is-in-range' : ''} ${bar.barline === 'final' ? 'bar-final' : bar.barline === 'double' ? 'bar-double' : ''}`}
      data-bar-index={barIndex}
      aria-label={`第 ${barIndex + 1} 小节`}
    >
      <header className="bar-head">
        <button
          type="button"
          className="bar-num"
          onClick={openInspector}
          title={`第 ${barIndex + 1} 小节 · 点击设置拍号/反复/段落，Shift+点击选择多小节复制范围`}
          aria-label={`第 ${barIndex + 1} 小节设置`}
        >
          {barIndex + 1}
        </button>
        {bar.section && (
          <span className="section-badge" title={`段落 ${bar.section}`}>
            {bar.section}
          </span>
        )}
        <span className="bar-markers">
          {bar.ending === 1 && <span className="marker-pill cyan">1.</span>}
          {bar.ending === 2 && <span className="marker-pill cyan">2.</span>}
          {bar.repeatStart && (
            <span className="marker-pill accent" title="反复起点 |:">
              |:
            </span>
          )}
          {bar.repeatEnd && (
            <span className="marker-pill accent" title="反复终点 :|">
              :|
            </span>
          )}
          {bar.timeSig && (
            <span className="marker-pill accent" title={`本小节拍号 ${bar.timeSig}`}>
              {bar.timeSig}
            </span>
          )}
          {bar.barline === 'double' && (
            <span className="marker-pill" title="双小节线">
              ‖
            </span>
          )}
          {bar.barline === 'final' && (
            <span className="marker-pill accent" title="终止线">
              ‖!
            </span>
          )}
        </span>
      </header>
      <div
        className={`chord-cells ${wrapped ? 'is-wrapped' : ''}`}
        style={
          wrapped
            ? { gridTemplateColumns: `repeat(${Math.min(2, withinScore)}, minmax(0, 1fr))` }
            : { gridTemplateColumns: `repeat(${withinScore}, minmax(0, 1fr))` }
        }
      >
        {cells.map((cellText, slot) => (
          <ChordCell
            key={slot}
            barIndex={barIndex}
            slot={slot}
            cellText={cellText}
            display={cellText ? displayChordText(cellText, displaySemi, key, view.spelling) : ''}
            selected={selectedSlot === slot}
            editing={editingSlot === slot}
            draft={editingSlot === slot ? draft : ''}
            selectAllOnOpen={selectAllOnOpen}
          />
        ))}
      </div>
    </section>
  );
});

// ───────────────────────────── Virtual row ─────────────────────────────

interface ScoreRowProps {
  rowIndex: number;
  totalBars: number;
  registry: BarRegistry;
  layout: GridLayout;
}

const ScoreRow = memo(function ScoreRow({ rowIndex, totalBars, registry, layout }: ScoreRowProps) {
  const { barsPerRow, rowHeight, wrapped } = layout;
  const start = rowIndex * barsPerRow;
  const count = Math.min(barsPerRow, totalBars - start);
  const bars = [];
  for (let i = 0; i < count; i += 1) {
    bars.push(<BarCard key={start + i} barIndex={start + i} registry={registry} wrapped={wrapped} />);
  }
  return (
    <div
      className={`score-row ${barsPerRow === 2 ? 'is-two-up' : ''}`}
      style={{
        position: 'absolute',
        top: rowIndex * rowHeight,
        left: 0,
        right: 0,
        height: rowHeight,
      }}
      data-row-index={rowIndex}
    >
      {bars}
    </div>
  );
});

// ───────────────────────────── Score grid ─────────────────────────────

export function ScoreGrid() {
  const totalBars = useAppStore((s) => s.score.bars.length);
  const formNote = useAppStore((s) => s.score.formNote);
  const score = useAppStore((s) => s.score);
  const formInfo = useMemo(() => compileTimeline(score).form, [score]);
  const layout = useGridLayout();
  const { barsPerRow, rowHeight } = layout;
  const scrollRef = useRef<HTMLDivElement>(null);
  const registryMap = useRef(new Map<number, HTMLElement>());
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportH, setViewportH] = useState(() => {
    if (typeof window === 'undefined') return 640;
    return Math.max(240, window.innerHeight - 190);
  });

  const registry = useMemo<BarRegistry>(
    () => ({
      register: (index, el) => {
        registryMap.current.set(index, el);
      },
      unregister: (index, el) => {
        if (registryMap.current.get(index) === el) registryMap.current.delete(index);
      },
    }),
    [],
  );

  // Track viewport size without causing editor re-renders.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => setViewportH(el.clientHeight || Math.max(240, window.innerHeight - 190));
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  const onScroll = useCallback(() => {
    const el = scrollRef.current;
    if (el) setScrollTop(el.scrollTop);
  }, []);

  // ── Imperative playhead highlight: class toggling only, zero store-driven re-renders ──
  const prevBarEl = useRef<HTMLElement | null>(null);
  const prevSlotEl = useRef<HTMLElement | null>(null);

  const applyHighlight = useCallback(() => {
    prevBarEl.current?.classList.remove('is-playing');
    prevSlotEl.current?.classList.remove('is-playing-slot');
    prevBarEl.current = null;
    prevSlotEl.current = null;
    const ph = usePlayheadStore.getState();
    if (ph.status !== 'playing') return;
    const barEl = registryMap.current.get(ph.writtenBarIndex);
    if (!barEl) return;
    barEl.classList.add('is-playing');
    prevBarEl.current = barEl;
    if (ph.slotIndex >= 0) {
      const slotEl = barEl.querySelector<HTMLElement>(`[data-slot="${ph.slotIndex}"]`);
      if (slotEl) {
        slotEl.classList.add('is-playing-slot');
        prevSlotEl.current = slotEl;
      }
    }
  }, []);

  // Re-apply after every ScoreGrid render (virtual rows may have just mounted).
  useEffect(() => {
    applyHighlight();
  });

  useEffect(() => {
    const unsubscribe = usePlayheadStore.subscribe((s, prev) => {
      if (
        s.status !== prev.status ||
        s.writtenBarIndex !== prev.writtenBarIndex ||
        s.slotIndex !== prev.slotIndex
      ) {
        applyHighlight();
      }
    });
    return () => {
      unsubscribe();
      prevBarEl.current?.classList.remove('is-playing');
      prevSlotEl.current?.classList.remove('is-playing-slot');
    };
  }, [applyHighlight]);

  // Smoothly follow the sounding bar (only when it leaves the comfortable viewport).
  useEffect(() => {
    let lastBar = -1;
    const follow = (status: string, barIndex: number) => {
      if (status !== 'playing') {
        lastBar = -1;
        return;
      }
      if (barIndex === lastBar) return;
      lastBar = barIndex;
      const el = scrollRef.current;
      if (!el) return;
      const row = Math.floor(barIndex / barsPerRow);
      const top = row * rowHeight;
      const viewH = el.clientHeight || viewportH;
      const margin = 8;
      if (top < el.scrollTop + margin || top + rowHeight > el.scrollTop + viewH - margin) {
        const target = Math.max(0, top - Math.max(0, (viewH - rowHeight) / 2));
        el.scrollTo({ top: target, behavior: 'smooth' });
      }
    };
    const ph = usePlayheadStore.getState();
    follow(ph.status, ph.writtenBarIndex);
    const unsubscribe = usePlayheadStore.subscribe((s, prev) => {
      if (s.status !== prev.status || s.writtenBarIndex !== prev.writtenBarIndex) {
        follow(s.status, s.writtenBarIndex);
      }
    });
    return unsubscribe;
  }, [viewportH, barsPerRow, rowHeight]);

  const totalRows = Math.max(1, Math.ceil(totalBars / barsPerRow));
  const firstRow = Math.max(0, Math.floor(scrollTop / rowHeight) - OVERSCAN_ROWS);
  const lastRow = Math.min(totalRows - 1, Math.floor((scrollTop + viewportH) / rowHeight) + OVERSCAN_ROWS);
  const rows = [];
  for (let r = firstRow; r <= lastRow; r += 1) {
    rows.push(<ScoreRow key={r} rowIndex={r} totalBars={totalBars} registry={registry} layout={layout} />);
  }
  const canvasHeight = totalRows * rowHeight + 8;

  return (
    <main className="score-scroll" ref={scrollRef} onScroll={onScroll} id="score-scroll" aria-label="和弦谱面">
      <div className="score-sheet">
        <div className="mb-2 flex min-h-[24px] items-center gap-3 px-1 text-[11px] text-faint">
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <Icon name="flag" size={12} className="shrink-0 text-accent" />
            <span className="truncate">
              <span className="font-semibold uppercase tracking-[0.12em] text-muted">曲式 </span>
              {formNote || '点击顶部曲名，可编辑标题 / 作者 / 拍号 / 曲式备注'}
            </span>
            {formNote.trim() && (
              <span
                className={`ml-1 flex-none rounded-full px-1.5 py-0.5 font-mono text-[9.5px] font-bold leading-none ${
                  formInfo.applied ? 'bg-accent-soft text-accent' : 'border border-[var(--line)] text-faint'
                }`}
                data-testid="form-status"
                title={formInfo.applied
                  ? `按曲式 ${formInfo.tokens.join(' → ')} 演奏 ${formInfo.performedBars} 小节（播放 / MIDI / WAV）`
                  : '当前曲式未匹配到段落标记，仅作备注显示；填写 A-A-B-A 并标记段落即可按曲式演奏'}
              >
                {formInfo.applied ? `演奏 ${formInfo.performedBars} 小节` : '仅备注'}
              </span>
            )}
          </span>
          <span className="ml-auto hidden shrink-0 items-center gap-1.5 xl:inline-flex">
            <kbd className="rounded border border-line px-1.5 py-0.5 font-mono text-[10px] text-muted">Space</kbd>
            下一拍
            <kbd className="ml-1.5 rounded border border-line px-1.5 py-0.5 font-mono text-[10px] text-muted">Tab</kbd>
            下一小节
            <kbd className="ml-1.5 rounded border border-line px-1.5 py-0.5 font-mono text-[10px] text-muted">^</kbd>
            抢拍
            <span className="ml-1.5 text-faint">点击小节号设置反复/段落 · Shift+点击选范围</span>
          </span>
        </div>

        <div className="score-grid-frame" style={{ height: canvasHeight }} data-testid="score-grid">
          {rows}
          {totalBars === 0 && (
            <div className="absolute inset-0 grid place-items-center text-sm text-muted">暂无小节</div>
          )}
        </div>

        <div className="score-load-more flex-col items-center gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn h-9 rounded-full px-4 text-[12px]"
              onClick={() => useAppStore.getState().addBars(8)}
              disabled={totalBars >= 512}
            >
              <Icon name="plus" size={14} />
              添加 8 小节
            </button>
            <span className="font-mono text-[11px] text-faint">
              {totalBars} / 512 小节
            </span>
          </div>
          <p className="text-center text-[11px] leading-relaxed text-faint">
            留空拍位 = 上一个和弦持续发声 · <span className="text-accent">^</span> 1/8 抢拍 ·
            <span className="text-accent"> ^^</span> 1/16 抢拍 · <span className="text-muted">.</span> 休止 ·
            <span className="text-accent"> ..</span> 短促齐奏 · <span className="text-cyan">...</span> 长音保持 ·
            <span className="text-muted"> %</span> 重复上一小节
          </p>
        </div>
      </div>
    </main>
  );
}
