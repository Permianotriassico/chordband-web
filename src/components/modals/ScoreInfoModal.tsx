import { useMemo, useState } from 'react';
import { keyName } from '../../core/pitch';
import { describeFormArrangement } from '../../core/formArrangement';
import { compileTimeline } from '../../core/timelineCompiler';
import { MAX_BARS, MAX_BPM, MIN_BPM, TIME_SIGNATURES, type TimeSignature } from '../../core/types';
import { getStyleMeta } from '../../styles/catalog';
import { useAppStore } from '../../store/useAppStore';
import { Icon } from '../Icon';
import { Modal } from '../Modal';

const FORM_EXAMPLES = [
  'A-A-B-A',
  'intro-A-A-B-A×2',
  'Verse-Chorus-Verse-Chorus-Bridge-Chorus×2',
];

export function ScoreInfoModal() {
  const score = useAppStore((s) => s.score);
  const [title, setTitle] = useState(score.title);
  const [composer, setComposer] = useState(score.composer);
  const [formNote, setFormNote] = useState(score.formNote);
  const [bpmText, setBpmText] = useState(String(score.bpm));
  const [timeSig, setTimeSig] = useState<TimeSignature>(score.timeSig);
  const [barCountText, setBarCountText] = useState(String(score.bars.length));

  const close = () => useAppStore.getState().setModal(null);
  const style = getStyleMeta(score.styleId);
  // Live preview of how the edited form note would drive playback (A-A-B-A etc.).
  const formInfo = useMemo(
    () => compileTimeline({ ...score, formNote }).form,
    [score, formNote],
  );
  const parsedBpm = Number(bpmText);
  const safeBpm = Math.max(MIN_BPM, Math.min(MAX_BPM, Number.isFinite(parsedBpm) ? Math.round(parsedBpm) : score.bpm));
  const parsedCount = Number(barCountText);
  const safeCount = Math.max(1, Math.min(MAX_BARS, Number.isFinite(parsedCount) ? Math.floor(parsedCount) : score.bars.length));

  const nudgeCount = (delta: number) => {
    const base = Number.isFinite(Number(barCountText)) ? Math.floor(Number(barCountText)) : score.bars.length;
    setBarCountText(String(Math.max(1, Math.min(MAX_BARS, base + delta))));
  };

  const handleSave = () => {
    const st = useAppStore.getState();
    if (title.trim() !== st.score.title || composer.trim() !== st.score.composer || formNote !== st.score.formNote) {
      st.updateScoreInfo({ title, composer, formNote });
    }
    if (safeBpm !== useAppStore.getState().score.bpm) useAppStore.getState().setBpm(safeBpm);
    if (timeSig !== useAppStore.getState().score.timeSig) useAppStore.getState().setGlobalTimeSig(timeSig);
    if (safeCount !== useAppStore.getState().score.bars.length) useAppStore.getState().setBarCount(safeCount);
    useAppStore.getState().setModal(null);
  };

  return (
    <Modal
      title="曲谱信息"
      subtitle="标题 / 作者 / 速度 / 拍号 / 小节容量 / 曲式备注"
      icon="fileText"
      onClose={close}
      widthClass="max-w-[600px]"
      testId="score-info-modal"
      footer={
        <>
          <span className="mr-auto hidden items-center gap-1.5 text-[11px] text-faint sm:flex">
            <Icon name="info" size={13} />
            原调与实时移调由底部调性胶囊管理，不改变曲谱原调
          </span>
          <button type="button" className="btn h-9 px-4 text-[12px]" onClick={close}>
            取消
          </button>
          <button type="button" className="btn btn-accent h-9 px-4 text-[12px]" onClick={handleSave} data-testid="score-info-save">
            <Icon name="check" size={15} />
            保存并应用
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3.5">
        <div>
          <label className="field-label" htmlFor="score-title">
            曲名
          </label>
          <input
            id="score-title"
            className="field-input"
            value={title}
            maxLength={120}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="曲名"
            data-testid="score-title-input"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-[1fr_170px]">
          <div>
            <label className="field-label" htmlFor="score-composer">
              作者 / 编配
            </label>
            <input
              id="score-composer"
              className="field-input"
              value={composer}
              maxLength={120}
              onChange={(e) => setComposer(e.target.value)}
              placeholder="作者或编配者"
            />
          </div>
          <div>
            <label className="field-label" htmlFor="score-bpm">
              速度 BPM（{MIN_BPM}–{MAX_BPM}）
            </label>
            <div className="flex items-center gap-1.5">
              <button type="button" className="btn h-[38px] w-9 flex-none px-0" onClick={() => setBpmText(String(Math.max(MIN_BPM, safeBpm - 1)))} aria-label="速度减 1">
                <Icon name="minus" size={14} />
              </button>
              <input
                id="score-bpm"
                className="field-input text-center font-mono font-bold"
                type="number"
                min={MIN_BPM}
                max={MAX_BPM}
                value={bpmText}
                onChange={(e) => setBpmText(e.target.value)}
                onBlur={() => setBpmText(String(safeBpm))}
              />
              <button type="button" className="btn h-[38px] w-9 flex-none px-0" onClick={() => setBpmText(String(Math.min(MAX_BPM, safeBpm + 1)))} aria-label="速度加 1">
                <Icon name="plus" size={14} />
              </button>
            </div>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="field-label" htmlFor="score-timesig">
              全局拍号（未单独设拍号的小节）
            </label>
            <select
              id="score-timesig"
              className="select-field w-full"
              value={timeSig}
              onChange={(e) => setTimeSig(e.target.value as TimeSignature)}
              data-testid="global-timesig"
            >
              {TIME_SIGNATURES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="field-label" htmlFor="score-barcount">
              小节数（1–{MAX_BARS}）
            </label>
            <div className="flex items-center gap-1.5">
              <button type="button" className="btn h-[38px] w-9 flex-none px-0" onClick={() => nudgeCount(-8)} title="减少 8 小节" aria-label="减少 8 小节">
                −8
              </button>
              <input
                id="score-barcount"
                className="field-input w-[74px] flex-none px-2 text-center font-mono font-bold"
                type="number"
                min={1}
                max={MAX_BARS}
                value={barCountText}
                onChange={(e) => setBarCountText(e.target.value)}
                onBlur={() => setBarCountText(String(safeCount))}
                data-testid="bar-count-input"
              />
              <button type="button" className="btn h-[38px] w-9 flex-none px-0" onClick={() => nudgeCount(8)} title="增加 8 小节" aria-label="增加 8 小节">
                +8
              </button>
              <button type="button" className="btn h-[38px] flex-1 px-2 font-mono text-[11px]" onClick={() => nudgeCount(32)} title="增加 32 小节">
                +32
              </button>
            </div>
          </div>
        </div>
        <p className="-mt-1 text-[11px] leading-relaxed text-faint">
          当前 <b className="font-mono text-muted">{score.bars.length}</b> 小节 · 缩短小节数会删除末尾小节（可撤销）。在最后一小节最后一拍按空格录入时，会自动追加新小节。
          {timeSig !== score.timeSig && <span className="text-accent"> 保存后全局拍号将改为 {timeSig}，拍位格子会自动适配。</span>}
        </p>

        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-[var(--cell)] px-3 py-2.5 text-[11px] text-muted">
          <span className="pill accent font-mono">原调 {keyName(score.key.tonic, score.key.mode)}</span>
          <span className="pill">{score.key.mode === 'minor' ? '小调' : '大调'}</span>
          <span className="pill">{style.name} · {style.nameZh}</span>
          <span className="text-faint">区间训练、循环、自动递增与 A-B 循环可在「练习」面板设置。</span>
        </div>

        <div>
          <label className="field-label" htmlFor="score-form">
            曲式与演奏顺序（A-A-B-A 会驱动播放 / MIDI / WAV 按段落展开；显示在谱面上方并写入乐谱导出）
          </label>
          <textarea
            id="score-form"
            className="field-input h-[68px] resize-none py-2 leading-relaxed"
            value={formNote}
            maxLength={300}
            onChange={(e) => setFormNote(e.target.value)}
            placeholder="例如：A-A-B-A（需先用小节号 → 段落 标记 A、B 段首小节）"
            data-testid="form-note-input"
          />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {FORM_EXAMPLES.map((ex) => (
              <button
                key={ex}
                type="button"
                className="rounded-full border border-line px-2.5 py-1 font-mono text-[10px] text-muted transition-colors hover:border-[color-mix(in_srgb,var(--accent)_50%,var(--line))] hover:text-accent"
                onClick={() => setFormNote(ex)}
              >
                {ex}
              </button>
            ))}
          </div>
          <div
            className={`mt-2 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold leading-relaxed ${
              formInfo.applied
                ? 'border-[color-mix(in_srgb,var(--accent)_40%,transparent)] bg-[var(--accent-soft)] text-accent'
                : 'border-[var(--line)] bg-[var(--panel)] text-muted'
            }`}
            data-testid="form-status-hint"
          >
            {describeFormArrangement(formInfo)}
          </div>
          <p className="mt-1 text-[10.5px] leading-relaxed text-faint">
            用法：只写一遍 A、B 两段，分别在小节设置里标记段落后，把曲式填成 <code className="font-mono text-muted">A-A-B-A</code> 或直接写 <code className="font-mono text-muted">AABA</code>，播放就会按 A → A → B → A 进行。支持 <code className="font-mono text-muted">A×2</code> 重复计数、<code className="font-mono text-muted">intro</code> 对应 <code className="font-mono text-muted">in</code> 段落，以及 <code className="font-mono text-muted">(solo)</code> 之类的括号注释；未匹配到段落的文字（如纯说明文字）只会作为备注显示，播放仍按谱面顺序进行。
          </p>
        </div>
      </div>
    </Modal>
  );
}
