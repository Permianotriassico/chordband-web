# ChordBand Web

> 打开浏览器即可使用的**和弦谱编辑 + 智能多声部 MIDI 伴奏生成**纯前端应用。  
> 极简 4 小节/行谱面、空格极速录入、32 种曲风编配、45 种双引擎音色、一键 12 调实时移调、多格式导出，并支持 PWA 离线缓存与本地存储。

ChordBand Web 是一个 **Vite + React 18 + TypeScript + Tailwind CSS + Zustand** 单页应用：没有后端、没有账号、不上传数据，构建产物可直接部署到 GitHub Pages 或任意静态托管。它把「极简谱面 / 练琴交互」与「精准节奏切分编配」结合在一起，定位为乐手随时可用的伴奏与谱面工具，而不是臃肿的多轨钢琴卷帘 DAW。

> **合规声明**：本项目为独立原创实现，与任何商业看谱/伴奏软件（包括 iReal Pro、Band-in-a-Box 等）的商标持有人无关联、未获其背书。文中提及的兼容格式是社区公开的互通规范；所有 UI、编配算法与音色合成都为原创或使用开源依赖，未使用任何闭源软件的采样或反编译代码。

---

## ✨ 功能总览

- **全量和弦解析器**：三和弦、七和弦、挂留/加音、9/11/13 扩展、变化延伸音、斜杠低音、`N.C.`、`%`、`^`/`^^` 抢拍、`.`/`..`/`...` 休止/短奏/长音，兼容 `♯`/`♭`/`Δ`/`ø`/`-` 等写法。
- **200+ 小节防崩溃架构**：支持最多 **512 小节**；谱面虚拟列表 + 细粒度 `React.memo` + 独立播放指针 store / 命令式高亮，播放时只更新当前小节和拍位，不重渲染整棵 200+ 小节树。
- **Lookahead Web Audio 调度器**：每 **25 ms** 轮询，只预排未来 **180 ms** 的音符；不一次性创建成千上万个 AudioNode，250 小节连续播放内存恒定、零时钟漂移。
- **32 种曲风编配引擎**（6 大类）：Voice Leading 声部连接、Rootless/Shell/Power Chord 排列、Walking Bass 半音导音、J-Pop Power Ballad 钢琴柱式/分解 + 弦乐铺底、City Pop 放克切分电吉他 + 八度贝斯、J-Rock 高速八分底鼓 + 抢拍、Latin Clave/Montuno、Electronic 4-on-the-floor 等。
- **45 种音色双引擎**：25 种原声/电声乐器（开源 SoundFont 懒加载 + IndexedDB 缓存 + 断网/加载失败时内置 Web Audio 参数合成兜底）+ 20 种纯 Web Audio 实时合成电子音色；**全部 45 种都有合成兜底，保证绝不静音**。
- **实时不中断控制**：播放中可切换调性、BPM、曲风、0.5x/1x/2x 小节长度、Swing、Push 作用域以及各轨 Mute/Solo/音量/Pan/混响/音色，无需停止重播。
- **智能快速移调**：12 调快速选择盘 + `−1/+1` 半音步进 + 恢复原调；按目标调性五度圈自动选择升降号（`Bb/Eb/Db` 或 `F#/C#/G#`），可手动偏好 `#`/`b`；支持 `C 实音`、`Bb 次中音萨克斯/小号`、`Eb 中音萨克斯`、`吉他 Capo 1–9 品` 的**仅移谱不移音**指法视图。
- **进阶练习**：A-B 小节循环、自动递增 BPM（每循环 +2/+5）、Tap Tempo、Swing 滑块、全局抢拍作用域、当前和弦组成音 + 推荐即兴音阶提示条。
- **多格式导出与互通**：SMF Type-1 `.mid`、OfflineAudioContext 离线 `.wav`（含四轨 Stems）、高清 PNG / A4 PDF（纯白省墨 / 纯黑舞台）、纯文本 / JSON / 压缩 URL Hash 分享链接、**iReal 兼容 `irealb://` 链接与 `.html` 歌单**、**MusicXML 4.0**、**ChordPro**；后三者及文本/JSON/iReal 均支持导入。
- **内置 10 首原创示范曲**：Jazz Blues in Bb、II-V-I 练习、J-Pop Power Ballad、City Pop、J-Rock、Funk/Neo-Soul、Bossa Nova、Synthwave、Acoustic Folk，以及 **200 小节压测模板**。
- **PWA / 离线**：Service Worker 缓存应用外壳，支持安装为桌面/手机应用；本地自动保存曲谱、混音台与练习设置。
- **针对手机竖屏优化**：按参考的极简舞台风格，始终保持 **4 小节/行**；桌面端行高 **108 px**、竖屏 **128 px**（小节内 2×2 拍位网格，斜杠低音在根音下方堆叠），单屏可见 16+ 小节，同时保持大号和弦字体，无横向溢出。

---

## 🧰 技术栈

