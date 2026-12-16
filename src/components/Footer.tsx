import { useRef } from 'react';
import { mod, keyName } from '../core/pitch';
import { MAX_BPM, MIN_BPM } from '../core/types';
import { STYLE_CATALOG, STYLE_CATEGORIES, getStyleMeta } from '../styles/catalog';
import { togglePlayback } from '../audio/transport';
import { useAppStore } from '../store/useAppStore';
import { usePlayheadStore } from '../store/usePlayheadStore';
import { Icon } from './Icon';

export function formatKeyDelta(offset: number): string {
  const o = mod(Math.round(offset), 12);
  if (o === 0) return '原调';
  if (o <= 6) return `+${o} 半音`;
  return `−${12 - o} 半音`;
}

function PlayButton({ compact = false }: { compact?: boolean }) {
  const status = usePlayheadStore((s) => s.status);
  const isPlaying = status === 'playing';
  return (
    <button
      type="button"
      className={`btn btn-accent rounded-full font-extrabold ${compact ? 'h-11 min-w-[78px] px-3.5 text-[13px]' : 'h-12 min-w-[114px] px-5 text-[14px]'}`}
      onClick={() => togglePlayback()}
      title="播放 / 停止 (空格键，焦点不在输入框时)"
      aria-label={isPlaying ? '停止播放' : '播放伴奏'}
      data-testid="play-button"
      data-playing={isPlaying ? 'true' : 'false'}
    >
      <Icon name={isPlaying ? 'stop' : 'play'} size={compact ? 15 : 17} />
      <span>{isPlaying ? '停止' : '播放'}</span>
      {isPlaying && <span className="ml-0.5 h-1.5 w-1.5 animate-pulse rounded-full bg-current opacity-80" />}
    </button>
  );
}

function BpmControl({ compact = false }: { compact?: boolean }) {
  const bpm = useAppStore((s) => s.score.bpm);
  const taps = useRef<number[]>([]);

  const onTap = () => {
    const now = performance.now();
    const list = taps.current;
    if (list.length > 0 && now - list[list.length - 1] > 2000) list.length = 0;
    list.push(now);
    if (list.length > 6) list.shift();
    if (list.length >= 2) {
      let sum = 0;
      for (let i = 1; i < list.length; i += 1) sum += list[i] - list[i - 1];
      const avg = sum / (list.length - 1);
      let next = Math.round(60000 / avg);
      next = Math.max(MIN_BPM, Math.min(MAX_BPM, next));
      useAppStore.getState().setBpm(next);
    }
  };

  return (
    <div
      className={`flex flex-none items-center rounded-xl border border-line bg-[color-mix(in_srgb,var(--panel)_65%,transparent)] ${compact ? 'h-10 p-0.5' : 'h-10 p-0.5'}`}
      title="速度 BPM：−/+ 步进 1，TAP 连续点击测速"
    >
      <button
        type="button"
        className="btn btn-ghost h-9 w-8 rounded-lg px-0"
        onClick={() => useAppStore.getState().stepBpm(-1)}
        disabled={bpm <= MIN_BPM}
        aria-label="BPM 减 1"
        title="BPM −1"
      >
        <Icon name="minus" size={14} />
      </button>
      <div className={`flex flex-col items-center justify-center leading-none ${compact ? 'min-w-[38px]' : 'min-w-[54px]'}`} aria-live="off">
        <span className={`font-mono font-extrabold tabular-nums text-ink ${compact ? 'text-[15px]' : 'text-[17px]'}`} data-testid="bpm-value">
          {bpm}
        </span>
        {!compact && <span className="mt-0.5 text-[8px] font-bold tracking-[0.14em] text-faint">BPM</span>}
      </div>
      <button
        type="button"
        className="btn btn-ghost h-9 w-8 rounded-lg px-0"
        onClick={() => useAppStore.getState().stepBpm(1)}
        disabled={bpm >= MAX_BPM}
        aria-label="BPM 加 1"
        title="BPM +1"
      >
        <Icon name="plus" size={14} />
      </button>
      <button
        type="button"
        className={`ml-0.5 inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-transparent bg-accent-soft font-mono font-extrabold tracking-wide text-accent transition-transform active:scale-95 ${compact ? 'px-2 text-[9px]' : 'px-2.5 text-[10px]'}`}
        onClick={onTap}
        title="Tap Tempo：按歌曲拍子连续点击，自动计算 BPM"
        aria-label="Tap Tempo 点击测速"
        data-testid="tap-tempo"
      >
        TAP
      </button>
    </div>
  );
}

