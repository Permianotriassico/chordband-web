/**
 * The 45-voice registry: 25 acoustic/electric instruments (SoundFont sample engine
 * with a built-in synth fallback) + 20 real-time synthesised electronic voices.
 *
 * Every style preset references IDs from this file. The audio layer never trusts
 * an unknown ID: `resolveInstrument` falls back to a safe default so playback can
 * never end up silent.
 */
export type InstrumentEngine = 'soundfont' | 'synth';
export type InstrumentKind = 'melodic' | 'drums';

export type InstrumentGroupId =
  | 'keys'
  | 'guitars'
  | 'basses'
  | 'orchestral'
  | 'acoustic-drums'
  | 'synth-bass'
  | 'synth-pads'
  | 'synth-plucks'
  | 'drum-machines';

export interface InstrumentGroup {
  id: InstrumentGroupId;
  label: string;
  labelEn: string;
  engine: InstrumentEngine;
}

export const INSTRUMENT_GROUPS: readonly InstrumentGroup[] = [
  { id: 'keys', label: '键盘', labelEn: 'Keys', engine: 'soundfont' },
  { id: 'guitars', label: '吉他', labelEn: 'Guitars', engine: 'soundfont' },
  { id: 'basses', label: '贝斯', labelEn: 'Basses', engine: 'soundfont' },
  { id: 'orchestral', label: '管弦与色彩乐器', labelEn: 'Orchestral & Colour', engine: 'soundfont' },
  { id: 'acoustic-drums', label: '原声鼓组与打击乐', labelEn: 'Acoustic Drums & Percussion', engine: 'soundfont' },
  { id: 'synth-bass', label: '电子贝斯', labelEn: 'Synth Bass', engine: 'synth' },
  { id: 'synth-pads', label: '电子铺底与和声', labelEn: 'Synth Pads', engine: 'synth' },
  { id: 'synth-plucks', label: '电子弹拨与质感', labelEn: 'Synth Plucks & Textures', engine: 'synth' },
  { id: 'drum-machines', label: '电子鼓机', labelEn: 'Drum Machines', engine: 'synth' },
];

export interface InstrumentDef {
  id: string;
  name: string;
  nameZh: string;
  group: InstrumentGroupId;
  engine: InstrumentEngine;
  kind: InstrumentKind;
  /** General MIDI program (0-based). Drum kits use a GM kit program. */
  program: number;
  /** Remote SoundFont-js instrument name (only when sampled load is supported). */
  sfInstrument?: string;
  /** True when the SoundFont source is a GM drum kit rather than a melodic instrument. */
  sampledDrums?: boolean;
  /** Synth patch id (always present — even sampled instruments have a synth fallback). */
  synthPatch: string;
  /** Relative loudness trim used by the synth fallback to keep all 45 voices balanced. */
  trim: number;
}

const def = (
  id: string,
  name: string,
  nameZh: string,
  group: InstrumentGroupId,
  engine: InstrumentEngine,
  kind: InstrumentKind,
  program: number,
  synthPatch: string,
  trim = 1,
  sfInstrument?: string,
  sampledDrums = false,
): InstrumentDef => ({ id, name, nameZh, group, engine, kind, program, synthPatch, trim, sfInstrument, sampledDrums });