| 层 | 选型 |
| --- | --- |
| 构建 | Vite 5、TypeScript 5（strict） |
| UI | React 18、Tailwind CSS 3、自研 CSS 变量设计系统（深色舞台 / 浅色纸质主题） |
| 状态 | Zustand 4（应用主 store + 独立高频播放指针 store） |
| 乐理/编配 | 纯 TypeScript 无副作用模块（解析、移调、时间线、编配、导出共用） |
| 音频 | 原生 Web Audio API（实时 Lookahead 调度 + OfflineAudioContext + 参数合成 + SoundFont 采样缓存） |
| 测试 | Vitest 2 + jsdom；Playwright-core 驱动本机 Chrome 做 E2E |
| 导出 | 自研 SMF/WAV/iReal/MusicXML/ChordPro 编解码；jsPDF（按需动态加载）生成 A4 PDF；lz-string 压缩 URL Hash |

---

## 🚀 快速开始

环境要求：**Node.js 20+**、npm 10+，推荐最新版 Chrome / Edge / Safari / Firefox。

```bash
npm install
npm run dev        # 本地开发，打开终端提示的地址（默认 http://localhost:5173）
npm run build      # TypeScript 类型检查 + 生产构建到 dist/
npm run preview    # 本地预览构建产物（默认 http://localhost:4173）
npm run test       # Vitest 单元测试（299 项）
npm run e2e        # 浏览器 E2E（先启动 preview，并确保已安装 Chrome）
```

E2E 说明：

```bash
# 终端 A
npm run preview -- --port 4173 --host 127.0.0.1
# 终端 B（Windows 默认查找 C:/Program Files/Google/Chrome/Application/chrome.exe）
npm run e2e -- http://127.0.0.1:4173/ D:/OpenCode/temp
# 可用环境变量 CB_URL / CHROME_PATH / CB_OUT 覆盖
```

`npm run gate` 会顺序运行 `typecheck → test → build`。

---

## 🎼 谱面规则与和弦语法速查

### 空格划拍（Slot）规则

- 每小节按拍位分成若干格（4/4 为 4 格；3/4 为 3 格；2/4 为 2 格；5/4 为 5 格；6/8 为 2 格；12/8 为 4 格）。
- 在某格输入和弦后，后面的空格代表**该和弦持续占满**，直到下一个非空格：
  - `| G [空] D/G [空] |` → 前 2 拍 G、后 2 拍 D/G。
  - `| C [空] [空] [空] |` → C 占满 4 拍。
- 4 格全填 = 每拍换一个和弦。
- 每个小节可单独覆盖拍号（小节设置弹窗）、反复起止 `|:` `:|`、一/二房子 `1.` `2.`、小节线（单线/双线/终止线）与段落标记 `in / A / B / C / D / V / Segno / Coda`。
- **曲式脚本驱动演奏顺序**：当曲式字段是纯段落序列（如 `A-A-B-A`、紧凑写法 `AABA` / `aaba`、`A×2-B-A`、`intro-A-A-B-A×2`，可用 `-` / 空格 / 逗号分隔，括号注释如 `(solo)` 会被忽略），且每个段落名在谱面中**唯一存在**（点击小节号 → 段落，给每段首小节打上 `A`、`B` 等标记）时，播放、MIDI 与 WAV 会按曲式展开：
  - 只写一遍 A 段（2 小节）和 B 段（2 小节），标记段落并在曲式里填 `A-A-B-A`，就会按 **A → A → B → A** 演奏共 8 小节；乐谱本身仍只保留 A、B 两段，保持简洁。
  - 播放高亮会映射回原始写定小节；顶部显示 `→ 演奏 N 小节`，曲式条显示 `演奏 N 小节` 徽标。小节内的反复记号会在每一次段落重复时独立展开。
  - 支持 `intro` 作为段落 `in` 的别名、`×N` / `xN` / `*N` 重复计数（1–8 次）；最多展开 2048 小节。
  - 若曲式只是说明文字（如 `Through-composed · 200 bars`）、引用了不存在的段落（如没写 C 段却填了 `C(solo)`）或存在重名段落，则**不展开**，自动退回按写定顺序播放；顶部曲式条显示「仅备注」，「曲名信息」弹窗会实时提示具体原因（缺少哪个段落等）。
  - 曲式也显示在谱面顶部，并写入纯文本 / PNG / PDF 等乐谱类导出；描述性说明文字仍可作为普通备注使用。

### 和弦符号

```text
根音:      C D E F G A B  +  # / b（也接受 ♯ / ♭）
三和弦:    G（省略后缀大三）  Cm / C-  Caug / C+  Cdim / Co  C5（强力和弦）
七和弦:    C7  Cmaj7 / CΔ7  Cm7 / C-7  Cm7b5 / Cø / Cø7  Cdim7 / Co7  CmMaj7 / CmΔ7
挂留/加音: Csus2  Csus4  C7sus4  C6  Cm6  C69 / C6/9  Cadd9  Cadd11  Cmadd9
延伸/变化: C9  Cmaj9  Cm9  C11  Cm11  C13  Cmaj13  Cm13
           C7b9  C7#9  C7#11  C7b13  C7alt  C7b5  C7#5  C7b9b13  Cmaj9#11
斜杠低音:  D/G  C/G  Am7/D  Em/Db  G/B   （贝斯严格演奏指定低音，和声声部继续平滑连接）
特殊记号:  N.C.（无和弦）   %（重复上一小节）
```

