import { useEffect, useState } from 'react';
import {
  SECTION_SUGGESTIONS,
  TIME_SIGNATURES,
  slotCountFor,
  type TimeSignature,
} from '../../core/types';
import { useAppStore } from '../../store/useAppStore';
import { Icon } from '../Icon';
import { Modal } from '../Modal';

export function BarInspectorModal() {
  const totalBars = useAppStore((s) => s.score.bars.length);
  const barIndex = useAppStore((s) => Math.max(0, Math.min(s.selected?.bar ?? 0, s.score.bars.length - 1)));
  const bar = useAppStore((s) => s.score.bars[barIndex]);
  const globalSig = useAppStore((s) => s.score.timeSig);
  const [sectionDraft, setSectionDraft] = useState(bar?.section ?? '');

  useEffect(() => {
    setSectionDraft(bar?.section ?? '');
    // Reset only when switching bars or when the section is changed externally.
  }, [barIndex, bar?.section]);

  if (!bar) return null;
  const close = () => useAppStore.getState().setModal(null);
  const st = () => useAppStore.getState();
  const sig = bar.timeSig ?? globalSig;
  const slotCount = slotCountFor(sig);

  const gotoBar = (next: number) => {
    const stt = st();
    if (stt.editing) stt.blurEditing();
    const b = Math.max(0, Math.min(totalBars - 1, next));
    const count = slotCountFor(useAppStore.getState().score.bars[b].timeSig ?? globalSig);
    useAppStore.setState({
      selected: { bar: b, slot: Math.min(stt.selected?.slot ?? 0, count - 1) },
      editing: false,
      draft: '',
      barRange: null,
      modal: 'bar',
    });
  };

  const applySection = () => {
    st().setBarSection(barIndex, sectionDraft);
  };

  const onInsertAfter = () => {
    st().insertBarAfter(barIndex);
    const newLen = useAppStore.getState().score.bars.length;
    useAppStore.setState({ selected: { bar: Math.min(barIndex + 1, newLen - 1), slot: 0 } });
  };

  const onDelete = () => {
    st().deleteBar(barIndex);
    const after = useAppStore.getState();
    if (after.score.bars.length > 0) {
      const b = Math.min(barIndex, after.score.bars.length - 1);
      useAppStore.setState({ selected: { bar: b, slot: 0 } });
    }
  };

  return (
    <Modal
      title={`小节设置 · 第 ${barIndex + 1} 小节`}
      subtitle={`共 ${totalBars} 小节 · 4 小节/行 · 当前拍位 ${slotCount} 格`}
      icon="flag"
      onClose={close}
      widthClass="max-w-[560px]"
      testId="bar-inspector-modal"
      footer={
        <>
          <div className="mr-auto flex items-center gap-1.5">
            <button type="button" className="btn h-9 px-2.5 text-[12px]" onClick={() => gotoBar(barIndex - 1)} disabled={barIndex <= 0}>
              <Icon name="chevronLeft" size={14} />
              上一小节
            </button>
            <button
              type="button"
              className="btn h-9 px-2.5 text-[12px]"
              onClick={() => gotoBar(barIndex + 1)}
              disabled={barIndex >= totalBars - 1}
            >
              下一小节
              <Icon name="chevronRight" size={14} />
            </button>
          </div>
          <button type="button" className="btn btn-accent h-9 px-4 text-[12px]" onClick={close}>
            完成
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {/* Meter */}
        <section>
          <label className="field-label" htmlFor="bar-timesig">
            本小节拍号
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <select
              id="bar-timesig"
              className="select-field w-[190px]"
              value={bar.timeSig ?? ''}
              onChange={(e) => st().setBarTimeSig(barIndex, (e.target.value || undefined) as TimeSignature | undefined)}
              data-testid="bar-timesig"
            >
              <option value="">跟随全局拍号（{globalSig}）</option>
              {TIME_SIGNATURES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <span className="text-[11px] text-faint">
              拍位格子：<b className="font-mono text-ink">{slotCount}</b> 格 / 小节
              {slotCountFor(sig) !== slotCountFor(globalSig) && <span className="ml-1 text-accent">（已单独覆盖）</span>}
            </span>
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-faint">
            4/4 为 4 拍 · 3/4 为 3 拍 · 2/4 为 2 拍 · 5/4 为 5 拍 · 6/8 为 2 个附点四分拍 · 12/8 为 4 个附点四分拍。拍号变小时多余拍位的和弦会被截断（可撤销）。
          </p>
        </section>

        <div className="h-px bg-line" />

        {/* Repeats & endings */}
        <section className="grid gap-3 sm:grid-cols-2">
          <div>
            <span className="field-label">反复记号</span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={`btn h-9 px-3 text-[12px] ${bar.repeatStart ? 'border-[color-mix(in_srgb,var(--accent)_55%,var(--line))] bg-accent-soft text-accent' : ''}`}
                onClick={() => st().toggleRepeatStart(barIndex)}
                aria-pressed={Boolean(bar.repeatStart)}
                data-testid="repeat-start-toggle"
                title="反复起点 |:（反复段从本小节开始）"
              >
                <span className="font-mono font-extrabold">|:</span> 反复起点
              </button>
              <button
                type="button"
                className={`btn h-9 px-3 text-[12px] ${bar.repeatEnd ? 'border-[color-mix(in_srgb,var(--accent)_55%,var(--line))] bg-accent-soft text-accent' : ''}`}
                onClick={() => st().toggleRepeatEnd(barIndex)}
                aria-pressed={Boolean(bar.repeatEnd)}
                data-testid="repeat-end-toggle"
                title="反复终点 :|（第一次走到这里跳回反复起点，第二遍继续/进入二房子）"
              >
                <span className="font-mono font-extrabold">:|</span> 反复终点
              </button>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-faint">
              每段反复演奏 2 遍。没有反复起点时，终点默认跳回曲首。
            </p>
          </div>
          <div>
            <span className="field-label">反复房子（1. / 2.）</span>
            <div className="segmented">
              {([0, 1, 2] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  className={((bar.ending ?? 0) === v ? 'is-active' : '') + ' px-3'}
                  onClick={() => st().setEnding(barIndex, v)}
                  aria-pressed={(bar.ending ?? 0) === v}
                  data-testid={`ending-${v}`}
                >
                  {v === 0 ? '无' : v === 1 ? '1. 一房子' : '2. 二房子'}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-faint">第一遍演奏 1. 房子，第二遍跳过 1. 直接进入 2. 房子。</p>
          </div>
        </section>

        <div className="h-px bg-line" />

        {/* Barline */}
        <section>
          <span className="field-label">小节线</span>
          <div className="segmented">
            {(['single', 'double', 'final'] as const).map((v) => (
              <button
                key={v}
                type="button"
                className={((bar.barline ?? 'single') === v ? 'is-active' : '') + ' px-3'}
                onClick={() => st().setBarline(barIndex, v)}
                aria-pressed={(bar.barline ?? 'single') === v}
                data-testid={`barline-${v}`}
              >
                {v === 'single' ? '单线 |' : v === 'double' ? '双线 ‖' : '终止线 ‖!'}
              </button>
            ))}
          </div>
        </section>

        <div className="h-px bg-line" />

        {/* Section mark */}
        <section>
          <span className="field-label">段落 / 排练标记</span>
          <div className="flex flex-wrap gap-1.5">
            {SECTION_SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                className={`btn h-8 px-2.5 font-mono text-[11px] font-extrabold uppercase ${bar.section === s ? 'border-[color-mix(in_srgb,var(--accent)_60%,var(--line))] bg-accent-soft text-accent' : ''}`}
                onClick={() => {
                  st().setBarSection(barIndex, s);
                  setSectionDraft(s);
                }}
                aria-pressed={bar.section === s}
                data-testid={`section-chip-${s}`}
              >
                {s}
              </button>
            ))}
          </div>
          <div className="mt-2 flex items-center gap-2">
            <input
              className="field-input h-9 flex-1"
              value={sectionDraft}
              maxLength={24}
              placeholder="自定义段落标记（如 Intro、Solo、Bridge）"
              onChange={(e) => setSectionDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  applySection();
                }
              }}
              data-testid="section-input"
            />
            <button type="button" className="btn h-9 px-3 text-[12px]" onClick={applySection}>
              应用
            </button>
            <button
              type="button"
              className="btn btn-ghost h-9 px-2.5 text-[12px]"
              onClick={() => {
                st().setBarSection(barIndex, '');
                setSectionDraft('');
              }}
              title="清除段落标记"
            >
              清除
            </button>
          </div>
        </section>

        <div className="h-px bg-line" />

        {/* Structural actions */}
        <section className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn h-9 px-3 text-[12px]" onClick={onInsertAfter} data-testid="bar-insert-after">
            <Icon name="plus" size={14} />
            在本小节后插入 1 小节
          </button>
          <button type="button" className="btn h-9 px-3 text-[12px]" onClick={() => st().clearBarDecorations(barIndex)}>
            <Icon name="refresh" size={14} />
            清除反复 / 房子 / 段落 / 小节线
          </button>
          <button type="button" className="btn btn-danger-soft h-9 px-3 text-[12px]" onClick={onDelete} data-testid="bar-delete">
            <Icon name="trash" size={14} />
            删除本小节
          </button>
        </section>
      </div>
    </Modal>
  );
}
