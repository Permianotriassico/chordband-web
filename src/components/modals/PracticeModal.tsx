import { Modal } from '../Modal';
import { Icon } from '../Icon';
import { displaySemitonesFor, useAppStore } from '../../store/useAppStore';
import { PUSH_SCOPE_LABELS, type PushScope } from '../../core/types';
import { INSTRUMENT_VIEWS, clampCapo, displayChordText, transposeKey, viewSemitones, type InstrumentView } from '../../core/transposer';
import { getHarmonyHint } from '../../core/harmonyHint';
import { keyName } from '../../core/pitch';

const SPELLING_OPTIONS = [
  { id: 'auto', label: '自动（按调性）' },
  { id: 'sharp', label: '偏好 #' },
  { id: 'flat', label: '偏好 b' },
] as const;

export function PracticeModal() {
  const score = useAppStore((s) => s.score);
  const keyOffset = useAppStore((s) => s.keyOffset);
  const view = useAppStore((s) => s.view);
  const swing = useAppStore((s) => s.swing);
  const pushScope = useAppStore((s) => s.pushScope);
  const practice = useAppStore((s) => s.practice);
  const selected = useAppStore((s) => s.selected);
  const editing = useAppStore((s) => s.editing);
  const draft = useAppStore((s) => s.draft);
  const close = () => useAppStore.getState().setModal(null);
  const st = () => useAppStore.getState();

  const bars = score.bars.length;
  const originalKey = score.key;
  const soundingKey = transposeKey(originalKey, keyOffset);
  const pageSemis = displaySemitonesFor(keyOffset, view);
  const viewExtra = viewSemitones(view) - (view.instrument === 'guitar' && view.capo === 0 ? 0 : 0);
  void viewExtra;

  // Preview the harmony hint for the selected / first chord.
  let previewCell = '';
  if (editing && draft.trim()) previewCell = draft.trim();
  else if (selected) previewCell = (score.bars[selected.bar]?.cells[selected.slot] ?? '').trim();
  if (!previewCell) previewCell = score.bars.flatMap((b) => b.cells).find((c) => c.trim())?.trim() ?? '';
  let displayPreview = previewCell;
  if (previewCell) {
    try { displayPreview = displayChordText(previewCell, pageSemis, originalKey, view.spelling); } catch { /* keep */ }
  }
  const previewHint = getHarmonyHint(displayPreview, soundingKey, view.spelling);

  return (
    <Modal
      title="进阶练习与显示"
      subtitle="A-B 循环 · 自动递增速度 · 乐器移调视图 · 和弦音阶提示"
      icon="target"
      onClose={close}
      widthClass="max-w-2xl"
      testId="practice-modal"
      footer={(
        <div className="flex w-full items-center justify-between gap-3">
          <span className="text-[11px] text-faint">设置即时生效，播放中修改也不会中断节拍</span>
          <button type="button" className="btn btn-accent h-9 px-4 text-[12px]" onClick={close}>完成</button>
        </div>
      )}
    >
      <div className="space-y-3">
        {/* Harmony hint */}
        <section className="export-card">
          <h4><Icon name="sparkles" size={14} className="text-accent" /> 当前和弦组成音与推荐即兴音阶</h4>
          {previewHint ? (
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[11.5px]">
              <span className="hint-chip">{previewHint.symbol}</span>
              <span className="text-muted">组成音</span>
              <span className="hint-notes">{previewHint.tones.join(' · ')}</span>
              <span className="hint-sep">|</span>
              <span className="text-muted">推荐音阶</span>
              <span className="text-ink font-bold">{previewHint.scaleName.replace(/^[A-Za-z-]+ /, (m) => m)}</span>
              <span className="hint-notes">{previewHint.scaleNotes.join(' ')}</span>
            </div>
          ) : (
            <p className="mt-1">选中一个和弦后，这里会显示它的组成音与推荐音阶。</p>
          )}
        </section>

        <div className="grid gap-3 sm:grid-cols-2">
          {/* A-B loop */}
          <section className="export-card">
            <h4><Icon name="repeat" size={14} className="text-accent" /> A-B 小节区间循环</h4>
            <label className="mt-2 flex cursor-pointer items-center justify-between gap-2 text-[12px] font-semibold text-ink">
              <span>启用 A-B 循环（与底部循环次数联动）</span>
              <input
                type="checkbox" checked={practice.abEnabled} onChange={(e) => st().setPractice({ abEnabled: e.target.checked })}
                data-testid="ab-toggle" className="h-4 w-4 accent-[var(--accent)]"
              />
            </label>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <label className="block">
                <span className="field-label">A 小节（第几小节开始）</span>
                <input
                  type="number" min={1} max={bars} value={practice.aBar} className="field-input w-full"
                  onChange={(e) => st().setPractice({ aBar: Number(e.target.value) || 1 })}
                  data-testid="ab-a" aria-label="A 小节"
                />
              </label>
              <label className="block">
                <span className="field-label">B 小节（第几小节结束）</span>
                <input
                  type="number" min={1} max={bars} value={practice.bBar} className="field-input w-full"
                  onChange={(e) => st().setPractice({ bBar: Number(e.target.value) || bars })}
                  data-testid="ab-b" aria-label="B 小节"
                />
              </label>
            </div>
            <p className="mt-1.5">当前共 {bars} 小节；A/B 会自动排序，超出范围的值会被钳制。</p>
          </section>

          {/* Tempo ramp */}
          <section className="export-card">
            <h4><Icon name="metronome" size={14} className="text-accent" /> 自动递增速度训练</h4>
            <label className="mt-2 flex cursor-pointer items-center justify-between gap-2 text-[12px] font-semibold text-ink">
              <span>每次循环结束后自动提速</span>
              <input
                type="checkbox" checked={practice.speedUpEnabled} onChange={(e) => st().setPractice({ speedUpEnabled: e.target.checked })}
                data-testid="speedup-toggle" className="h-4 w-4 accent-[var(--accent)]"
              />
            </label>
            <div className="mt-2 flex items-center gap-2">
              <span className="field-label !mb-0">每次 +</span>
              <div className="segmented">
                {([2, 5] as const).map((step) => (
                  <button
                    key={step} type="button" className={practice.speedUpStep === step ? 'is-active' : ''}
                    onClick={() => st().setPractice({ speedUpStep: step })}
                    data-testid={`speedup-step-${step}`}
                  >+{step} BPM</button>
                ))}
              </div>
            </div>
            <p className="mt-1.5">每次循环结束 +{practice.speedUpStep} BPM，最高 300 BPM；仅一遍循环（1x）时不会提速。</p>
          </section>

          {/* Instrument view */}
          <section className="export-card">
            <h4><Icon name="key" size={14} className="text-accent" /> 演奏乐器移调显示（仅移谱不移音）</h4>
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              {INSTRUMENT_VIEWS.map((v) => (
                <button
                  key={v.id} type="button"
                  className={`tab-pill justify-center border ${view.instrument === v.id ? 'is-active' : 'border-[var(--line)]'}`}
                  onClick={() => st().setView({ instrument: v.id as InstrumentView, capo: v.id === 'guitar' ? Math.max(1, view.capo) : 0 })}
                  data-testid={`view-instrument-${v.id}`}
                >{v.label}</button>
              ))}
            </div>
            {view.instrument === 'guitar' && (
              <label className="mt-2 flex items-center gap-2">
                <span className="field-label !mb-0 flex-none">变调夹 Capo</span>
                <select
                  className="select-field h-8 flex-1" value={view.capo}
                  onChange={(e) => st().setView({ capo: clampCapo(Number(e.target.value)) })}
                  data-testid="view-capo"
                >
                  {Array.from({ length: 10 }, (_, i) => i).map((n) => (
                    <option key={n} value={n}>{n === 0 ? '0 品（不夹）' : `${n} 品`}</option>
                  ))}
                </select>
              </label>
            )}
            <p className="mt-1.5">
              当前谱面调：<strong className="text-ink">{keyName(soundingKey.tonic, soundingKey.mode, view.spelling)}</strong>
              {viewSemitones(view) !== 0 && <>，谱面相对实音移调 {viewSemitones(view) > 0 ? '+' : ''}{viewSemitones(view)} 半音</>}；伴奏音频始终保持实际演奏调（底部调性胶囊决定）。
            </p>
          </section>

          {/* Spelling + swing + push scope */}
          <section className="export-card">
            <h4><Icon name="sliders" size={14} className="text-accent" /> 等音拼写与全局律动</h4>
            <div className="mt-2">
              <span className="field-label">升降号偏好</span>
              <div className="segmented w-full">
                {SPELLING_OPTIONS.map((o) => (
                  <button
                    key={o.id} type="button" className={`flex-1 ${view.spelling === o.id ? 'is-active' : ''}`}
                    onClick={() => st().setView({ spelling: o.id })}
                    data-testid={`spelling-${o.id}`}
                  >{o.label}</button>
                ))}
              </div>
            </div>
            <label className="mt-2.5 block">
              <span className="field-label flex justify-between"><span>Swing 摇摆度</span><span className="font-mono text-accent">{swing}% · {swing === 0 ? 'Straight' : swing >= 60 ? 'Hard Swing' : 'Light Swing'}</span></span>
              <input
                type="range" min={0} max={75} step={1} value={swing} className="slider w-full"
                onChange={(e) => st().setSwing(Number(e.target.value))}
                data-testid="swing-slider" aria-label="Swing 摇摆度"
              />
            </label>
            <div className="mt-2">
              <span className="field-label">全局抢拍作用轨道（未单独设置作用域的格子）</span>
              <div className="segmented w-full">
                {(['all', 'rhythm', 'harmony'] as PushScope[]).map((scope) => (
                  <button
                    key={scope} type="button" className={`flex-1 ${pushScope === scope ? 'is-active' : ''}`}
                    onClick={() => st().setPushScope(scope)}
                    data-testid={`push-scope-${scope}`}
                  >{PUSH_SCOPE_LABELS[scope]}</button>
                ))}
              </div>
            </div>
          </section>
        </div>
      </div>
    </Modal>
  );
}