export const INSTRUMENTS: readonly InstrumentDef[] = [
  // ── A. Acoustic / electric instruments (25) ──────────────────────────────
  // Keys (5)
  def('acoustic-grand-piano', 'Acoustic Grand Piano', '原声三角钢琴', 'keys', 'soundfont', 'melodic', 0, 'piano', 1, 'acoustic_grand_piano'),
  def('bright-upright-piano', 'Bright Upright Piano', '明亮立式钢琴', 'keys', 'soundfont', 'melodic', 1, 'pianoBright', 0.95, 'bright_acoustic_piano'),
  def('rhodes-ep', 'Rhodes Electric Piano', 'Rhodes 电钢琴', 'keys', 'soundfont', 'melodic', 4, 'rhodes', 0.95, 'electric_piano_1'),
  def('wurlitzer-ep', 'Wurlitzer EP', 'Wurlitzer 电钢琴', 'keys', 'soundfont', 'melodic', 5, 'wurlitzer', 0.95, 'electric_piano_2'),
  def('hammond-b3', 'Hammond B3 Organ', 'Hammond B3 风琴', 'keys', 'soundfont', 'melodic', 16, 'organ', 0.9, 'drawbar_organ'),

  // Guitars (5)
  def('nylon-guitar', 'Nylon Classical Guitar', '尼龙弦古典吉他', 'guitars', 'soundfont', 'melodic', 24, 'nylonGuitar', 1, 'acoustic_guitar_nylon'),
  def('steel-guitar', 'Steel Acoustic Guitar', '钢弦木吉他', 'guitars', 'soundfont', 'melodic', 25, 'steelGuitar', 1, 'acoustic_guitar_steel'),
  def('jazz-hollowbody', 'Jazz Hollowbody Clean Guitar', '爵士空心清音吉他', 'guitars', 'soundfont', 'melodic', 26, 'hollowbody', 1, 'electric_guitar_jazz'),
  def('funk-clean-strat', 'Funk Clean Strat Guitar', 'Funk 清音 Strat 吉他', 'guitars', 'soundfont', 'melodic', 27, 'cleanStrat', 1, 'electric_guitar_clean'),
  def('rock-distortion', 'Overdrive / Distortion Rock Guitar', '过载/失真摇滚吉他', 'guitars', 'soundfont', 'melodic', 30, 'distortionGuitar', 0.8, 'distortion_guitar'),

  // Basses (5)
  def('upright-pizz', 'Acoustic Upright Bass (Pizzicato)', '原声低音提琴（拨弦）', 'basses', 'soundfont', 'melodic', 32, 'uprightPizz', 1.1, 'acoustic_bass'),
  def('upright-arco', 'Acoustic Upright Bass (Arco)', '原声低音提琴（拉弦）', 'basses', 'soundfont', 'melodic', 43, 'uprightArco', 1.05, 'contrabass'),
  def('fingered-bass', 'Fingered Electric Bass', '指弹电贝斯', 'basses', 'soundfont', 'melodic', 33, 'fingeredBass', 1, 'electric_bass_finger'),
  def('picked-bass', 'Picked Electric Bass', '拨片电贝斯', 'basses', 'soundfont', 'melodic', 34, 'pickedBass', 1, 'electric_bass_pick'),
  def('slap-fretless-bass', 'Slap / Fretless Electric Bass', 'Slap / 无品电贝斯', 'basses', 'soundfont', 'melodic', 36, 'slapBass', 1, 'slap_bass_1'),

  // Orchestral & colour (6)
  def('warm-strings', 'Warm String Ensemble', '温暖弦乐合奏', 'orchestral', 'soundfont', 'melodic', 48, 'strings', 0.85, 'string_ensemble_1'),
  def('vibraphone', 'Vibraphone', '颤音琴', 'orchestral', 'soundfont', 'melodic', 11, 'vibraphone', 0.95, 'vibraphone'),
  def('marimba', 'Marimba', '马林巴', 'orchestral', 'soundfont', 'melodic', 12, 'marimba', 0.95, 'marimba'),
  def('brass-section', 'Brass Section', '铜管组', 'orchestral', 'soundfont', 'melodic', 61, 'brass', 0.85, 'brass_section'),
  def('sax-mute-trumpet-pad', 'Tenor Sax / Mute Trumpet Pad', '次中音萨克斯 / 弱音小号', 'orchestral', 'soundfont', 'melodic', 66, 'saxPad', 0.9, 'tenor_sax'),
  def('clavinet', 'Clavinet', 'Clavinet 电击弦', 'orchestral', 'soundfont', 'melodic', 7, 'clavinet', 0.95, 'clavinet'),

  // Acoustic drum kits & percussion (4)
  def('jazz-brush-kit', 'Jazz Brush Kit', '爵士刷鼓组', 'acoustic-drums', 'soundfont', 'drums', 40, 'kitBrush', 1, 'drums', true),
  def('jazz-stick-kit', 'Jazz Stick Acoustic Kit', '爵士鼓棒原声鼓组', 'acoustic-drums', 'soundfont', 'drums', 0, 'kitJazz', 1, 'drums', true),
  def('pop-rock-kit', 'Pop / Rock Punchy Drum Kit', '流行/摇滚力量鼓组', 'acoustic-drums', 'soundfont', 'drums', 0, 'kitPopRock', 1, 'drums', true),
  def('latin-percussion-kit', 'Latin Percussion Kit', '拉丁打击乐组（康加/邦戈/沙锤）', 'acoustic-drums', 'soundfont', 'drums', 0, 'kitLatin', 1, 'drums', true),

  // ── B. Electronic synth voices (20, zero-load Web Audio synthesis) ────────
  // Synth bass (5)
  def('sub-808', '808 Sub Bass', '808 超低音贝斯', 'synth-bass', 'synth', 'melodic', 38, 'sub808', 1),
  def('acid-303', 'Acid 303 Squelch Bass', 'Acid 303 酸性贝斯', 'synth-bass', 'synth', 'melodic', 38, 'acid303', 0.8),
  def('fm-solid-bass', 'FM Solid Bass', 'FM 扎实贝斯', 'synth-bass', 'synth', 'melodic', 39, 'fmBass', 0.95),
  def('analog-saw-bass', 'Analog Saw Synth Bass', '模拟锯齿合成贝斯', 'synth-bass', 'synth', 'melodic', 38, 'analogSawBass', 0.9),
  def('reese-bass', 'Reese Bass', 'Reese 撕裂贝斯', 'synth-bass', 'synth', 'melodic', 38, 'reeseBass', 0.85),

  // Synth pads & harmony (5)
  def('warm-analog-pad', 'Warm Analog Poly Pad', '温暖模拟复音铺底', 'synth-pads', 'synth', 'melodic', 89, 'warmPad', 0.55),
  def('dreamy-lush-pad', 'Dreamy Lush Synth Pad', '梦幻华丽合成铺底', 'synth-pads', 'synth', 'melodic', 88, 'lushPad', 0.5),
  def('juno-chorus-poly', 'Juno Chorus Polysynth', 'Juno 合唱复音合成器', 'synth-pads', 'synth', 'melodic', 90, 'junoPoly', 0.62),
  def('lofi-tape-keys', 'Lo-Fi Dusty Tape Keys', 'Lo-Fi 磁带复古键盘', 'synth-pads', 'synth', 'melodic', 4, 'lofiKeys', 0.8),
  def('future-supersaw', 'Future Bass Supersaw Chord', 'Future Bass 超级锯齿和弦', 'synth-pads', 'synth', 'melodic', 62, 'supersaw', 0.45),

  // Synth plucks & textures (6)
  def('pluck-arp', 'Pluck Arp Synth', '拨弦琶音合成器', 'synth-plucks', 'synth', 'melodic', 80, 'pluckArp', 0.8),
  def('fm-bell-glass', 'FM Bell / Glass Keys', 'FM 钟琴/玻璃键盘', 'synth-plucks', 'synth', 'melodic', 14, 'fmBell', 0.8),
  def('vintage-organ-synth', 'Vintage Organ Synth', '复古合成风琴', 'synth-plucks', 'synth', 'melodic', 16, 'vintageOrgan', 0.75),
  def('chiptune-square', 'Chiptune 8-bit Square', '8-bit 芯片方波', 'synth-plucks', 'synth', 'melodic', 80, 'chiptune', 0.55),
  def('wobble-dub', 'Wobble Dub Synth', 'Wobble Dub 合成器', 'synth-plucks', 'synth', 'melodic', 38, 'wobbleDub', 0.75),
  def('ambient-choir', 'Ambient Vocal / Choir Synth', '环境人声/合唱合成器', 'synth-plucks', 'synth', 'melodic', 52, 'ambientChoir', 0.55),

  // Drum machines (4)
  def('tr808-kit', 'TR-808 Classic Kit', 'TR-808 经典鼓机', 'drum-machines', 'synth', 'drums', 25, 'kit808', 1),
  def('tr909-kit', 'TR-909 House / Techno Kit', 'TR-909 浩室/科技鼓机', 'drum-machines', 'synth', 'drums', 25, 'kit909', 1),
  def('lofi-crushed-kit', 'Lo-Fi Crushed Drum Kit', 'Lo-Fi 破碎鼓机', 'drum-machines', 'synth', 'drums', 24, 'kitLofi', 1),
  def('synthwave-gated-kit', 'Synthwave Gated Reverb Kit', 'Synthwave 门限混响鼓机', 'drum-machines', 'synth', 'drums', 16, 'kitSynthwave', 1),
];