### 节奏修饰符（可叠加在任意和弦/拍位上）

| 写法 | 含义 | 调度细节 |
| --- | --- | --- |
| `^C7` | 提前一个 8 分音符（1/8 Push） | Straight 下提前 240 tick；Swing 下按摇摆比例提前到反拍三连音位置（如 67% ≈ 320 tick）；6/8、12/8 下为前一个三连音 240 tick |
| `^^Dsus4` | 提前一个 16 分音符（1/16 Push） | 简单拍号提前 120 tick；复合拍号提前 120 tick |
| `C.` | Rest 休止 | 该拍位起全乐队静音 |
| `G7..` | Shot 短促齐奏 | 全乐队在起点齐奏短音后立即切音休止 |
| `Em...` | Hold 长音保持 | 和声与贝斯长音延留，鼓组只留镲片呼吸感 |
| `^` 单独输入 | 循环切换当前格 无 → `^` → `^^` → 无 | 也可用移动端键盘或格子角标切换 |

- 抢拍作用域默认「全乐队（和声 + 贝斯 + 鼓）」；可在练习弹窗切换全局作用域为「和声 + 贝斯」或「仅和声」。未被包含的轨道保持正拍，同时被提前的和弦会清除其抢拍窗口内上一和弦的冲突击点。
- 重音/和声型风格（如 J-Pop、City Pop、J-Rock）大量使用 `^`/`^^` 来制造 Band-in-a-Box 式精准切分。

---

## ⌨️ 快捷键与双模式录入

### 桌面端键盘流

| 按键 | 焦点不在输入框时 | 正在编辑格子时 |
| --- | --- | --- |
| 直接键入 `C D E F G A B 7 m # b / % . ^` 等 | 从选中格开始录入/自动追加到曲末 | 继续输入当前和弦草稿 |
| `Space` | 播放 / 停止伴奏 | 提交草稿并跳到下一拍位（末小节自动追加小节） |
| `Tab` / `Shift+Tab` | — | 跳到下一 / 上一小节第 1 格（向后自动追加） |
| 方向键 `← → ↑ ↓` | — | 在拍位 / 小节间移动光标 |
| `Enter` / `F2` | 编辑选中格 | 完成输入并退出编辑 |
| `Esc` | 取消选择 / 清除 A-B 选择 | 取消编辑 |
| `Delete` / `Backspace`（非输入态） | 清空选中格 | 普通删除字符 |
| `^`（非输入态且已选中） | 切换 1/8 → 1/16 → 无抢拍 | 输入字符 |
| `Ctrl/⌘ + Z` / `Ctrl + Y` / `Ctrl + Shift + Z` | 撤销 / 重做（最多 80 步） | — |
| `Ctrl/⌘ + C` / `Ctrl/⌘ + V`（非输入态） | 复制选中范围（或当前小节）/ 粘贴覆盖 | — |
| `Shift + 点击小节号` | 选择连续小节范围（配合复制/粘贴） | — |

### 移动端 / 触控虚拟和弦键盘

点击任意格子后，底部弹出紧凑和弦矩阵：根音 `C–B`、`♭/#`、`m`、`7/maj7/m7/sus4/dim/ø/all`、`9/6/maj9/m9/13/add9/sus2/m7b5`、斜杠 `/`、抢拍 `^/^^`、休止/保持 `./../...`、`%`、`N.C.`、退格、`下一步`、`小节线`、`小节设置` 等按钮。根音与升降号按钮会智能替换当前草稿的根音并保留后缀，斜杠后录入低音。

---

## 🎸 32 种曲风（6 大类）

完整元数据、默认 BPM / Swing 与推荐音色见 [`src/styles/catalog.ts`](src/styles/catalog.ts)，节奏型蓝图见 [`src/styles/patterns.ts`](src/styles/patterns.ts)，编配实现见 [`src/styles/engine.ts`](src/styles/engine.ts)。

| 大类 | 曲风（默认 BPM / Swing） |
| --- | --- |
| **Jazz 爵士 (7)** | Medium Swing (120 / 67%)、Up-Tempo Swing (240 / 67%)、Slow Jazz Ballad (64 / 58%)、Bossa Nova (132 / 0%)、Jazz Waltz (3/4, 138 / 67%)、Gypsy Jazz / Manouche (190 / 67%)、Jazz-Funk Fusion (110 / 18%) |
| **Pop / 日系与都市流行 (6)** | Pop Ballad (76)、J-Pop Power Ballad (80)、City Pop (112)、Acoustic Folk / Ballad (96)、Disco (120)、Indie Pop (126) |
| **Rock / 重型摇滚 (6)** | Classic Rock (120)、Pop-Rock (132)、J-Rock / Visual Kei (172)、Rock 12/8 (84, preferred 12/8)、Blues Shuffle (112 / 67%)、Hard Rock / Heavy Metal (148) |
| **Soul / Funk / Groove (5)** | Funk (104)、Glam Funk (118)、R&B / Neo-Soul (86 / 22%)、Reggae (76)、Motown Soul (124) |
| **Latin / World (3)** | Salsa / Montuno (184)、Samba (104)、Afrobeat / Calypso (106) |
| **Electronic (5)** | House / 4-on-the-floor (124)、Synthwave / Retro 80s (108)、Lo-Fi Hip-Hop (82 / 26%)、Future Bass / EDM Pop (150)、Drum & Bass / Breakbeat (174) |

