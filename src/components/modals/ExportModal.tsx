import { useMemo, useRef, useState } from 'react';
import { Modal } from '../Modal';
import { Icon } from '../Icon';
import { useAppStore, createDefaultMixer } from '../../store/useAppStore';
import { applySharedDoc } from '../../store/applySharedDoc';
import { TRACK_IDS, TRACK_LABELS, type TrackId } from '../../core/types';
import type { StyleId } from '../../styles/catalog';
import { buildMidiFile } from '../../exporters/midi';
import { exportText, importText } from '../../exporters/textFormat';
import { exportMusicXml } from '../../exporters/musicxml';
import { buildIrealParts, buildIrealHtml, irealInputToScore } from '../../exporters/ireal';
import { makeSharedDocFromScore, serializeSharedDoc, parseSharedDocJson, buildShareUrl } from '../../exporters/share';
import { renderOfflineWav, wavBlob } from '../../exporters/offlineWav';
import { renderScorePdf, renderScorePng } from '../../exporters/scoreImage';
import { importChordPro as chordProImport } from '../../exporters/chordpro';
import { exportChordPro as chordProExport } from '../../exporters/chordpro';

type ExportTab = 'interchange' | 'audio' | 'image' | 'share';
type Theme = 'print' | 'stage';

const TABS: Array<{ id: ExportTab; label: string; icon: 'link' | 'music' | 'fileText' }> = [
  { id: 'interchange', label: '跨软件互通', icon: 'link' },
  { id: 'audio', label: 'MIDI / WAV', icon: 'music' },
  { id: 'image', label: '乐谱 PNG / PDF', icon: 'fileText' },
  { id: 'share', label: '文本 / JSON / 链接', icon: 'link' },
];

function safeFileName(title: string, fallback = 'chordband-chart'): string {
  const t = (title || '').trim().replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/\s+/g, ' ').slice(0, 80).trim();
  return t || fallback;
}