const INSTRUMENT_MAP = new Map<string, InstrumentDef>(INSTRUMENTS.map((i) => [i.id, i]));

export const DEFAULT_INSTRUMENT_ID = 'acoustic-grand-piano';

export function getInstrument(id: string): InstrumentDef | undefined {
  return INSTRUMENT_MAP.get(id);
}

/** Never returns undefined — unknown or stale IDs fall back to a valid voice. */
export function resolveInstrument(id: string | null | undefined, fallbackId = DEFAULT_INSTRUMENT_ID): InstrumentDef {
  return (id ? INSTRUMENT_MAP.get(id) : undefined) ?? INSTRUMENT_MAP.get(fallbackId) ?? INSTRUMENTS[0];
}

export function isInstrumentId(id: string): boolean {
  return INSTRUMENT_MAP.has(id);
}

export function instrumentsByGroup(group: InstrumentGroupId): InstrumentDef[] {
  return INSTRUMENTS.filter((i) => i.group === group);
}

export function groupOfInstrument(id: string): InstrumentGroup | undefined {
  const inst = getInstrument(id);
  return inst ? INSTRUMENT_GROUPS.find((g) => g.id === inst.group) : undefined;
}

export const SOUNDFONT_INSTRUMENTS = INSTRUMENTS.filter((i) => i.engine === 'soundfont');
export const SYNTH_INSTRUMENTS = INSTRUMENTS.filter((i) => i.engine === 'synth');
export const INSTRUMENT_COUNT = INSTRUMENTS.length; // 45
export const ACOUSTIC_INSTRUMENT_COUNT = SOUNDFONT_INSTRUMENTS.length; // 25
export const ELECTRONIC_INSTRUMENT_COUNT = SYNTH_INSTRUMENTS.length; // 20

export const INSTRUMENT_COUNTS: Record<InstrumentGroupId, number> = {
  keys: 5,
  guitars: 5,
  basses: 5,
  orchestral: 6,
  'acoustic-drums': 4,
  'synth-bass': 5,
  'synth-pads': 5,
  'synth-plucks': 6,
  'drum-machines': 4,
};