编配特性：

- **Voice Leading**：每个和弦按风格生成 Jazz Rootless / Shell、流行柱式、开放排列、吉他扫弦、Power Chord、Funk Dyad、Clavinet、Brass Stab、Synth Stack 等声部，并在相邻和弦间选择总移动最小的排列。
- **Walking Bass**：Jazz / Blues / Gypsy / Waltz 使用真正的 4 拍 Walking Bass——第 1 拍根音（或斜杠低音），中间拍选择和弦内音/经过音，最后一拍半音趋近下一和弦根音；斜杠和弦到达时强制落在指定低音。
- **模式 Bass**：流行/摇滚/日系/Funk/电子等按蓝图生成根音、五度、八度推音、切分与 Slap/Synth 线条；斜杠低音同样是低音线的锚点。
- **拍号适配**：任意风格都可在 4/4、3/4、2/4、6/8、12/8、5/4 下生成健康事件（不支持复合节奏的风格会自动按比例映射）。
- **全局律动**：Swing 摇摆度 0%（Straight）–75%（Hard Swing）；小节长度 0.5x 半速 / 1x / 2x 倍速。

---

## 🎹 45 种音色清单

注册表见 [`src/audio/instruments.ts`](src/audio/instruments.ts)（25 种原声/电声 + 20 种电子 = 45，全部有合成兜底）。

### A. 原声 / 电声乐器（25）

- **键盘 (5)**：Acoustic Grand Piano、Bright Upright Piano、Rhodes Electric Piano、Wurlitzer EP、Hammond B3 Organ
- **吉他 (5)**：Nylon Classical Guitar、Steel Acoustic Guitar、Jazz Hollowbody Clean Guitar、Funk Clean Strat Guitar、Overdrive/Distortion Rock Guitar
- **贝斯 (5)**：Acoustic Upright Bass Pizzicato、Acoustic Upright Bass Arco、Fingered Electric Bass、Picked Electric Bass、Slap / Fretless Electric Bass
- **管弦与色彩乐器 (6)**：Warm String Ensemble、Vibraphone、Marimba、Brass Section、Tenor Sax / Mute Trumpet Pad、Clavinet
- **原声鼓组与打击乐 (4)**：Jazz Brush Kit、Jazz Stick Acoustic Kit、Pop/Rock Punchy Drum Kit、Latin Percussion Kit（康加/邦戈/沙锤/响棒/牛铃等 23 种鼓件）

### B. 电子合成音色（20，纯 Web Audio 实时合成，零加载延迟）

- **电子贝斯 (5)**：808 Sub Bass、Acid 303 Squelch Bass、FM Solid Bass、Analog Saw Synth Bass、Reese Bass
- **电子铺底与和声 (5)**：Warm Analog Poly Pad、Dreamy Lush Synth Pad、Juno Chorus Polysynth、Lo-Fi Dusty Tape Keys、Future Bass Supersaw Chord
- **电子弹拨与质感 (6)**：Pluck Arp Synth、FM Bell / Glass Keys、Vintage Organ Synth、Chiptune 8-bit Square、Wobble Dub Synth、Ambient Vocal / Choir Synth
- **电子鼓机 (4)**：TR-808 Classic Kit、TR-909 House / Techno Kit、Lo-Fi Crushed Drum Kit、Synthwave Gated Reverb Kit

### 双引擎机制

1. **原声/电声**：播放时按需从开源 `midi-js-soundfonts`（MusyngKite，`https://gleitz.github.io/midi-js-soundfonts/MusyngKite/…`）懒加载当前音符采样，并在首次需要时立即用内置 Web Audio 参数合成发声，采样到达后自动用于后续音符；解码后的采样缓存在 **IndexedDB**（`chordband-web-samples`），断网或 CDN 不可用时完全回退到参数合成，绝不静音。MusyngKite 的 MP3 原始母带音量极低（钢琴峰值约 0.03、颤音琴约 0.05），因此采样解码后会按首秒 RMS 自动归一化（目标 0.22、峰值上限 0.9），再以与合成兜底一致的播放增益发声，避免“采样加载完成后突然变小声”。每个乐器连续失败 3 次后会在本次会话停用该乐器的网络请求，避免拖慢播放。
2. **电子音色**： oscillator/FM/滤波/包络/失真/噪声全部实时参数合成，零网络依赖。
3. **离线 WAV**：为避免数万 AudioNode 拖慢渲染，离线渲染使用「单振荡器精简合成 + 轻量延迟混响网络」保持每个音色的包络与音色家族，同时完整应用混音台 Mute/Solo/音量/Pan/混响、移调与速度设置；34 秒伴奏在无头 Chrome 中约 13 秒完成渲染（真机通常更快）。

混音台（底部「混音台」按钮）：每轨可独立切换音色（旋律轨 37 种 / 鼓轨 8 种鼓组）、Volume、Pan、Reverb、Mute、Solo、恢复曲风推荐配置。

---

## 🎛 快速移调与移调乐器视图