function LoopButton({ compact = false }: { compact?: boolean }) {
  const loopCount = useAppStore((s) => s.loopCount);
  const label = loopCount === 'inf' ? '∞' : `${loopCount}x`;
  return (
    <button
      type="button"
      className={`btn h-10 flex-none px-2.5 ${loopCount !== 1 ? 'border-[color-mix(in_srgb,var(--accent)_45%,var(--line))] text-accent' : ''}`}
      onClick={() => useAppStore.getState().cycleLoopCount()}
      title={`循环次数：${loopCount === 'inf' ? '无限循环' : `${loopCount} 次`}（点击切换 1x → 3x → ∞）`}
      aria-label={`循环次数 ${label}`}
      data-testid="loop-button"
    >
      <Icon name="repeat" size={15} />
      <span className="font-mono text-[12px] font-extrabold" data-testid="loop-value">
        {label}
      </span>
      {!compact && <span className="hidden text-[11px] font-medium text-muted xl:inline">循环</span>}
    </button>
  );
}

function KeyCapsule({ compact = false }: { compact?: boolean }) {
  const key = useAppStore((s) => s.score.key);
  const keyOffset = useAppStore((s) => s.keyOffset);
  const spelling = useAppStore((s) => s.view.spelling);
  const tonic = mod(key.tonic + keyOffset);
  const label = keyName(tonic, key.mode, spelling);
  return (
    <button
      type="button"
      className={`key-capsule ${compact ? 'h-10 gap-1.5 px-2.5' : ''}`}
      onClick={() => useAppStore.getState().setModal('key')}
      title={`快速移调：当前 ${label}（原调 ${keyName(key.tonic, key.mode, spelling)}，${formatKeyDelta(keyOffset)}）· 点击打开 12 调选择盘`}
      aria-label={`快速移调，当前调性 ${label}`}
      data-testid="key-capsule"
    >
      <span className="key-dot" />
      {compact ? (
        <>
          <span className="key-name" data-testid="key-capsule-value">
            {label}
          </span>
          {keyOffset !== 0 && (
            <span className="font-mono text-[9px] font-extrabold opacity-80">{formatKeyDelta(keyOffset).replace(' 半音', '')}</span>
          )}
          <Icon name="chevronDown" size={11} className="opacity-70" />
        </>
      ) : (
        <>
          <span className="flex flex-col items-start leading-none">
            <span className="text-[8px] font-bold uppercase tracking-[0.14em] opacity-75">Key 调性</span>
            <span className="mt-0.5 flex items-baseline gap-1.5">
              <span className="key-name" data-testid="key-capsule-value">
                {label}
              </span>
              {keyOffset !== 0 && (
                <span className="font-mono text-[9px] font-extrabold opacity-80">{formatKeyDelta(keyOffset).replace(' 半音', '')}</span>
              )}
            </span>
          </span>
          <Icon name="chevronDown" size={13} className="ml-1 opacity-70" />
        </>
      )}
    </button>
  );
}

