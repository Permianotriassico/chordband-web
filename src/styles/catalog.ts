import type { TimeSignature, TrackId } from '../core/types';

export type StyleCategoryId = 'jazz' | 'pop' | 'rock' | 'soul' | 'latin' | 'electronic';
export type StyleId =
  | 'medium-swing' | 'up-tempo-swing' | 'slow-jazz-ballad' | 'bossa-nova' | 'jazz-waltz' | 'gypsy-jazz' | 'jazz-funk-fusion'
  | 'pop-ballad' | 'jpop-power-ballad' | 'city-pop' | 'acoustic-folk' | 'disco' | 'indie-pop'
  | 'classic-rock' | 'pop-rock' | 'j-rock' | 'rock-12-8' | 'blues-shuffle' | 'hard-rock-metal'
  | 'funk' | 'glam-funk' | 'rnb-neo-soul' | 'reggae' | 'motown-soul'
  | 'salsa-montuno' | 'samba' | 'afrobeat-calypso'
  | 'house' | 'synthwave' | 'lofi-hiphop' | 'future-bass' | 'drum-and-bass';

export interface StyleCategory {
  id: StyleCategoryId;
  label: string;
  labelEn: string;
}

export const STYLE_CATEGORIES: readonly StyleCategory[] = [
  { id: 'jazz', label: 'Jazz 爵士', labelEn: 'Jazz' },
  { id: 'pop', label: 'Pop / 日系都市', labelEn: 'Pop / City / J-Pop' },
  { id: 'rock', label: 'Rock 重型摇滚', labelEn: 'Rock' },
  { id: 'soul', label: 'Soul / Funk / Groove', labelEn: 'Soul / Funk' },
  { id: 'latin', label: 'Latin / World 拉丁世界', labelEn: 'Latin / World' },
  { id: 'electronic', label: 'Electronic 电子', labelEn: 'Electronic' },
];

export interface StyleMeta {
  id: StyleId;
  name: string;
  nameZh: string;
  category: StyleCategoryId;
  bpm: number;
  /** Suggested global swing slider value (0..75). */
  swing: number;
  description: string;
  /** Preferred meter; `undefined` means any 4/4-family meter. */
  preferredTimeSig?: TimeSignature;
  /** Track → default instrument id from the 45-voice registry. */
  instruments: Record<TrackId, string>;
}

const def = (
  id: StyleId,
  name: string,
  nameZh: string,
  category: StyleCategoryId,
  bpm: number,
  swing: number,
  description: string,
  instruments: Record<TrackId, string>,
  preferredTimeSig?: TimeSignature,
): StyleMeta => ({ id, name, nameZh, category, bpm, swing, description, instruments, preferredTimeSig });