- **底部调性移调胶囊**（如 `G` / `Em`）：点击弹出五度圈 12 调选择盘、`−1 / +1` 半音步进与「恢复原调」。移调只改变实际演奏调（`keyOffset`），**播放中切换无需停止重播**，调度器会在下一个未预排事件起无缝使用新音高；谱面显示（含斜杠低音、和弦角标）同步更新。
- **智能等音拼写**：目标调为 `F/Bb/Eb/Ab/Db` 大调或 `D/G/C/F/Bb` 小调等五度圈降号侧时自动使用降号；`G/D/A/E/B/F#/C#` 等升号侧使用升号；中性调采用常见混拼（如 `Eb/Bb` 而非 `D#/A#`），避免 `E#/Cb` 一类反直觉拼写；练习弹窗可强制「偏好 # / 偏好 b」。
- **移调乐器 / Capo 视图（仅移谱不移音）**：`C 实音`、`Bb（次中音萨克斯 / 小号）` 谱面 `+2` 半音、`Eb（中音萨克斯）` 谱面 `+6` 半音、`吉他 Capo 0–9 品` 谱面按变调夹反推指法调（如 Capo 2 时 G 调指法显示 F 和弦指法）。音频始终按底部调性胶囊的实际演奏调播放。所有导出按**实际演奏调**生成。

---

## 🧪 练习工具

- **A-B 小节区间循环**：在练习弹窗设置 A/B 小节，与底部循环次数（1x / 3x / ∞）联动；A/B 会自动排序并钳制到有效范围。若曲谱包含反复，区间取对应写定小节的播放范围。
- **自动递增速度训练**：每次完整循环结束后自动 `+2` 或 `+5` BPM（上限 300），播放中实时更新底部 BPM 显示。
- **Tap Tempo**：底部 `TAP` 按钮，连续点击自动取平均（停顿 2 秒后重新开始）。
- **Swing 滑块 / 全局抢拍作用域**：Swing 0–75%；全局抢拍作用可选全乐队、和声+贝斯、仅和声。
- **和弦提示条**（常驻底部控制栏上方）：选中格子或播放时，显示当前和弦的组成音与推荐即兴音阶（如 `Dm7 → D F A C → Dorian`、`G7alt → Altered`、`Cmaj7#11 → Lydian`、`G7b9 → Half-Whole Diminished`）。

---

## 📤 导出与跨软件互通

入口：右上角「导出」按钮（四个页签：**跨软件互通 / MIDI·WAV / 乐谱 PNG·PDF / 文本·JSON·链接**）。所有乐谱类导出都会应用当前调性移调与等音拼写（实际演奏调、Concert 视图）。

| 格式 | 导出 | 导入 | 说明 |
| --- | --- | --- | --- |
| **SMF Type-1 MIDI (`.mid`)** | ✅ | — | 5 轨：Conductor（BPM、拍号及变化、调号）+ Comping、Pad、Bass、Drums；PPQ 480；反复已展开；保留 `^`/`^^` 的 Tick 精确偏移、GM Program Change、音量/声像/混响 CC。 |
| **离线 WAV (`.wav`)** | ✅ | — | OfflineAudioContext 渲染，44.1 kHz（无头环境可能显示 44 kHz 四舍五入文案）/ 16-bit 立体声 PCM；遵循混音台 Mute/Solo/音量/Pan/混响、移调、Swing、小节长度；支持完整混音或 4 条分轨 Stems；峰值超限自动归一化。 |
| **高清 PNG** | ✅ | — | 2× 像素密度，4 小节/行，长曲目输出纵向长图；支持纯黑舞台版与纯白省墨打印版。 |
| **可打印 A4 PDF** | ✅ | — | A4 横向自动分页（带页码）；纯白省墨版 / 舞台版；jsPDF 按需动态加载。 |
| **纯文本 (`.txt`)** | ✅ | ✅ | 头部注释保存标题/作曲/调性/BPM/风格/拍号/曲式/段落，每行 4 小节，如 `| G  D/G | C/G  D/G | Am7  D7 | G |`。 |
| **JSON 工程 (`.chordband.json`)** | ✅ | ✅ | 完整保留曲谱、所有小节修饰、混音台、移调/视图、Swing、循环与练习设置；导入自动校验并规范化不可信的音色/范围值。 |
| **压缩 URL Hash 分享链接** | ✅ | 打开即载入 | `#s=…` 使用 lz-string 压缩（短键 + 去除随机小节 ID），200 小节模板也能装进几百字符的 Hash；打开后自动载入并还原全部设置。 |
| **iReal 兼容 `irealb://` / `.html` 歌单** | ✅ | ✅ | 见下方详细说明。 |
| **MusicXML 4.0 (`.musicxml`)** | ✅ | — | 见下方详细说明。 |
| **ChordPro (`.cho`)** | ✅ | ✅ | 见下方详细说明。 |

### iReal 兼容格式（社区公开规范，独立实现）