function BarLengthControl({ compact = false }: { compact?: boolean }) {
  const barLength = useAppStore((s) => s.barLength);
  const options: Array<{ value: 0.5 | 1 | 2; label: string; title: string }> = [
    { value: 0.5, label: '½x', title: '小节长度 0.5x：半速律动（每小节素材占两小节时间）' },
    { value: 1, label: '1x', title: '小节长度 1x：标准律动' },
    { value: 2, label: '2x', title: '小节长度 2x：倍速律动（一小节素材压缩到半小节）' },
  ];
  return (
    <div className="segmented h-10 flex-none py-0.5" title="小节长度 0.5x / 1x / 2x" data-testid="bar-length">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          className={`${barLength === opt.value ? 'is-active' : ''} ${compact ? 'min-w-[30px] px-1.5 text-[11px]' : 'text-[12px]'}`}
          onClick={() => useAppStore.getState().setBarLength(opt.value)}
          aria-pressed={barLength === opt.value}
          title={opt.title}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

function StyleSelect() {
  const styleId = useAppStore((s) => s.score.styleId);
  const meta = getStyleMeta(styleId);
  return (
    <label className="flex min-w-0 flex-1 items-center gap-2" title={meta.description}>
      <span className="hidden flex-none text-[10px] font-bold uppercase tracking-[0.12em] text-faint xl:inline">曲风</span>
      <select
        className="select-field h-10 w-full min-w-0 text-[12px] font-bold"
        value={meta.id}
        onChange={(e) => useAppStore.getState().applyStylePreset(e.target.value)}
        aria-label="伴奏曲风"
        data-testid="style-select"
        title={`${meta.name} · ${meta.description}`}
      >
        {STYLE_CATEGORIES.map((cat) => (
          <optgroup key={cat.id} label={cat.label}>
            {STYLE_CATALOG.filter((s) => s.category === cat.id).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}

function PracticeActiveDot() {
  const active = useAppStore((s) => s.practice.abEnabled || s.practice.speedUpEnabled);
  return active ? <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden /> : null;
}

export function MobileControls() {
  const keypadOpen = useAppStore((s) => s.keypadOpen);
  return (
    <div className="flex flex-col gap-1.5 px-2 pb-1.5 pt-2 lg:hidden">
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
        <PlayButton compact />
        <BpmControl compact />
        <div className="ml-auto flex flex-none items-center gap-1.5">
          <KeyCapsule compact />
          <LoopButton compact />
        </div>
      </div>
      <div className="flex items-center gap-1.5">
        <BarLengthControl compact />
        <StyleSelect />
        <button
          type="button"
          className="btn btn-icon h-10 w-9 flex-none px-0"
          onClick={() => useAppStore.getState().setModal('mixer')}
          title="混音台：音色 / 音量 / Pan / 混响 / Mute / Solo"
          aria-label="混音台"
        >
          <Icon name="sliders" size={16} />
        </button>
        <button
          type="button"
          className="btn btn-icon relative h-10 w-9 flex-none px-0"
          onClick={() => useAppStore.getState().setModal('practice')}
          title="练习工具：A-B 循环 / 自动递增 BPM / 移调乐器视图"
          aria-label="练习工具"
        >
          <Icon name="target" size={16} />
          <span className="absolute right-1.5 top-1.5">
            <PracticeActiveDot />
          </span>
        </button>
        <button
          type="button"
          className={`btn btn-icon h-10 w-9 flex-none px-0 ${keypadOpen ? 'border-[color-mix(in_srgb,var(--accent)_50%,var(--line))] text-accent' : ''}`}
          onClick={() => useAppStore.getState().toggleKeypad()}
          title={keypadOpen ? '收起触控和弦键盘' : '展开触控和弦键盘'}
          aria-label="切换触控和弦键盘"
          aria-pressed={keypadOpen}
          data-testid="keypad-toggle"
        >
          <Icon name="keyboard" size={17} />
        </button>
      </div>
    </div>
  );
}

export function Footer() {
  return (
    <footer className="control-bar glass-panel" aria-label="播放与练习控制条">
      {/* Desktop / large tablet */}
      <div className="mx-auto hidden h-[62px] w-full max-w-[1680px] items-center gap-2 px-4 lg:flex xl:px-6">
        <PlayButton />
        <span className="mx-0.5 h-7 w-px flex-none bg-line" />
        <BpmControl />
        <LoopButton />
        <span className="mx-0.5 h-7 w-px flex-none bg-line" />
        <KeyCapsule />
        <BarLengthControl />
        <span className="mx-0.5 h-7 w-px flex-none bg-line" />
        <div className="flex min-w-[150px] flex-[1.2] items-center">
          <StyleSelect />
        </div>
        <span className="mx-0.5 h-7 w-px flex-none bg-line" />
        <button
          type="button"
          className="btn h-10 flex-none px-3"
          onClick={() => useAppStore.getState().setModal('mixer')}
          title="混音台：每轨 45 种音色 / Volume / Pan / Reverb / Mute / Solo"
          data-testid="mixer-button"
        >
          <Icon name="sliders" size={16} />
          <span className="text-[12px]">混音台</span>
        </button>
        <button
          type="button"
          className="btn h-10 flex-none px-3"
          onClick={() => useAppStore.getState().setModal('practice')}
          title="进阶练习：A-B 区间循环 / 自动递增 BPM / 移调乐器视图 / 组成音与音阶提示"
          data-testid="practice-button"
        >
          <Icon name="target" size={16} />
          <span className="text-[12px]">练习</span>
          <PracticeActiveDot />
        </button>
      </div>
      {/* Mobile / compact */}
      <MobileControls />
    </footer>
  );
}
