import { useMemo } from 'react';
import { keyName, mod } from '../core/pitch';
import { compileTimeline } from '../core/timelineCompiler';
import { getStyleMeta } from '../styles/catalog';
import { displaySemitonesFor, useAppStore } from '../store/useAppStore';
import { Icon } from './Icon';

export function Header() {
  const title = useAppStore((s) => s.score.title);
  const originalKey = useAppStore((s) => s.score.key);
  const keyOffset = useAppStore((s) => s.keyOffset);
  const spelling = useAppStore((s) => s.view.spelling);
  const instrument = useAppStore((s) => s.view.instrument);
  const capo = useAppStore((s) => s.view.capo);
  const bpm = useAppStore((s) => s.score.bpm);
  const styleId = useAppStore((s) => s.score.styleId);
  const barCount = useAppStore((s) => s.score.bars.length);
  const fullScore = useAppStore((s) => s.score);
  const formInfo = useMemo(() => compileTimeline(fullScore).form, [fullScore]);
  const theme = useAppStore((s) => s.theme);
  const pastLen = useAppStore((s) => s.past.length);
  const futureLen = useAppStore((s) => s.future.length);

  const style = getStyleMeta(styleId);
  const soundingTonic = mod(originalKey.tonic + keyOffset);
  const currentKeyLabel = keyName(soundingTonic, originalKey.mode, spelling);
  const pageSemis = displaySemitonesFor(keyOffset, { instrument, capo });
  const viewLabel =
    instrument === 'Bb' ? 'Bb 谱（+2）' : instrument === 'Eb' ? 'Eb 谱（+6）' : instrument === 'guitar' && capo > 0 ? `Capo ${capo}` : '';

  const st = () => useAppStore.getState();

  return (
    <header className="app-header glass-panel flex items-center gap-2 px-2.5 sm:px-4">
      <div className="hidden flex-none items-center gap-2.5 sm:flex">
        <div className="brand-mark" aria-hidden>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 18V5l11-2v13" />
            <circle cx="6" cy="18" r="3" fill="currentColor" stroke="none" />
            <circle cx="17" cy="16" r="3" fill="currentColor" stroke="none" />
          </svg>
        </div>
        <div className="hidden flex-col leading-none sm:flex">
          <span className="text-[14px] font-extrabold tracking-tight text-ink">
            ChordBand
            <span className="ml-1 align-top font-mono text-[8.5px] font-bold tracking-wider text-accent">WEB</span>
          </span>
          <span className="mt-1 text-[8.5px] font-semibold uppercase tracking-[0.17em] text-faint">Smart Chord Accompaniment</span>
        </div>
      </div>

      <div className="mx-1 hidden h-6 w-px flex-none bg-line md:block" />

      <button
        type="button"
        onClick={() => st().setModal('scoreInfo')}
        className="group flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-[var(--hover)] sm:px-2"
        title="编辑曲谱信息：标题 / 作者 / 拍号 / 小节数 / 曲式备注"
        aria-label="编辑曲谱信息"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] font-extrabold leading-tight text-ink">{title}</span>
          <span className="mt-0.5 flex items-center gap-1 truncate text-[10px] leading-tight text-faint">
            <span className="font-semibold text-accent/90">{currentKeyLabel}</span>
            <span>·</span>
            <span>{bpm} BPM</span>
            <span className="hidden xs:inline">·</span>
            <span className="hidden truncate xs:inline">{style.name}</span>
            <span className="hidden sm:inline">·</span>
            <span className="hidden sm:inline">{barCount} 小节</span>
            {formInfo.applied && formInfo.performedBars !== barCount && (
              <span className="hidden font-semibold text-accent sm:inline" data-testid="performed-bars">
                → 演奏 {formInfo.performedBars} 小节
              </span>
            )}
            {viewLabel && (
              <>
                <span>·</span>
                <span className="text-cyan">{viewLabel}</span>
              </>
            )}
            {pageSemis !== 0 && viewLabel && <span className="hidden md:inline">（音频仍按演奏调性播放）</span>}
          </span>
        </span>
        <Icon name="edit" size={12} className="hidden flex-none text-faint opacity-0 transition-opacity group-hover:opacity-100 sm:block" />
      </button>

      <div className="flex flex-none items-center gap-0.5 sm:gap-1">
        <button
          type="button"
          className="btn btn-ghost btn-icon !hidden h-9 w-9 sm:!inline-flex"
          onClick={() => st().undo()}
          disabled={pastLen === 0}
          title={`撤销 (Ctrl+Z)${pastLen ? ` · ${pastLen} 步可撤销` : ''}`}
          aria-label="撤销"
        >
          <Icon name="undo" size={17} />
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-icon !hidden h-9 w-9 sm:!inline-flex"
          onClick={() => st().redo()}
          disabled={futureLen === 0}
          title="重做 (Ctrl+Y / Ctrl+Shift+Z)"
          aria-label="重做"
        >
          <Icon name="redo" size={17} />
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-icon !hidden h-9 w-9 sm:!inline-flex"
          onClick={() => st().toggleTheme()}
          title={theme === 'dark' ? '切换浅色纸质看谱模式' : '切换深色舞台模式'}
          aria-label="切换主题"
        >
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={17} />
        </button>

        <div className="mx-0.5 hidden h-6 w-px bg-line sm:block" />

        <button
          type="button"
          className="btn btn-ghost h-9 px-2 sm:px-2.5"
          onClick={() => st().setModal('songs')}
          title="内置示范曲与 200 小节压测模板"
                      >
          <Icon name="folder" size={16} />
          <span className="hidden text-[12px] md:inline">示范曲</span>
        </button>

        <button
          type="button"
          className="btn btn-accent h-9 px-2.5 sm:px-3.5"
          onClick={() => st().setModal('export')}
          title="导出 MIDI / WAV / 乐谱 PNG·PDF / iReal / MusicXML / ChordPro / 分享链接"
        >
          <Icon name="download" size={15} />
          <span className="text-[12px] font-bold">导出</span>
        </button>

        <button
          type="button"
          className="btn btn-ghost btn-icon !hidden h-9 w-9 sm:!inline-flex"
          onClick={() => st().setModal('help')}
          title="语法与快捷键帮助"
          aria-label="帮助"
        >
          <Icon name="help" size={17} />
        </button>
      </div>
    </header>
  );
}