- **链接结构**：`irealb://Title=Composer=Style=Key=n=<ObfuscatedChordData>`（6 字段；每个字段单独 `encodeURIComponent`，用 `=` 连接；第 5 字段固定为 `n`）。也可读取 7–9 字段的现代布局。
- **正文混淆**：明文和弦正文先做三处字面替换（`"   " → "XyQ"`、`" |" → "LZ"`、`"| x" → "Kcl"`），再对每个长度超过 50 的段做对称的 50 字节置换（`hussle`），最后加上社区规范 magic 前缀 `1r34LbKcu7`。解码为严格逆过程（`hussle` 自反），已通过双向往返测试及 120 小节自动分片测试。
- **符号映射**：小节线 `|` `{`(反复起) `}`(反复止) `[` `]`(双线) `Z`(终止线)，段落 `*i *A *B *C *D *V`，房子 `N1`/`N2`，拍号 `T44/T34/T24/T68/T128/T54`，和弦 `D/G` 斜杠低音、`C-7` 小七、`C^7` 大七、`Ch7` 半减七、`Co7` 减七、`C+` 增三，`n` = `N.C.`，`x` = `%`。每小节补足 4 格（逗号分隔）保证 4 小节/行；5/4 使用 `s…l` 紧凑记法。
- **抢拍降级提示**：目标格式最小粒度为 1 拍，不支持 `^`/`^^`。导出时自动把抢拍和弦吸附到对应正拍，并在导出弹窗中以醒目提示显示：`已自动剥离 X 处抢拍标记以兼容目标格式`（`..`/`...` 等点号修饰同样会被忽略）。
- **超长自动分片**：超过 **48 小节** 时默认勾选自动拆分，按每 48 小节生成 `曲名 (Part 1)`、`曲名 (Part 2)`… 并全部打包进同一份 `.html` 歌单（每个条目都是标准 `<a href="irealb://…">` 链接）；120 小节曲谱会被拆为 48/48/24 三个 Part。可在弹窗关闭分片。
- **双向导入**：粘贴 `irealb://` 链接或 `.html` 歌单源码，或选择/拖入 `.html` 文件；多 Part 歌单会按 `曲名 (Part N)` 自动合并回完整曲谱，随后即可继续添加 `^`/`^^` 抢拍与自定义音色。

### MusicXML 4.0

- Partwise 结构（`<score-partwise version="4.0">`），**不写入 `<!DOCTYPE>` 或任何远程 DTD 链接**，避免离线解析报错；可被 MuseScore、Dorico、Sibelius、Band-in-a-Box、JJazzLab 等直接打开。
- 每个和弦使用标准 `<harmony>`：`<root><root-step>/<root-alter>`、`<kind text="原始后缀">标准 kind 值</kind>`、`<bass>`（斜杠低音）与 `<degree>`（`b9/#9/#11/b13/b5/#5/alt` 变化音与 `add9/6/9/7sus4` 等附加音）。
- 保留拍号及小节内变化、调号、BPM（`<metronome>` + `<sound tempo>`）、双线/终止线、反复 `<repeat>`、房子 `<ending>`、段落排练号 `<rehearsal>` 与斜杠记谱（`<notehead>slash</notehead>` 的 unpitched 节奏音符，6/8、12/8 使用附点四分音符）。
- 工具内部有 XML 转义与非法控制字符清理测试（`& < > " '` 及 `\u0000–\u001F` 中的非法码点）。

### ChordPro（`.cho`）

- 导出 `{title:}`、`{artist:}`、`{key:}`、`{tempo:}`、`{time:}`（及可选 `{comment: Form …}`）元数据，正文为每行 4 小节的括号和弦网格：
  ```chordpro
  {title: Rain & Shine}
  {artist: ChordBand Web}
  {key: G}
  {tempo: 84}
  {time: 4/4}

  | [G] [D/G] | [C/G] [D/G] | [Em7] [A7] | [D7] |
  | [C69] | [N.C.] | [%] | [G] |
  ```
- 导入兼容标准指令与 `| [Chord] … |` 网格（可含空小节）；`[G] [D/G]` 这类两个和弦的小节按第 1 拍与后半小节（4/4 为第 3 拍，3/4 为第 3 拍）分布。
- 纯文本与 ChordPro 是紧凑记谱：和弦位置按拍位顺序压缩，不保留“第 2 拍才出现一个和弦且前拍留空”这类精确的空拍起始信息；导出→导入→再导出文本保持一致。

---

## 🎵 内置示范曲（10 首，全部原创）

| # | 曲名 | 风格 / 曲风 | 调 / BPM / 小节 | 亮点 |
| --- | --- | --- | --- | --- |
| 1 | **Blue Hour Blues** | Jazz Blues · Medium Swing | Bb / 120 / 12 | 12 小节布鲁斯、Walking Bass、`^` 抢拍 |
| 2 | **Autumn Walk** | II-V-I · Medium Swing | C / 132 / 16 | 大调 II-V-I、副属与变化属七 |
| 3 | **Rain Letter** | J-Pop Power Ballad | D / 80 / 16 | 钢琴柱式/分解 + 弦乐铺底、斜杠低音、密集 `^`/`^^` |
| 4 | **Midnight Avenue** | City Pop | A / 112 / 12 | 放克电吉他切分、电钢、八度贝斯 |
| 5 | **Blaze Runner** | J-Rock | Em / 172 / 12 | 失真强力和弦、高速八分底鼓、连续抢拍 |
| 6 | **Velvet Steps** | Funk / Neo-Soul | Dm / 88 / 12 | 九/十三和弦、醇厚电钢与微延迟律动 |
| 7 | **Tidal Breeze** | Bossa Nova | F / 132 / 12 | 钢琴切分 + 尼龙吉他拨奏、标准 II-V |
| 8 | **Neon Highway** | Synthwave | C#m / 108 / 12 | 琶音复音合成、锯齿贝斯、门限混响鼓组 |
| 9 | **Paper Kite** | Acoustic Folk | G / 92 / 8 | 钢弦扫弦、尼龙分解、`D/F#`、`G/B` |
| 10 | **Long Road (200 Bars)** | Pop-Rock · Stress Template | C / 122 / **200** | 3/4、2/4、5/4、12/8 临时拍号；休止/短奏/长音；抢拍、`%`、斜杠低音、64 小节循环曲式 |