function download(filename: string, data: Blob | Uint8Array | string, mime: string): void {
  let blob: Blob;
  if (data instanceof Blob) blob = data;
  else if (typeof data === 'string') blob = new Blob([data], { type: mime });
  else {
    const copy = new Uint8Array(data.byteLength);
    copy.set(data);
    blob = new Blob([copy.buffer], { type: mime });
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the legacy path
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

function Spinner() {
  return <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />;
}

export function ExportModal() {
  const score = useAppStore((s) => s.score);
  const keyOffset = useAppStore((s) => s.keyOffset);
  const view = useAppStore((s) => s.view);
  const swing = useAppStore((s) => s.swing);
  const pushScope = useAppStore((s) => s.pushScope);
  const mixer = useAppStore((s) => s.mixer);
  const close = () => useAppStore.getState().setModal(null);
  const st = () => useAppStore.getState();

  const [tab, setTab] = useState<ExportTab>('interchange');
  const [splitLong, setSplitLong] = useState(true);
  const [importValue, setImportValue] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [shareUrl, setShareUrl] = useState('');
  const [shareLen, setShareLen] = useState(0);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const spelling = view.spelling;

  const ireal = useMemo(
    () => buildIrealParts(score, { keyOffset, spelling, splitLong }),
    [score, keyOffset, spelling, splitLong],
  );

  const fileBase = safeFileName(score.title);
  const say = (msg: string) => {
    setNotice(msg);
    st().notify(msg, 'success');
  };
  const fail = (msg: string) => {
    setNotice(msg);
    st().notify(msg, 'error');
  };

  const handleMidi = () => {
    try {
      const bytes = buildMidiFile(score, { swing, keyOffset, mixer, defaultPushScope: pushScope });
      download(`${fileBase}.mid`, bytes, 'audio/midi');
      say('已导出多轨 MIDI（SMF Type-1，含拍号 / 速度 / 抢拍 Tick）');
    } catch (err) {
      fail(`MIDI 导出失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleWav = async (tracks?: TrackId[]) => {
    if (busy) return;
    setBusy(tracks ? `正在离线渲染 ${tracks.map((t) => TRACK_LABELS[t]).join(' / ')} 分轨…` : '正在离线渲染完整混音 WAV…');
    try {
      // Let the busy label paint before the heavy synchronous scheduling work.
      await new Promise((r) => window.setTimeout(r, 30));
      const res = await renderOfflineWav(score, {
        bpm: score.bpm, keyOffset, swing, defaultPushScope: pushScope, barLength: st().barLength, mixer, tracks,
      });
      const label = tracks ? `-${tracks.join('-')}` : '';
      download(`${fileBase}${label}.wav`, wavBlob(res.wav), 'audio/wav');
      say(`WAV 已导出（${res.durationSec.toFixed(1)} 秒，${Math.round(res.sampleRate / 1000)} kHz / 16-bit 立体声）`);
    } catch (err) {
      fail(`WAV 渲染失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(null);
    }
  };

  const handlePng = async (theme: Theme) => {
    if (busy) return;
    setBusy('正在生成高清 PNG…');
    try {
      const bytes = await renderScorePng(score, { keyOffset, spelling, theme });
      download(`${fileBase}-${theme}.png`, bytes, 'image/png');
      say(theme === 'print' ? '已导出纯白省墨打印版 PNG' : '已导出纯黑舞台版 PNG');
    } catch (err) {
      fail(`PNG 导出失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(null);
    }
  };

  const handlePdf = async (theme: Theme) => {
    if (busy) return;
    setBusy('正在排版 A4 PDF…');
    try {
      const blob = await renderScorePdf(score, { keyOffset, spelling, theme });
      download(`${fileBase}-${theme}.pdf`, blob, 'application/pdf');
      say(theme === 'print' ? '已导出纯白省墨 A4 PDF' : '已导出舞台版 A4 PDF');
    } catch (err) {
      fail(`PDF 导出失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(null);
    }
  };

  const makeDoc = () => {
    const s = st();
    return makeSharedDocFromScore(s.score, {
      keyOffset: s.keyOffset, view: s.view, swing: s.swing, pushScope: s.pushScope,
      barLength: s.barLength, loopCount: s.loopCount, mixer: s.mixer, practice: s.practice,
    });
  };

  const handleText = () => {
    download(`${fileBase}.txt`, exportText(score, { keyOffset, spelling }), 'text/plain;charset=utf-8');
    say('已导出纯文本和弦谱（每行 4 小节）');
  };
  const handleChordProFile = () => {
    download(`${fileBase}.cho`, chordProExport(score, { keyOffset, spelling }), 'text/plain;charset=utf-8');
    say('已导出 ChordPro (.cho)');
  };
  const handleMusicXmlFile = () => {
    download(`${fileBase}.musicxml`, exportMusicXml(score, { keyOffset, spelling }), 'application/vnd.recordare.musicxml+xml;charset=utf-8');
    say('已导出 MusicXML 4.0（无远程 DOCTYPE）');
  };
  const handleJsonDownload = () => {
    const doc = makeDoc();
    download(`${fileBase}.chordband.json`, serializeSharedDoc(doc), 'application/json;charset=utf-8');
    say('已导出完整 JSON 工程（曲谱 + 混音台 + 练习设置）');
  };

  const handleIrealCopy = async () => {
    const text = ireal.parts.map((p) => p.url).join('\n');
    const ok = await copyText(text);
    if (ok) {
      say(`已复制 ${ireal.parts.length} 个 irealb:// 链接${ireal.degradedPushCount > 0 ? `（已自动剥离 ${ireal.degradedPushCount} 处抢拍标记）` : ''}`);
    } else {
      fail('剪贴板不可用，请手动选择下方链接复制');
    }
  };
  const handleIrealHtml = () => {
    const html = buildIrealHtml(ireal.parts, `${score.title} · ChordBand Web 歌单`);
    download(`${fileBase}-playlist.html`, html, 'text/html;charset=utf-8');
    say(`已导出 .html 歌单（${ireal.parts.length} 首${ireal.parts.length > 1 ? '，每首为独立 Part' : ''}）`);
  };

  const handleGenerateShare = (silent = false): string => {
    const doc = makeDoc();
    const url = buildShareUrl(window.location.href, doc);
    setShareUrl(url);
    setShareLen(url.length);
    if (!silent) say('分享链接已生成，打开后自动载入曲谱与混音 / 练习设置');
    return url;
  };
  const handleShareCopy = async () => {
    const url = shareUrl || handleGenerateShare(true);
    const ok = await copyText(url);
    if (ok) say('分享链接已复制，可直接发给队友');
    else fail('剪贴板不可用，请手动复制下方链接');
  };

  const handleCopySmall = async (text: string, label: string) => {
    const ok = await copyText(text);
    if (ok) say(`已复制${label}`);
    else fail(`剪贴板不可用，无法复制${label}`);
  };

  const runImport = (kind: 'text' | 'chordpro' | 'json' | 'ireal', rawOverride?: string) => {
    const raw = (rawOverride ?? importValue).trim();
    if (!raw) {
      fail('请先粘贴要导入的内容，或选择一个文件');
      return;
    }
    try {
      const base = {
        title: score.title, composer: score.composer, key: score.key, bpm: score.bpm, styleId: score.styleId as StyleId, timeSig: score.timeSig,
      };
      if (kind === 'text') {
        const imported = importText(raw, base);
        st().loadDocument(imported, { mixer, toast: `已导入纯文本谱（${imported.bars.length} 小节）` });
      } else if (kind === 'chordpro') {
        const imported = chordProImport(raw, { styleId: score.styleId as StyleId, bpm: score.bpm, timeSig: score.timeSig });
        st().loadDocument(imported, { mixer, toast: `已导入 ChordPro 谱面（${imported.bars.length} 小节）` });
      } else if (kind === 'json') {
        const doc = parseSharedDocJson(raw);
        applySharedDoc(doc, '已导入 JSON 曲谱与练习设置');
      } else {
        const { score: imported, partCount } = irealInputToScore(raw);
        st().loadDocument(imported, {
          mixer: createDefaultMixer(imported.styleId),
          toast: `已导入 iReal 兼容谱面（${imported.bars.length} 小节${partCount > 1 ? `，合并 ${partCount} 个分片` : ''}）`,
        });
      }
    } catch (err) {
      fail(`导入失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleFile = (file: File) => {
    const ext = file.name.toLowerCase().split('.').pop() ?? '';
    file.text().then((text) => {
      setImportValue(text);
      if (ext === 'json') runImport('json', text);
      else if (ext === 'cho' || ext === 'chordpro') runImport('chordpro', text);
      else if (ext === 'html' || ext === 'htm' || ext === 'ireal') runImport('ireal', text);
      else runImport('text', text);
    }).catch((err) => fail(`文件读取失败：${err instanceof Error ? err.message : String(err)}`));
  };

  const btn = 'btn btn-ghost h-8 px-3 text-[11.5px] font-bold';
  const primary = 'btn btn-accent h-8 px-3 text-[11.5px] font-bold';

  return (
    <Modal
      title="导出与分享"
      subtitle="全部在浏览器本地生成，不上传任何数据 · 导出采用当前实际演奏调（已应用底部移调胶囊）"
      icon="download"
      onClose={close}
      widthClass="max-w-3xl"
      testId="export-modal"
      footer={(
        <div className="flex w-full items-center justify-between gap-3">
          <span className="truncate text-[11px] text-faint">{busy ? <span className="inline-flex items-center gap-1.5 text-accent"><Spinner /> {busy}</span> : 'iReal 兼容链接 / MusicXML 4.0 / ChordPro / SMF Type-1 / 离线 WAV / PNG / A4 PDF'}</span>
          <button type="button" className="btn btn-accent h-9 px-4 text-[12px]" onClick={close}>关闭</button>
        </div>
      )}
    >
      <div className="mb-3 flex flex-wrap items-center gap-1.5 border-b border-[var(--line)] pb-2.5">
        {TABS.map((t) => (
          <button
            key={t.id} type="button" className={`tab-pill ${tab === t.id ? 'is-active' : ''}`}
            onClick={() => setTab(t.id)} data-testid={`export-tab-${t.id}`}
          >
            <Icon name={t.icon} size={13} />
            {t.label}
          </button>
        ))}
      </div>

      {notice && (
        <div className="mb-2.5 rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[11px] leading-relaxed text-muted" data-testid="export-notice">
          {notice}
        </div>
      )}

      {/* ── Interchange tab ─────────────────────────────────────────────── */}
      {tab === 'interchange' && (
        <div className="space-y-3">
          <section className="export-card" data-testid="ireal-card">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h4><Icon name="link" size={14} className="text-accent" /> iReal 兼容格式（`irealb://` 链接 + `.html` 歌单）</h4>
                <p className="mt-0.5">使用社区公开的 `1r34LbKcu7` 前缀与 50 字符分块混淆规则独立编解码，可直接导入兼容的看谱 App。本软件与相关商标持有人无关联。</p>
              </div>
              <span className="pill flex-none">{ireal.parts.length} 个部分 · 共 {ireal.totalBars} 小节</span>
            </div>

            <div
              className={`mt-2 rounded-lg border px-3 py-2 text-[11.5px] font-semibold leading-relaxed ${ireal.degradedPushCount > 0 ? 'border-[color-mix(in_srgb,var(--accent)_45%,transparent)] bg-[var(--accent-soft)] text-accent' : 'border-[var(--line)] bg-[var(--panel)] text-muted'}`}
              data-testid="export-ireal-degrade-warning"
            >
              {ireal.degradedPushCount > 0
                ? `已自动剥离 ${ireal.degradedPushCount} 处抢拍标记以兼容目标格式（^ / ^^ 已吸附至对应正拍；休止 / 短奏 / 长音的点号修饰也会被目标格式忽略）`
                : '未检测到需要降级的抢拍标记（^ / ^^）；目标格式最小粒度为 1 拍。'}
            </div>

            <label className="mt-2 flex cursor-pointer items-center gap-2 text-[11.5px] font-semibold text-ink">
              <input
                type="checkbox" checked={splitLong} onChange={(e) => setSplitLong(e.target.checked)}
                data-testid="ireal-split-toggle" className="h-3.5 w-3.5 accent-[var(--accent)]"
              />
              超过 48 小节时自动拆分并打包进同一份 .html 歌单
              <span className="font-normal text-faint">
                （{ireal.wasLong ? (splitLong ? `当前 ${score.bars.length} 小节 → 拆为 ${ireal.parts.length} 个 Part` : `当前 ${score.bars.length} 小节，未分片可能超出目标画布`) : '当前 ≤ 48 小节，无需拆分'}）
              </span>
            </label>

            {ireal.wasLong && !splitLong && (
              <div className="mt-1.5 text-[11px] text-[var(--rest-mark)]">提示：曲目超过 48 小节，建议勾选自动拆分，避免目标软件画布溢出截断。</div>
            )}

            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <button type="button" className={primary} onClick={handleIrealCopy} data-testid="export-ireal-copy">
                <Icon name="copy" size={13} /> 复制 {ireal.parts.length > 1 ? `${ireal.parts.length} 个 ` : ''}irealb:// 链接
              </button>
              <button type="button" className={btn} onClick={handleIrealHtml} data-testid="export-ireal-html">
                <Icon name="download" size={13} /> 下载 .html 歌单
              </button>
            </div>
            <textarea
              readOnly value={ireal.parts.map((p) => p.url).join('\n')}
              className="field-input mt-2 h-[74px] w-full resize-none !text-[10px] leading-relaxed !text-faint"
              aria-label="irealb 链接预览" data-testid="ireal-url-preview" spellCheck={false}
            />
            {ireal.parts.length > 1 && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {ireal.parts.map((p) => (
                  <span key={p.index} className="pill">{p.title} · {p.bars} 小节</span>
                ))}
              </div>
            )}
          </section>

          <div className="grid gap-3 sm:grid-cols-2">
            <section className="export-card">
              <h4><Icon name="fileText" size={14} className="text-accent" /> MusicXML 4.0（.musicxml）</h4>
              <p className="mt-0.5">标准 Partwise 结构，含 `&lt;harmony&gt;` 根音 / 性质 / 斜杠低音 / 变化延伸音 degree、拍号、速度、小节线、反复、排练号与斜杠记谱；不写入远程 DOCTYPE，可离线直接打开。</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button type="button" className={primary} onClick={handleMusicXmlFile} data-testid="export-musicxml">
                  <Icon name="download" size={13} /> 导出 .musicxml
                </button>
                <button type="button" className={btn} onClick={() => handleCopySmall(exportMusicXml(score, { keyOffset, spelling }), ' MusicXML 源码')} data-testid="copy-musicxml">
                  <Icon name="copy" size={13} /> 复制源码
                </button>
              </div>
            </section>

            <section className="export-card">
              <h4><Icon name="fileText" size={14} className="text-accent" /> ChordPro（.cho）</h4>
              <p className="mt-0.5">标准元数据指令 `{'{title:}'}` `{'{artist:}'}` `{'{key:}'}` `{'{tempo:}'}` `{'{time:}'}`，每行 4 小节的和弦网格（如 `| [G] [D/G] | [C/G] [D/G] |`），适配 MobileSheets、OnSong 等。</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button type="button" className={primary} onClick={handleChordProFile} data-testid="export-chordpro">
                  <Icon name="download" size={13} /> 导出 .cho
                </button>
                <button type="button" className={btn} onClick={() => handleCopySmall(chordProExport(score, { keyOffset, spelling }), ' ChordPro 文本')} data-testid="copy-chordpro">
                  <Icon name="copy" size={13} /> 复制文本
                </button>
              </div>
            </section>
          </div>

          <section className="export-card">
            <h4><Icon name="upload" size={14} className="text-accent" /> 导入谱面（文本 / JSON / ChordPro / iReal 兼容链接或 .html 歌单）</h4>
            <textarea
              value={importValue}
              onChange={(e) => setImportValue(e.target.value)}
              placeholder={'在这里粘贴：\n• 纯文本谱：| G  D/G | C/G  D/G |\n• irealb://Title=Composer=Style=Key=n=... 链接，或 .html 歌单源码（多 Part 自动合并）\n• MusicXML 之外的本工具 JSON 工程 / ChordPro .cho 文本'}
              className="field-input mt-2 h-[86px] w-full resize-y !text-[11px] leading-relaxed"
              data-testid="import-textarea" spellCheck={false}
            />
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <button type="button" className={btn} onClick={() => runImport('text')} data-testid="import-text-apply">导入文本谱</button>
              <button type="button" className={btn} onClick={() => runImport('chordpro')} data-testid="import-chordpro-apply">导入 ChordPro</button>
              <button type="button" className={btn} onClick={() => runImport('json')} data-testid="import-json-apply">导入 JSON</button>
              <button type="button" className={btn} onClick={() => runImport('ireal')} data-testid="import-ireal-apply">导入 iReal 兼容</button>
              <span className="mx-1 h-4 w-px bg-[var(--line)]" />
              <button type="button" className={btn} onClick={() => fileRef.current?.click()}>
                <Icon name="upload" size={13} /> 选择文件…
              </button>
              <input
                ref={fileRef} type="file" className="hidden" data-testid="import-file"
                accept=".txt,.text,.json,.cho,.chordpro,.html,.htm,.ireal"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFile(f);
                  e.currentTarget.value = '';
                }}
              />
            </div>
            <p className="mt-1.5">可把兼容看谱软件导出的 `.html` 歌单文件直接选入或拖入上框内容区域：多 Part 歌单会按 `曲名 (Part N)` 自动合并回完整曲谱，随后可继续添加 `^` / `^^` 抢拍与自定义音色。导入会替换当前曲谱，可用撤销或重新打开示范曲恢复。</p>
          </section>
        </div>
      )}

      {/* ── Audio tab ───────────────────────────────────────────────────── */}
      {tab === 'audio' && (
        <div className="space-y-3">
          <section className="export-card">
            <h4><Icon name="music" size={14} className="text-accent" /> 标准多轨 MIDI（.mid · SMF Type-1）</h4>
            <p className="mt-0.5">5 轨结构：Conductor（BPM / 拍号 / 调号 / 拍号变化）+ Comping、Pad、Bass、Drums。重复与房子已展开，`^`（1/8）与 `^^`（1/16）精确到 Tick（PPQ 480），保留各轨 GM Program Change 与混音台音量 / Pan / 混响 CC。</p>
            <div className="mt-2">
              <button type="button" className={primary} onClick={handleMidi} data-testid="export-midi">
                <Icon name="download" size={13} /> 导出多轨 .mid
              </button>
            </div>
          </section>

          <section className="export-card">
            <h4><Icon name="music" size={14} className="text-accent" /> 离线 WAV（OfflineAudioContext 超实时渲染）</h4>
            <p className="mt-0.5">严格遵循当前混音台 Mute / Solo / 音量 / Pan / 混响、移调、Swing、小节长度（0.5x / 1x / 2x）与 A-B 之外的完整曲谱（反复已展开）。44.1 kHz / 16-bit 立体声 PCM，含效果尾音，音量峰值超限时自动归一化。</p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <button type="button" className={primary} disabled={!!busy} onClick={() => void handleWav()} data-testid="export-wav">
                {busy ? <Spinner /> : <Icon name="download" size={13} />} 渲染完整混音 .wav
              </button>
              <span className="mx-1 h-4 w-px bg-[var(--line)]" />
              <span className="text-[11px] text-faint">分轨 Stems：</span>
              {TRACK_IDS.map((t) => (
                <button key={t} type="button" className={`${btn} !h-7 !px-2.5 !text-[10.5px]`} disabled={!!busy} onClick={() => void handleWav([t])} data-testid={`export-wav-stem-${t}`}>
                  {TRACK_LABELS[t].split(' ')[0]}
                </button>
              ))}
            </div>
            {score.bars.length > 64 && <p className="mt-1.5 text-[11px] text-faint">当前曲谱 {score.bars.length} 小节，离线渲染可能需要数秒至十余秒，请保持页面打开。</p>}
          </section>
        </div>
      )}

      {/* ── Image tab ───────────────────────────────────────────────────── */}
      {tab === 'image' && (
        <div className="space-y-3">
          <section className="export-card">
            <h4><Icon name="fileText" size={14} className="text-accent" /> 精简乐谱概览（4 小节 / 行，自动排版）</h4>
            <p className="mt-0.5">包含曲名、作曲、当前调性、BPM、拍号、风格、小节号、段落标记、反复 / 房子、抢拍与停顿角标、斜杠低音和底部曲式备注。导出会应用当前移调与等音拼写。</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <div className="rounded-lg border border-[var(--line)] p-2.5">
                <div className="text-[12px] font-extrabold text-ink">高清 PNG</div>
                <p className="mb-2">2× 像素密度（2800px 宽），长曲目输出为一张纵向长图。</p>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" className={primary} onClick={() => void handlePng('stage')} disabled={!!busy} data-testid="export-png-stage">
                    <Icon name="download" size={13} /> 纯黑舞台版
                  </button>
                  <button type="button" className={btn} onClick={() => void handlePng('print')} disabled={!!busy} data-testid="export-png-print">
                    <Icon name="download" size={13} /> 纯白打印版
                  </button>
                </div>
              </div>
              <div className="rounded-lg border border-[var(--line)] p-2.5">
                <div className="text-[12px] font-extrabold text-ink">可打印 A4 PDF（横向）</div>
                <p className="mb-2">超长曲谱自动分页，每页带页码；A4 打印可直接带上演出台。</p>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" className={primary} onClick={() => void handlePdf('print')} disabled={!!busy} data-testid="export-pdf-print">
                    <Icon name="download" size={13} /> 纯白省墨 PDF
                  </button>
                  <button type="button" className={btn} onClick={() => void handlePdf('stage')} disabled={!!busy} data-testid="export-pdf-stage">
                    <Icon name="download" size={13} /> 舞台版 PDF
                  </button>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ── Share tab ───────────────────────────────────────────────────── */}
      {tab === 'share' && (
        <div className="space-y-3">
          <section className="export-card">
            <h4><Icon name="link" size={14} className="text-accent" /> 压缩分享链接（URL Hash）</h4>
            <p className="mt-0.5">把曲谱、混音台、移调 / 乐器视图、Swing、循环与 A-B / 自动提速设置经 LZ 压缩进 `#s=…` 片段；纯前端静态托管即可使用，打开链接自动载入，200 小节长曲也能装进一条链接。队友打开后可直接播放与继续编辑。</p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <button type="button" className={primary} onClick={() => handleGenerateShare()} data-testid="generate-share-url">
                <Icon name="link" size={13} /> 生成分享链接
              </button>
              <button type="button" className={btn} onClick={() => void handleShareCopy()} data-testid="share-copy">
                <Icon name="copy" size={13} /> 复制链接
              </button>
              {shareLen > 0 && <span className="text-[10.5px] font-mono text-faint">长度 {shareLen.toLocaleString()} 字符</span>}
            </div>
            <textarea
              readOnly value={shareUrl} placeholder="点击“生成分享链接”后在此显示完整 URL"
              className="field-input mt-2 h-[72px] w-full resize-none !text-[10.5px] leading-relaxed !text-faint"
              data-testid="share-url-output" aria-label="分享链接" spellCheck={false}
              onFocus={(e) => e.currentTarget.select()}
            />
          </section>

          <section className="export-card">
            <h4><Icon name="fileText" size={14} className="text-accent" /> 纯文本谱与完整 JSON 工程</h4>
            <p className="mt-0.5">纯文本格式每行 4 小节、用 `|` 分隔，适合聊天窗口与论坛直接粘贴交换；JSON 工程保留全部小节修饰、曲式备注、混音台与练习设置，可在“跨软件互通”页的导入区还原。</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button type="button" className={primary} onClick={handleText} data-testid="export-text">
                <Icon name="download" size={13} /> 导出纯文本 .txt
              </button>
              <button type="button" className={btn} onClick={() => handleCopySmall(exportText(score, { keyOffset, spelling }), '纯文本谱')} data-testid="copy-text">
                <Icon name="copy" size={13} /> 复制文本谱
              </button>
              <button type="button" className={btn} onClick={handleJsonDownload} data-testid="export-json">
                <Icon name="download" size={13} /> 导出 JSON 工程
              </button>
              <button type="button" className={btn} onClick={() => handleCopySmall(serializeSharedDoc(makeDoc()), ' JSON 工程')} data-testid="copy-json">
                <Icon name="copy" size={13} /> 复制 JSON
              </button>
            </div>
          </section>
        </div>
      )}
    </Modal>
  );
}
