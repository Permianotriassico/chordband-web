import { useMemo } from 'react';
import { useAppStore, displaySemitonesFor } from '../store/useAppStore';
import { usePlayheadStore } from '../store/usePlayheadStore';
import { displayChordText, transposeKey } from '../core/transposer';
import { getHarmonyHint } from '../core/harmonyHint';
import type { Score } from '../core/types';
import { tryParseChord } from '../core/chordParser';

function effectiveCellText(score: Score, barIdx: number, slotIdx: number, draft: string, editingHere: boolean): string {
  if (editingHere && draft.trim()) return draft.trim();
  const startBar = Math.max(0, Math.min(score.bars.length - 1, barIdx));
  for (let b = startBar; b >= Math.max(0, startBar - 8); b -= 1) {
    const cells = score.bars[b]?.cells ?? [];
    const from = b === startBar ? Math.min(slotIdx, cells.length - 1) : cells.length - 1;
    for (let s = from; s >= 0; s -= 1) {
      const t = (cells[s] ?? '').trim();
      if (!t) continue;
      if (t === '%') continue;
      return t;
    }
  }
  return '';
}

export function HarmonyHintBar() {
  const score = useAppStore((s) => s.score);
  const selected = useAppStore((s) => s.selected);
  const editing = useAppStore((s) => s.editing);
  const draft = useAppStore((s) => s.draft);
  const keyOffset = useAppStore((s) => s.keyOffset);
  const view = useAppStore((s) => s.view);
  const status = usePlayheadStore((s) => s.status);
  const phBar = usePlayheadStore((s) => s.writtenBarIndex);
  const phSlot = usePlayheadStore((s) => s.slotIndex);

  const { barIdx, slotIdx, draftStr, editingHere } = useMemo(() => {
    if (status === 'playing') {
      return { barIdx: phBar, slotIdx: phSlot, draftStr: '', editingHere: false };
    }
    if (selected) {
      const here = !!editing;
      return { barIdx: selected.bar, slotIdx: selected.slot, draftStr: here ? draft : '', editingHere: here };
    }
    return { barIdx: 0, slotIdx: 0, draftStr: '', editingHere: false };
  }, [status, phBar, phSlot, selected, editing, draft]);

  const cell = effectiveCellText(score, barIdx, slotIdx, draftStr, editingHere);
  const pageSemis = displaySemitonesFor(keyOffset, view);
  const soundingKey = useMemo(() => transposeKey(score.key, keyOffset), [score.key, keyOffset]);

  let display = cell;
  if (cell) {
    try { display = displayChordText(cell, pageSemis, score.key, view.spelling); } catch { /* keep raw */ }
  }
  const parsed = tryParseChord(display);
  const isNoChord = !!parsed && (parsed.special === 'nc' || parsed.special === 'repeat' || (parsed.special === 'none' && parsed.root === null));
  const hint = getHarmonyHint(display, soundingKey, view.spelling);

  return (
    <div className="hint-bar" data-testid="harmony-hint" aria-live="off">
      <span className="hint-chip flex-none">和弦提示</span>
      {hint ? (
        <>
          <strong className="flex-none">{hint.symbol}</strong>
          <span className="flex-none text-faint">组成音</span>
          <span className="hint-notes flex-none">{hint.tones.join(' ')}</span>
          <span className="hint-sep flex-none">|</span>
          <span className="flex-none text-faint">推荐即兴音阶</span>
          <span className="flex-none font-bold text-ink">{hint.scaleName}</span>
          <span className="hint-notes hidden xs:inline">{hint.scaleNotes.join(' ')}</span>
        </>
      ) : cell && (isNoChord || !parsed) ? (
        <span className="truncate">{isNoChord ? '无和弦 / 延续上一小节（N.C. / %），此拍休止或重复，不提供音阶提示' : '当前拍位没有可解析的和弦'}</span>
      ) : (
        <span className="truncate">选中任意和弦格子，或播放曲目，即可查看当前和弦组成音与推荐即兴音阶</span>
      )}
      <span className="ml-auto hidden flex-none text-faint xl:inline">练习建议：先用分解和弦熟悉声音，再用推荐音阶做 2–3 音的短句即兴</span>
    </div>
  );
}
