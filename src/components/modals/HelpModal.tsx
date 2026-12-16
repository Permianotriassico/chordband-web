import { Icon } from '../Icon';
import { Modal } from '../Modal';
import { useAppStore } from '../../store/useAppStore';

const SHORTCUTS: Array<[string, string]> = [
  ['空格（格子编辑中）', '提交当前和弦并跳到下一拍；最后一小节会自动追加新小节'],
  ['Tab / Shift+Tab', '提交并跳到下一 / 上一小节（同一拍位）'],
  ['方向键 ← → ↑ ↓', '在当前行 / 相邻小节之间移动拍位格子'],
  ['^', '切换抢拍：无 → 1/8 抢拍 ^ → 1/16 抢拍 ^^ → 无'],
  ['Enter', '提交当前格并退出输入（保留格子选中）'],
  ['Esc', '取消当前输入并取消选中'],
  ['Ctrl+Z / Ctrl+Y（或 Ctrl+Shift+Z）', '撤销 / 重做（最多 80 步）'],
  ['Ctrl+C / Ctrl+V', '复制 / 粘贴当前小节；先 Shift+点击小节号选择多小节可批量复制粘贴'],
  ['直接键入字符', '选中格子后直接键入即开始录入；无选中时直接键入会从第一格开始'],
  ['空格（未编辑时）', '播放 / 停止伴奏'],
  ['Shift+点击小节号', '选择多小节范围（用于批量复制 / 粘贴）'],
  ['点击小节号', '打开小节设置：拍号 / 反复 / 一·二房子 / 小节线 / 段落标记'],
];

const SYNTAX: Array<[string, string, string]> = [
  ['三和弦', 'C  Cm  C-  C+  Caug  Co  Cdim  C5', '大三 / 小三 / 增 / 减 / 强力和弦'],
  ['七和弦', 'C7  Cmaj7  CΔ  CΔ7  Cm7  C-7  Cø  Cm7b5  Cdim7  CmMaj7', '属七 / 大七 / 小七 / 半减 / 减七 / 小大七'],
  ['挂留与六和弦', 'Csus2  Csus4  C7sus4  C9sus4  C6  Cm6  C69  C6/9  Cm69', '6/9 会和斜杠低音自动区分'],
  ['加音', 'Cadd9  Cmadd9  Cadd11  Cadd13', '在基础三和弦上增加色彩音'],
  ['延伸与变化', 'C9  Cmaj9  Cm9  C11  Cm11  C13  Cmaj13  Cm13  C7b9  C7#9  C7#11  C7b13  C7alt  C7b5  C7#5  G7b9b13  Cmaj9#11', '可自由复合变化音'],
  ['斜杠低音', 'D/G  C/G  Am7/D  Em/Db  G/B', '贝斯严格演奏指定低音；移调时低音独立重拼写（D/G +2 → E/A）'],
  ['抢拍', '^C7  ^^Dsus4  ^G7b9b13/B..', '^ 提前 1/8（Swing/12/8 自动落在最后一个三连音）；^^ 提前 1/16'],
  ['休止 / 齐奏 / 长音', 'C.  G7..  Em...  N.C.  .', '. 全乐队休止；.. 短促齐奏后切音；... 和声与贝斯长音、鼓组停或仅留镲片'],
  ['小节重复', '%', '单独放在小节第一格 = 重复上一小节全部和弦与抢拍/休止修饰'],
  ['特殊', 'N.C.  .  ^N.C.', 'N.C. = 无和弦休止；单独的 . 也是全乐队休止'],
];

export function HelpModal() {
  const close = () => useAppStore.getState().setModal(null);
  return (
    <Modal
      title="语法与快捷键"
      subtitle="ChordBand Web 快速上手 · 所有和弦、抢拍与练习技巧"
      icon="help"
      onClose={close}
      widthClass="max-w-[760px]"
      testId="help-modal"
    >
      <div className="flex flex-col gap-5">
        <section>
          <h3 className="mb-2 flex items-center gap-2 text-[12px] font-extrabold uppercase tracking-[0.1em] text-accent">
            <Icon name="keyboard" size={14} />
            键盘流与快捷操作
          </h3>
          <div className="overflow-hidden rounded-xl border border-line">
            <table className="w-full border-collapse text-left text-[12px]">
              <tbody>
                {SHORTCUTS.map(([keys, desc], i) => (
                  <tr key={keys} className={i % 2 === 0 ? 'bg-[color-mix(in_srgb,var(--raised)_35%,transparent)]' : ''}>
                    <td className="w-[205px] border-b border-line px-3 py-2 align-top font-mono text-[11px] font-bold text-ink">{keys}</td>
                    <td className="border-b border-line px-3 py-2 align-top leading-relaxed text-muted">{desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section>
          <h3 className="mb-2 flex items-center gap-2 text-[12px] font-extrabold uppercase tracking-[0.1em] text-accent">
            <Icon name="music" size={14} />
            和弦与节奏语法速查
          </h3>
          <div className="flex flex-col gap-1.5">
            {SYNTAX.map(([name, syntax, desc]) => (
              <div key={name} className="rounded-xl border border-line bg-[var(--cell)] px-3 py-2">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="w-[112px] flex-none text-[11px] font-bold text-muted">{name}</span>
                  <code className="font-mono text-[11.5px] font-semibold leading-relaxed text-accent">{syntax}</code>
                </div>
                <p className="mt-1 pl-[124px] text-[11px] leading-relaxed text-faint">{desc}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-xl border border-line bg-[var(--cell)] p-3.5 text-[11.5px] leading-relaxed text-muted">
          <h3 className="mb-1.5 text-[12px] font-extrabold text-ink">工作流提示</h3>
          <ul className="list-disc space-y-1 pl-4">
            <li><b className="text-ink">留空即延续</b>：每个小节默认 4 个拍位格，只填第 1 格即占满 4 拍；第 2 格填和弦则前一个和弦占 2 拍。</li>
            <li><b className="text-ink">快速录入</b>：点击第一格后，直接输入如 <code className="font-mono text-accent">^G7b9b13/B</code>，按空格跳到下一拍继续。</li>
            <li><b className="text-ink">实时移调</b>：底部调性胶囊可一键切换 12 调并在播放中无缝生效；移调乐器与 Capo 仅改变谱面显示。</li>
            <li><b className="text-ink">练习面板</b>：A-B 小节循环、每轮自动 +2/+5 BPM、Tap Tempo、和弦组成音与推荐音阶提示、偏好升/降号。</li>
            <li><b className="text-ink">离线可用</b>：PWA 缓存应用本体；音色采样首次联网后缓存到 IndexedDB，断网或 CDN 异常时自动切换到内置 Web Audio 合成器，绝不静音。</li>
          </ul>
        </section>
      </div>
    </Modal>
  );
}
