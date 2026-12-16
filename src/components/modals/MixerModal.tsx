import { useMemo } from 'react';
import { Modal } from '../Modal';
import { Icon } from '../Icon';
import { useAppStore, type TrackMix } from '../../store/useAppStore';
import { TRACK_IDS, TRACK_LABELS, type TrackId } from '../../core/types';
import { INSTRUMENT_GROUPS, instrumentsByGroup, type InstrumentDef } from '../../audio/instruments';
import { getStyleMeta } from '../../styles/catalog';
import { syncAudioSettings } from '../../audio/transport';

const TRACK_HINT: Record<TrackId, string> = {
  comping: '主和声 Comping',
  pad: '铺底 / 第二和声 Pad',
  bass: '贝斯 Bass',
  drums: '鼓组 Drums',
};

function pct(v: number): string {
  return `${Math.round(v * 100)}%`;
}

function panLabel(v: number): string {
  if (Math.abs(v) < 0.02) return 'C';
  return v < 0 ? `L ${Math.round(-v * 100)}` : `R ${Math.round(v * 100)}`;
}

export function MixerModal() {
  const mixer = useAppStore((s) => s.mixer);
  const styleId = useAppStore((s) => s.score.styleId);
  const style = getStyleMeta(styleId);
  const close = () => useAppStore.getState().setModal(null);
  const setTrackMix = (track: TrackId, patch: Partial<TrackMix>) => {
    useAppStore.getState().setTrackMix(track, patch);
    syncAudioSettings();
  };
  const resetMixer = () => {
    useAppStore.getState().resetMixer();
    syncAudioSettings();
  };

  const optionsByTrack = useMemo(() => {
    const make = (wantDrums: boolean): Array<{ group: (typeof INSTRUMENT_GROUPS)[number]; items: InstrumentDef[] }> =>
      INSTRUMENT_GROUPS.map((group) => ({
        group,
        items: instrumentsByGroup(group.id).filter((i) => (i.kind === 'drums') === wantDrums),
      })).filter((g) => g.items.length > 0);
    return { melodic: make(false), drums: make(true) };
  }, []);

  return (
    <Modal
      title="混音台"
      subtitle={`每轨独立音色 · 音量 / Pan / 混响 / Mute / Solo · 当前曲风：${style.nameZh}`}
      icon="sliders"
      onClose={close}
      widthClass="max-w-3xl"
      testId="mixer-modal"
      footer={(
        <div className="flex w-full items-center justify-between gap-3">
          <button type="button" className="btn btn-ghost h-9 px-3 text-[12px]" onClick={resetMixer} data-testid="mixer-reset">
            <Icon name="refresh" size={14} />
            恢复曲风推荐配置
          </button>
          <button type="button" className="btn btn-accent h-9 px-4 text-[12px]" onClick={close}>完成</button>
        </div>
      )}
    >
      <div className="grid gap-2.5 md:grid-cols-2">
        {TRACK_IDS.map((track) => {
          const m = mixer[track];
          const groups = track === 'drums' ? optionsByTrack.drums : optionsByTrack.melodic;
          const current = groups.flatMap((g) => g.items).find((i) => i.id === m.instrumentId);
          return (
            <section key={track} className="mixer-track" data-testid={`mixer-track-${track}`}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[12.5px] font-extrabold text-ink">{TRACK_LABELS[track]}</div>
                  <div className="text-[10px] text-faint">{TRACK_HINT[track]}{current ? ` · ${current.nameZh}` : ''}</div>
                </div>
                <div className="flex flex-none items-center gap-1">
                  <button
                    type="button"
                    className={`mix-btn ${m.mute ? 'is-mute' : ''}`}
                    onClick={() => setTrackMix(track, { mute: !m.mute })}
                    title="Mute 静音本轨"
                    data-testid={`mixer-mute-${track}`}
                    aria-pressed={m.mute}
                  >M</button>
                  <button
                    type="button"
                    className={`mix-btn ${m.solo ? 'is-solo' : ''}`}
                    onClick={() => setTrackMix(track, { solo: !m.solo })}
                    title="Solo 独奏本轨"
                    data-testid={`mixer-solo-${track}`}
                    aria-pressed={m.solo}
                  >S</button>
                </div>
              </div>

              <label className="mb-2 block">
                <span className="field-label">音色 · 共 45 种（本轨可选 {groups.reduce((n, g) => n + g.items.length, 0)} 种）</span>
                <select
                  className="select-field w-full"
                  value={m.instrumentId}
                  onChange={(e) => setTrackMix(track, { instrumentId: e.target.value })}
                  data-testid={`mixer-instrument-${track}`}
                >
                  {groups.map((g) => (
                    <optgroup key={g.group.id} label={`${g.group.label} · ${g.group.labelEn}`}>
                      {g.items.map((inst) => (
                        <option key={inst.id} value={inst.id}>{inst.nameZh} — {inst.name}</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-1 gap-1.5 xs:grid-cols-3">
                <label className="block">
                  <span className="field-label flex justify-between"><span>音量</span><span className="font-mono text-accent">{pct(m.volume)}</span></span>
                  <input
                    type="range" min={0} max={1.2} step={0.01} value={m.volume} className="slider w-full"
                    onChange={(e) => setTrackMix(track, { volume: Number(e.target.value) })}
                    data-testid={`mixer-volume-${track}`} aria-label={`${TRACK_LABELS[track]} 音量`}
                  />
                </label>
                <label className="block">
                  <span className="field-label flex justify-between"><span>Pan</span><span className="font-mono text-accent">{panLabel(m.pan)}</span></span>
                  <input
                    type="range" min={-1} max={1} step={0.01} value={m.pan} className="slider w-full"
                    onChange={(e) => setTrackMix(track, { pan: Number(e.target.value) })}
                    data-testid={`mixer-pan-${track}`} aria-label={`${TRACK_LABELS[track]} Pan`}
                  />
                </label>
                <label className="block">
                  <span className="field-label flex justify-between"><span>混响</span><span className="font-mono text-accent">{pct(m.reverb)}</span></span>
                  <input
                    type="range" min={0} max={1} step={0.01} value={m.reverb} className="slider w-full"
                    onChange={(e) => setTrackMix(track, { reverb: Number(e.target.value) })}
                    data-testid={`mixer-reverb-${track}`} aria-label={`${TRACK_LABELS[track]} 混响`}
                  />
                </label>
              </div>
            </section>
          );
        })}
      </div>
      <p className="mt-2.5 text-[11px] leading-relaxed text-faint">
        播放中实时生效：音量 / Pan / 混响 / Mute / Solo 与音色切换都不会中断节拍。原声与电声乐器在线时优先使用开源 SoundFont 采样（IndexedDB 缓存），加载完成前或断网时自动使用内置参数合成兜底；电子音色为零延迟实时合成。
      </p>
    </Modal>
  );
}
