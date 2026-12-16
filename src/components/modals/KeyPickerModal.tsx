import { keyName, mod } from '../../core/pitch';
import { useAppStore } from '../../store/useAppStore';
import { formatKeyDelta } from '../Footer';
import { Icon } from '../Icon';
import { Modal } from '../Modal';

/** Circle-of-fifths order starting at 12 o'clock. */
const CIRCLE_OF_FIFTHS = [0, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5] as const;

export function KeyPickerModal() {
  const key = useAppStore((s) => s.score.key);
  const keyOffset = useAppStore((s) => s.keyOffset);
  const view = useAppStore((s) => s.view);
  const close = () => useAppStore.getState().setModal(null);

  const currentTonic = mod(key.tonic + keyOffset);
  const currentLabel = keyName(currentTonic, key.mode, view.spelling);
  const originalLabel = keyName(key.tonic, key.mode, view.spelling);

  const center = 146;
  const radius = 112;

  const viewNote =
    view.instrument === 'Bb'
      ? '当前显示视图：Bb 移调乐器（谱面 +2 半音，伴奏不变）'
      : view.instrument === 'Eb'
        ? '当前显示视图：Eb 移调乐器（谱面 +9 半音，伴奏不变）'
        : view.instrument === 'guitar' && view.capo > 0
          ? `当前显示视图：吉他 Capo ${view.capo}（指法谱 −${view.capo} 半音，伴奏不变）`
          : '';

  return (
    <Modal
      title="快速移调"
      subtitle="Quick Transpose · 12 调无损移调 · 播放中切换无需停止"
      icon="key"
      onClose={close}
      widthClass="max-w-[480px]"
      testId="key-modal"
    >
      <div className="flex flex-col items-center">
        <div className="mb-1 flex flex-wrap items-center justify-center gap-2 text-[12px]">
          <span className="pill">原调 {originalLabel}</span>
          <Icon name="arrowRight" size={13} className="text-faint" />
          <span className="pill accent !text-[13px] !font-extrabold" data-testid="key-modal-current">
            {currentLabel}
          </span>
          <span className="font-mono text-[11px] font-bold text-faint">{formatKeyDelta(keyOffset)}</span>
        </div>
        <p className="mb-1 text-center text-[11px] text-faint">五度圈 · 点击任意调名立即移调</p>

        <div className="key-dial" data-testid="key-dial">
          <div className="key-dial-ring" />
          {CIRCLE_OF_FIFTHS.map((pc, i) => {
            const angle = (i / 12) * Math.PI * 2 - Math.PI / 2;
            const x = center + radius * Math.cos(angle);
            const y = center + radius * Math.sin(angle);
            const isCurrent = pc === currentTonic;
            const isOriginal = pc === key.tonic;
            return (
              <button
                key={pc}
                type="button"
                className={`key-dial-key ${isCurrent ? 'is-current' : ''} ${isOriginal ? 'is-original' : ''}`}
                style={{ left: x, top: y }}
                onClick={() => useAppStore.getState().selectKeyTonic(pc)}
                aria-label={`移调到 ${keyName(pc, key.mode, view.spelling)}`}
                aria-pressed={isCurrent}
                title={`${keyName(pc, key.mode, view.spelling)}${isOriginal ? '（原调）' : ''}`}
                data-testid={`key-option-${pc}`}
              >
                {keyName(pc, key.mode, view.spelling)}
              </button>
            );
          })}
          <div className="key-dial-center">
            <span className="text-[9px] font-bold uppercase tracking-[0.16em] text-faint">当前调性</span>
            <span className="font-chord text-[34px] font-extrabold leading-none tracking-tight text-ink" data-testid="key-dial-center-name">
              {currentLabel}
            </span>
            <span className="font-mono text-[9px] font-bold text-accent">{keyOffset === 0 ? 'ORIGINAL' : formatKeyDelta(keyOffset)}</span>
          </div>
        </div>

        <div className="mt-3 flex w-full flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            className="btn h-10 px-3.5 font-mono text-[12px] font-extrabold"
            onClick={() => useAppStore.getState().stepKey(-1)}
            title="降 1 个半音"
            data-testid="key-step-down"
          >
            <Icon name="minus" size={14} />
            −1
          </button>
          <button
            type="button"
            className="btn h-10 px-3.5 font-mono text-[12px] font-extrabold"
            onClick={() => useAppStore.getState().stepKey(1)}
            title="升 1 个半音"
            data-testid="key-step-up"
          >
            <Icon name="plus" size={14} />
            +1
          </button>
          <button
            type="button"
            className="btn h-10 px-3.5 text-[12px]"
            onClick={() => useAppStore.getState().restoreOriginalKey()}
            disabled={keyOffset === 0}
            title={`恢复原调 ${originalLabel}`}
            data-testid="key-restore"
          >
            <Icon name="refresh" size={14} />
            恢复原调
          </button>
        </div>

        <div className="mt-4 w-full rounded-xl border border-line bg-[var(--cell)] px-3.5 py-3 text-[11px] leading-relaxed text-muted">
          <p className="flex items-start gap-2">
            <Icon name="sparkles" size={14} className="mt-0.5 flex-none text-accent" />
            <span>
              播放中切换调性<b className="text-ink">不会停止或重播</b>：Lookahead 调度器在下一拍/下一个和弦无缝切换至新调；
              谱面和弦与斜杠低音（如 <span className="font-mono text-ink">D/G → E/A</span>）同步重拼写。等音拼写按目标调五度圈自动选择，偏好可在「练习」中覆盖。
            </span>
          </p>
          {viewNote && (
            <p className="mt-2 flex items-start gap-2 border-t border-line pt-2">
              <Icon name="info" size={14} className="mt-0.5 flex-none text-cyan" />
              <span>
                {viewNote}。这里选择的是<b className="text-ink">演奏调性</b>，移调乐器/Capo 仅影响谱面显示；音频仍按所选调性播放。
              </span>
            </p>
          )}
        </div>
      </div>
    </Modal>
  );
}