加载示范曲：右上角「示范曲」→ 点击卡片。曲库定义位于 [`src/songs/index.ts`](src/songs/index.ts)。

---

## 📱 PWA 与本地存储

- `public/manifest.webmanifest` + 192/512 图标，可添加到主屏幕；`public/sw.js` 缓存应用外壳（HTML/JS/CSS/图标），离线仍可打开编辑器。
- 曲谱、主题、调性、移调视图、Swing、循环与混音台自动防抖保存到 `localStorage`（键 `chordband-web:v1`）；重新打开自动恢复。
- 采样缓存存放在 IndexedDB 数据库 `chordband-web-samples`；即使完全离线，所有音色仍由内置参数合成发声。
- SoundFont 采样来自第三方开源 CDN；首次播放某个原声乐器时会在后台按需加载并缓存，之后离线可用。

---

## 🗂 目录结构

```text
chordband-web/
├─ public/                    # PWA manifest、Service Worker、图标
├─ src/
│  ├─ core/                   # chordParser / transposer / timelineCompiler / harmonyHint / 类型与工具（纯函数）
│  ├─ styles/                 # catalog(32 曲风) / voicings(Voice Leading) / patterns(节奏蓝图) / engine(编配)
│  ├─ audio/                  # instruments(45 音色) / drums / synth(参数合成) / sampler(SoundFont+IDB) / engine(Lookahead + AudioGraph) / transport
│  ├─ exporters/              # midi / offlineWav / scoreImage / textFormat / chordpro / musicxml / ireal / share / common
│  ├─ songs/                  # 10 首原创示范曲 + 200 小节压测模板
│  ├─ store/                  # Zustand 主状态、播放指针独立 store、共享文档应用
│  ├─ hooks/                  # 全局快捷键
│  ├─ components/             # Header / Footer / ScoreGrid / MobileKeypad / HarmonyHintBar / 各弹窗
│  ├─ App.tsx · main.tsx · index.css
├─ tests/                     # 8 个 Vitest 测试文件（299 项）
├─ scripts/                   # e2e.mjs（Playwright 浏览器验收）、screenshot.mjs（开发截图）
├─ .github/workflows/deploy.yml
├─ vite.config.ts · tailwind.config.js · postcss.config.js · tsconfig*.json
└─ README.md
```

核心设计原则：乐理/时间线/编配/导出全部是**无副作用纯函数**，实时播放、离线 WAV、MIDI 导出共用同一份 `compileBand()` 事件流，避免「播放一个样、导出另一个样」。

---

## ✅ 测试与质量门禁

当前状态（全部通过）：

- `npx tsc --noEmit -p tsconfig.app.json`：**0 错误**
- `npm run test`：**8 个测试文件、299 项测试全部通过**
- `npm run build`：**构建成功**（主入口约 410 kB / gzip 138 kB；jsPDF 按需拆分为独立 chunk）
- `npm run e2e`（本地 preview + Chrome）：**45/45 项检查通过，零 Console Error / Uncaught Exception**

测试范围：

- **乐理核心**：107 项和弦解析（含 30+ 复杂和弦、斜杠低音、扩展与变化音、特殊记号与非法输入）、44 项移调/等音拼写/乐器视图/Capo 计算、43 项时间线（空格延续、`%`、反复/房子、`^`/`^^` 在 Straight/Swing/复合拍号下的精确 Tick、Rest/Shot/Hold、250 小节编译耗时 <50 ms、512 小节上限）。
- **曲式编排**：18 项（只写一遍 A/B 段填入 `A-A-B-A` 或 `aaba` 展开为 A→A→B→A、写定小节索引回映、风格引擎/演示曲随曲式重复、段落内反复独立展开、`×N` 计数与 `intro` 别名、缺段落/重名/说明文字自动回退、容纳 200 小节压测模板等）。
- **编配与音色**：32 曲风 × 6 拍号 × 抢拍/斜杠进行、Rest/Shot/Hold 全风格检查、Walking Bass 根音/半音导音、斜杠低音强制优先、Voice Leading 移动距离、Push 作用域逐轨 Tick、250 小节与 512 小节混合拍号压力测试；45 种音色映射/分组/兜底合成覆盖、32 曲风默认音色校验、SoundFont 采样名映射与静音/低电平样本响度归一化。
- **导出与互通**：纯文本往返、ChordPro 往返、SMF 头/轨道/Program/CC/抢拍 Tick/移调/音符配对、WAV RIFF 头与 PCM 样本、iReal `hussle`/混淆往返、斜杠/小节线/段落/房子/反复/特殊记号往返、`^`/`^^` 降级计数、120 小节自动拆 3 片（48/48/24）及 HTML 歌单重新合并、MusicXML XML 合法性/`<harmony>`/斜杠低音/degree/排练号/反复/房子/复合拍号/非法字符、JSON 与 URL Hash 200 小节无损往返、10 首示范曲全链路。
- **浏览器 E2E**：首屏渲染、示范曲切换、移调、曲风、混音台、练习弹窗、导出弹窗、iReal 警告、MusicXML 下载、真实 Offline WAV 渲染下载、PNG/PDF 下载、播放高亮、分享链接自动载入、移动端竖屏 4 小节/行/紧凑行高/大字号/无横向溢出/虚拟键盘/零控制台错误。