export const STYLE_CATALOG: readonly StyleMeta[] = [
  // ── Jazz 爵士 (7) ────────────────────────────────────────────────────────
  def('medium-swing', 'Medium Swing', '中速摇摆', 'jazz', 120, 67, '钢琴三音/七音声部连接，Walking Bass 与 Ride 摇摆镲。',
    { comping: 'acoustic-grand-piano', pad: 'vibraphone', bass: 'upright-pizz', drums: 'jazz-brush-kit' }),
  def('up-tempo-swing', 'Up-Tempo Swing', '快速摇摆', 'jazz', 240, 67, 'Bebop 式密集切分、响弦与强拍踩镲。',
    { comping: 'acoustic-grand-piano', pad: 'hammond-b3', bass: 'upright-pizz', drums: 'jazz-stick-kit' }),
  def('slow-jazz-ballad', 'Slow Jazz Ballad', '慢速爵士抒情', 'jazz', 64, 58, '稀疏和弦铺陈、弦乐呼吸与长音贝斯。',
    { comping: 'acoustic-grand-piano', pad: 'warm-strings', bass: 'upright-pizz', drums: 'jazz-brush-kit' }),
  def('bossa-nova', 'Bossa Nova', '巴萨诺瓦', 'jazz', 132, 0, '钢琴切分根五音与尼龙吉他拨奏，直拍十六分律动。',
    { comping: 'acoustic-grand-piano', pad: 'nylon-guitar', bass: 'upright-pizz', drums: 'latin-percussion-kit' }),
  def('jazz-waltz', 'Jazz Waltz (3/4)', '爵士华尔兹', 'jazz', 138, 67, '3/4 拍爵士华尔兹，踩镲二、三拍与流畅 Walking Bass。',
    { comping: 'acoustic-grand-piano', pad: 'vibraphone', bass: 'upright-pizz', drums: 'jazz-brush-kit' }, '3/4'),
  def('gypsy-jazz', 'Gypsy Jazz (Manouche)', '吉普赛爵士', 'jazz', 190, 67, 'Manouche 扫弦（La Pompe）、快速低音与小提琴式点缀。',
    { comping: 'jazz-hollowbody', pad: 'nylon-guitar', bass: 'upright-pizz', drums: 'jazz-brush-kit' }),
  def('jazz-funk-fusion', 'Jazz-Funk Fusion', '爵士放克融合', 'jazz', 110, 18, '电钢与 Clavinet 切分 Comping，Slap 风格贝斯与紧实鼓点。',
    { comping: 'rhodes-ep', pad: 'clavinet', bass: 'fingered-bass', drums: 'jazz-stick-kit' }),

  // ── Pop / 日系都市 (6) ───────────────────────────────────────────────────
  def('pop-ballad', 'Pop Ballad', '流行抒情', 'pop', 76, 0, '钢琴分解和弦、弦乐长音与柔和流行鼓组。',
    { comping: 'bright-upright-piano', pad: 'warm-strings', bass: 'fingered-bass', drums: 'pop-rock-kit' }),
  def('jpop-power-ballad', 'J-Pop Power Ballad', '日系力量抒情摇滚', 'pop', 80, 0, '戏剧感钢琴柱式/分解、弦乐铺底与抒情摇滚大鼓，副歌式推进。',
    { comping: 'bright-upright-piano', pad: 'warm-strings', bass: 'picked-bass', drums: 'pop-rock-kit' }),
  def('city-pop', 'City Pop', '都市流行', 'pop', 112, 0, '清脆放克电吉他切分、电钢、灵动八度贝斯与明亮鼓组。',
    { comping: 'funk-clean-strat', pad: 'rhodes-ep', bass: 'fingered-bass', drums: 'pop-rock-kit' }),
  def('acoustic-folk', 'Acoustic Folk / Ballad', '原声民谣', 'pop', 96, 0, '钢弦吉他扫弦、尼龙吉他点缀与轻刷鼓组。',
    { comping: 'steel-guitar', pad: 'nylon-guitar', bass: 'upright-pizz', drums: 'jazz-brush-kit' }),
  def('disco', 'Disco', '迪斯科', 'pop', 120, 0, '四拍底鼓、开放踩镲、弦乐与切分电吉他。',
    { comping: 'funk-clean-strat', pad: 'warm-strings', bass: 'picked-bass', drums: 'pop-rock-kit' }),
  def('indie-pop', 'Indie Pop', '独立流行', 'pop', 126, 0, '明亮扫弦、合成铺底、推进贝斯与轻快鼓点。',
    { comping: 'funk-clean-strat', pad: 'warm-analog-pad', bass: 'picked-bass', drums: 'pop-rock-kit' }),

  // ── Rock 重型摇滚 (6) ────────────────────────────────────────────────────
  def('classic-rock', 'Classic Rock', '经典摇滚', 'rock', 120, 0, '失真强力和弦、风琴铺底与稳健摇滚鼓组。',
    { comping: 'rock-distortion', pad: 'hammond-b3', bass: 'picked-bass', drums: 'pop-rock-kit' }),
  def('pop-rock', 'Pop-Rock', '流行摇滚', 'rock', 132, 0, '明亮推进的八分吉他、副歌感鼓点与钢琴/弦乐色彩。',
    { comping: 'rock-distortion', pad: 'acoustic-grand-piano', bass: 'picked-bass', drums: 'pop-rock-kit' }),
  def('j-rock', 'J-Rock / Visual Kei', '日系摇滚 / 视觉系', 'rock', 172, 0, '高速八分底鼓、失真强力和弦与密集抢拍切分，戏剧性双踩推进。',
    { comping: 'rock-distortion', pad: 'warm-strings', bass: 'picked-bass', drums: 'pop-rock-kit' }),
  def('rock-12-8', 'Rock 12/8', '十二八摇滚', 'rock', 84, 0, '三连音推进的史诗摇滚，开放镲与翻滚鼓组。',
    { comping: 'rock-distortion', pad: 'hammond-b3', bass: 'picked-bass', drums: 'pop-rock-kit' }, '12/8'),
  def('blues-shuffle', 'Blues Shuffle', '布鲁斯 Shuffle', 'rock', 112, 67, '三连音 Shuffle 钢琴与吉他呼应，Walking/Shuffle 贝斯。',
    { comping: 'acoustic-grand-piano', pad: 'jazz-hollowbody', bass: 'upright-pizz', drums: 'jazz-brush-kit' }),
  def('hard-rock-metal', 'Hard Rock / Heavy Metal', '硬摇滚 / 重金属', 'rock', 148, 0, '闷音推进、力量鼓组与低音墙式失真强力和弦。',
    { comping: 'rock-distortion', pad: 'warm-analog-pad', bass: 'picked-bass', drums: 'pop-rock-kit' }),

  // ── Soul / Funk / Groove (5) ─────────────────────────────────────────────
  def('funk', 'Funk', '放克', 'soul', 104, 0, '十六分切分吉他“chicken scratch”、Clavinet 与 Slap 贝斯。',
    { comping: 'funk-clean-strat', pad: 'clavinet', bass: 'slap-fretless-bass', drums: 'pop-rock-kit' }),
  def('glam-funk', 'Glam Funk', '华丽放克', 'soul', 118, 0, '铜管点缀、华丽切分吉他与强拍贝斯，适合舞台律动。',
    { comping: 'funk-clean-strat', pad: 'brass-section', bass: 'slap-fretless-bass', drums: 'pop-rock-kit' }),
  def('rnb-neo-soul', 'R&B / Neo-Soul', '节奏布鲁斯 / 新灵魂', 'soul', 86, 22, '微延后感律动、醇厚电钢与丝滑鼓点。',
    { comping: 'rhodes-ep', pad: 'wurlitzer-ep', bass: 'fingered-bass', drums: 'pop-rock-kit' }),
  def('reggae', 'Reggae', '雷鬼', 'soul', 76, 0, 'One Drop 鼓点、正拍休止与反拍吉他 Skank 切分。',
    { comping: 'funk-clean-strat', pad: 'hammond-b3', bass: 'fingered-bass', drums: 'pop-rock-kit' }),
  def('motown-soul', 'Motown Soul', '摩城灵魂乐', 'soul', 124, 0, '钢琴与清亮吉他切分、旋律化贝斯与欢快铃鼓鼓点。',
    { comping: 'acoustic-grand-piano', pad: 'funk-clean-strat', bass: 'picked-bass', drums: 'pop-rock-kit' }),

  // ── Latin / World (3) ────────────────────────────────────────────────────
  def('salsa-montuno', 'Salsa / Montuno', '萨尔萨 Montuno', 'latin', 184, 0, '经典 Clave 切分钢琴 Montuno、铜管应答与拉丁打击乐。',
    { comping: 'acoustic-grand-piano', pad: 'brass-section', bass: 'upright-pizz', drums: 'latin-percussion-kit' }),
  def('samba', 'Samba', '桑巴', 'latin', 104, 0, '尼龙吉他巴图卡拨奏、轻快低音与沙锤/康加律动。',
    { comping: 'nylon-guitar', pad: 'vibraphone', bass: 'upright-pizz', drums: 'latin-percussion-kit' }),
  def('afrobeat-calypso', 'Afrobeat / Calypso', '非洲节拍 / 卡利普索', 'latin', 106, 0, '跨节奏吉他、铜管切分与跳跃的鼓组/康加对话。',
    { comping: 'funk-clean-strat', pad: 'brass-section', bass: 'picked-bass', drums: 'latin-percussion-kit' }),

  // ── Electronic 电子 (5) ──────────────────────────────────────────────────
  def('house', 'House (4-on-the-floor)', '浩室', 'electronic', 124, 0, '四拍底鼓、离拍开放镲、电钢切分与深沉 Sub 贝斯。',
    { comping: 'rhodes-ep', pad: 'dreamy-lush-pad', bass: 'sub-808', drums: 'tr909-kit' }),
  def('synthwave', 'Synthwave / Retro 80s', '合成器浪潮 / 复古八十年代', 'electronic', 108, 0, 'Juno 合唱和弦、驱动 Saw 贝斯、门限混响军鼓与复古琶音色彩。',
    { comping: 'juno-chorus-poly', pad: 'dreamy-lush-pad', bass: 'analog-saw-bass', drums: 'synthwave-gated-kit' }),
  def('lofi-hiphop', 'Lo-Fi Hip-Hop', '慵懒嘻哈', 'electronic', 82, 26, '松散摇摆鼓点、磁带抖动电钢与温暖 FM 贝斯。',
    { comping: 'lofi-tape-keys', pad: 'dreamy-lush-pad', bass: 'fm-solid-bass', drums: 'lofi-crushed-kit' }),
  def('future-bass', 'Future Bass / EDM Pop', '未来贝斯 / 电子流行', 'electronic', 150, 0, 'Supersaw 和弦块、切分 Sub 与闪烁电子鼓点。',
    { comping: 'juno-chorus-poly', pad: 'future-supersaw', bass: 'fm-solid-bass', drums: 'tr808-kit' }),
  def('drum-and-bass', 'Drum & Bass / Breakbeat', '鼓打贝斯 / 碎拍', 'electronic', 174, 0, 'Chopped Breakbeat、Reese 贝斯与空灵合成和声。',
    { comping: 'juno-chorus-poly', pad: 'dreamy-lush-pad', bass: 'reese-bass', drums: 'tr909-kit' }),
];

const STYLE_MAP = new Map<string, StyleMeta>(STYLE_CATALOG.map((s) => [s.id, s]));

export function getStyleMeta(id: string): StyleMeta {
  return STYLE_MAP.get(id) ?? STYLE_CATALOG[0];
}

export function isStyleId(id: string): id is StyleId {
  return STYLE_MAP.has(id);
}

export function stylesByCategory(category: StyleCategoryId): StyleMeta[] {
  return STYLE_CATALOG.filter((s) => s.category === category);
}

export const STYLE_COUNT = STYLE_CATALOG.length; // 32
