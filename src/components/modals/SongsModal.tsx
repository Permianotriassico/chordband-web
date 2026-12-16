import { Modal } from '../Modal';
import { Icon } from '../Icon';
import { useAppStore, createDefaultMixer } from '../../store/useAppStore';
import { DEMO_SONGS } from '../../songs';
import { getStyleMeta } from '../../styles/catalog';
import { keyName } from '../../core/pitch';

export function SongsModal() {
  const close = () => useAppStore.getState().setModal(null);
  const load = (id: string) => {
    const song = DEMO_SONGS.find((s) => s.id === id);
    if (!song) return;
    const st = useAppStore.getState();
    st.loadDocument(song.score, {
      mixer: createDefaultMixer(song.styleId),
      toast: `已载入示范曲：${song.title}（${song.score.bars.length} 小节）`,
    });
  };

  return (
    <Modal
      title="示范曲与压测模板"
      subtitle={`${DEMO_SONGS.length} 首原创示范曲 · 覆盖爵士 / 日系 / City Pop / 摇滚 / 放克 / 拉丁 / 电子 / 200 小节压测`}
      icon="folder"
      onClose={close}
      widthClass="max-w-3xl"
      testId="songs-modal"
    >
      <div className="grid gap-2 sm:grid-cols-2">
        {DEMO_SONGS.map((song) => {
          const style = getStyleMeta(song.styleId);
          const isStress = song.score.bars.length >= 200;
          return (
            <button
              key={song.id}
              type="button"
              className={`song-card ${isStress ? 'sm:col-span-2 !border-[color-mix(in_srgb,var(--accent)_45%,transparent)]' : ''}`}
              onClick={() => load(song.id)}
              data-testid={`song-card-${song.id}`}
              title={`载入《${song.title}》`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[13.5px] font-extrabold text-ink">{song.title}</span>
                <span className={`pill flex-none ${isStress ? '!text-accent !border-[color-mix(in_srgb,var(--accent)_45%,transparent)]' : ''}`}>{song.badge}</span>
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-faint">
                <span>{song.composer}</span>
                <span>·</span>
                <span className="text-accent">{keyName(song.key.tonic, song.key.mode, 'auto')}</span>
                <span>·</span>
                <span>{song.bpm} BPM</span>
                <span>·</span>
                <span>{style.nameZh}</span>
                <span>·</span>
                <span className="font-semibold text-muted">{song.score.bars.length} 小节</span>
              </div>
              <div className="text-[11px] leading-relaxed text-muted">{song.description}</div>
              {song.formNote && (
                <div className="flex items-center gap-1.5 font-mono text-[10px] text-faint">
                  <Icon name="flag" size={11} className="text-accent" />
                  <span className="truncate">{song.formNote}</span>
                </div>
              )}
            </button>
          );
        })}
      </div>
      <p className="mt-2.5 text-[11px] leading-relaxed text-faint">
        所有曲目均为 ChordBand Web 原创编配，不含任何受版权保护的商业歌曲旋律或歌词；其中 200 小节模板包含混合拍号、休止 / 短奏 / 长音与抢拍，可用来验证超长曲目下谱面滚动、实时演奏与导出的稳定性。
      </p>
    </Modal>
  );
}