---

## 🚢 部署到 GitHub Pages

仓库已包含 [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)：push 到 `main` 时自动执行 `npm ci → tsc → vitest → vite build → 部署 Pages`。

1. 在 GitHub 创建仓库（Public 或 Private 均可；Private 需要 GitHub Pro/Team 才能使用 Pages，免费账号请选 Public 或把仓库设为公开）。
2. 推送代码到 `main` 分支。
3. 打开仓库 **Settings → Pages → Build and deployment → Source**，选择 **GitHub Actions**。
4. 等待 Actions 中 `Deploy to GitHub Pages` 工作流变为绿色，访问 `https://<用户名>.github.io/<仓库名>/`。

`vite.config.ts` 中 `base: './'` 使用相对路径，因此无论部署在用户主页根路径还是 `/<仓库名>/` 子路径都能正常加载资源。PWA manifest 与 Service Worker 同样使用相对路径注册。Hash 分享链接（`#s=…`）在子路径下可直接使用。

本地等效部署：

```bash
npm run build
npm run preview -- --port 4173 --host 127.0.0.1
# 静态托管 dist/ 目录即可
```

---

## ⚠️ 已知边界与说明

- 实时播放依赖浏览器 **Web Audio API**；需要用户手势（点击播放）后才能启动 AudioContext。若浏览器禁止自动播放，请先点击页面一次。
- SoundFont 采样按需从第三方开源 CDN 获取，首次播放某个原声乐器时可能先听到合成兜底音色，采样解码完成后自动替换；完全离线时始终使用合成兜底，不影响功能。
- 离线 WAV 使用精简版单振荡器合成（保持每个音色的波形/截止频率/包络家族 + 轻量延迟混响），比实时多振荡器音色略薄，但可显著缩短长曲目渲染时间；如需完全一致的音色请以实时播放为准或在有音频设备的桌面浏览器中导出。
- iReal 兼容格式按社区公开规范独立实现，但不同看谱 App 对扩展记号（`alt`、`7#11`、复合变化音、5/4 拍紧凑记法）的解析可能略有差异；导入后请以目标 App 显示为准。该格式最小粒度为 1 拍，`^`/`^^` 会被吸附到正拍；超过 48 小节默认自动分片。
- 纯文本与 ChordPro 为紧凑网格：每小节的和弦按顺序分布到拍位（2 个和弦 → 第 1 拍与后半小节），不保存精确的空拍起始；段落、房子、反复等结构仅在纯文本注释中部分保存，完整结构请使用 JSON 工程或 URL Hash。
- MusicXML 导出为单声部 Slash 记谱 + 和弦标记，不包含旋律声部或移调乐器移调属性（`<transpose>`）；导出调性为实际演奏调。
- 每个小节独立拍号遵循全局拍号或小节覆盖；段落标记为单一文本标签，不限定只能是预置列表，可在小节设置弹窗自定义。
- 浏览器环境差异：离线 WAV 的 `OfflineAudioContext` 需要 Chrome/Edge/Firefox/Safari 现代版本；极老浏览器会给出明确提示而非崩溃。

---

## 🧾 第三方依赖与致谢

- [React](https://react.dev/)、[Vite](https://vitejs.dev/)、[Tailwind CSS](https://tailwindcss.com/)、[Zustand](https://github.com/pmndrs/zustand)、[jsPDF](https://github.com/parallax/jsPDF)、[lz-string](https://github.com/pieroxy/lz-string)、[Vitest](https://vitest.dev/)、[Playwright](https://playwright.dev/)。
- SoundFont 采样：开源项目 [`gleitz/midi-js-soundfonts`](https://github.com/gleitz/midi-js-soundfonts)（MusyngKite，按需网络加载，不在本仓库内分发音频文件）。
- iReal 兼容格式的混淆算法依据社区公开规范与开源解析器（如 `pianosnake/ireal-reader` 等）所记录的 `1r34LbKcu7` 前缀与 50 字节对称置换规则独立重写；本项目不包含任何 iReal Pro 的代码、采样或商标素材。

---

**ChordBand Web** — 让浏览器成为你的和弦谱架与随队伴奏。打开即用，离线可用，一键分享。
