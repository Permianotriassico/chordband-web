/**
 * Built-in demo library — original progressions composed for ChordBand Web
 * (no copyrighted songs or lyrics). Includes a 200-bar endurance template.
 */
import { createBar, createEmptyScore } from '../core/scoreUtils';
import { clampBpm, slotCountFor, type Bar, type BarlineStyle, type Score, type TimeSignature } from '../core/types';
import type { StyleId } from '../styles/catalog';
import { compactTokensToCells } from '../exporters/common';

export interface DemoBar {
  chords: string | string[];
  section?: string;
  repeatStart?: boolean;
  repeatEnd?: boolean;
  ending?: 1 | 2;
  barline?: BarlineStyle;
  timeSig?: TimeSignature;
}

interface DemoMeta {
  id: string;
  title: string;
  composer: string;
  description: string;
  badge: string;
  key: Score['key'];
  bpm: number;
  styleId: StyleId;
  timeSig?: TimeSignature;
  formNote: string;
}

function demoScore(meta: DemoMeta, bars: DemoBar[]): Score {
  const timeSig = meta.timeSig ?? '4/4';
  const score = createEmptyScore(0, {
    title: meta.title, composer: meta.composer, key: meta.key, bpm: clampBpm(meta.bpm), styleId: meta.styleId,
    timeSig, formNote: meta.formNote,
  });
  score.bars = bars.map((spec) => {
    const ts: TimeSignature = spec.timeSig ?? timeSig;
    const slots = slotCountFor(ts);
    const tokens = Array.isArray(spec.chords) ? spec.chords : [spec.chords];
    const cells = compactTokensToCells(tokens, slots);
    const bar: Bar = createBar(cells);
    if (spec.timeSig && spec.timeSig !== timeSig) bar.timeSig = spec.timeSig;
    if (spec.section) bar.section = spec.section;
    if (spec.repeatStart) bar.repeatStart = true;
    if (spec.repeatEnd) bar.repeatEnd = true;
    if (spec.ending) bar.ending = spec.ending;
    if (spec.barline) bar.barline = spec.barline;
    return bar;
  });
  return score;
}

export interface DemoSong extends DemoMeta {
  score: Score;
}

function make(meta: DemoMeta, bars: DemoBar[]): DemoSong {
  return { ...meta, score: demoScore(meta, bars) };
}

const blues: DemoBar[] = [
  { chords: 'Bb7', section: 'A' }, { chords: 'Eb7' }, { chords: 'Bb7' }, { chords: 'Bb7' },
  { chords: 'Eb7' }, { chords: 'Edim7' }, { chords: 'Bb7' }, { chords: 'G7' },
  { chords: ['Cm7', 'F7'], section: 'B' }, { chords: ['Dm7', 'G7'] }, { chords: ['^Bb7', 'G7'] }, { chords: ['Cm7', 'F7'], barline: 'final' },
];

const iiVI: DemoBar[] = [
  { chords: ['Dm7', 'G7'], section: 'A' }, { chords: ['Cmaj7', 'A7b9'] }, { chords: ['Dm7', 'G7'] }, { chords: ['Em7', 'A7'] },
  { chords: ['Dm7', 'G7'] }, { chords: ['Cmaj7', 'C7'] }, { chords: ['Fmaj7', 'Bm7b5'] }, { chords: ['E7alt', 'Am7'] },
  { chords: ['Dm7', 'G7'], section: 'B' }, { chords: ['Em7', 'A7'] }, { chords: ['Dm7', 'G7'] }, { chords: ['Cmaj7', 'A7b9'] },
  { chords: ['Dm7', 'G7'] }, { chords: ['^Em7', 'A7'] }, { chords: ['Dm7', 'G7'] }, { chords: 'Cmaj9', barline: 'final' },
];

const jpop: DemoBar[] = [
  { chords: ['D', 'A/C#'], section: 'in' }, { chords: ['Bm7', 'G'] },
  { chords: ['D', 'A/C#'], section: 'A' }, { chords: ['Bm7', 'G'] }, { chords: ['^Em7', 'A7'] }, { chords: ['D/F#', 'G'] },
  { chords: ['Em7', 'A7'] }, { chords: ['D', 'D7'] },
  { chords: ['G', 'A/G'], section: 'B' }, { chords: ['F#m7', 'Bm7'] }, { chords: ['^^Em7', 'A7', '^^Dmaj7'] }, { chords: ['Bm7', 'E7'] },
  { chords: ['G', 'A7'] }, { chords: ['F#m7', 'Bm7'] }, { chords: ['^Em7', 'A7'] }, { chords: ['D', 'A/C#', '^G/B', 'A7'], barline: 'final' },
];

const cityPop: DemoBar[] = [
  { chords: ['Amaj7', 'F#m7'], section: 'A' }, { chords: ['Bm7', 'E7'] }, { chords: ['C#m7', 'F#7'] }, { chords: ['Bm7', 'E7'] },
  { chords: ['Amaj7', 'C#m7'] }, { chords: ['Dmaj7', 'Dm7'] }, { chords: ['C#m7', 'F#7'] }, { chords: ['Bm7', 'E7'] },
  { chords: ['F#m7', 'B7'], section: 'B' }, { chords: ['Dmaj7', 'C#m7'] }, { chords: ['Bm7', 'E7', '^Amaj7'] }, { chords: ['Dmaj7', 'E7'], barline: 'final' },
];

const jrock: DemoBar[] = [
  { chords: ['Em', 'C'], section: 'A' }, { chords: ['G', 'D'] }, { chords: ['Em', 'C'] }, { chords: ['Am', 'B7'] },
  { chords: ['^^Em', 'C', 'G', 'D'] }, { chords: ['^Em', 'C', 'Am', 'B7'] }, { chords: ['C', 'D'] }, { chords: ['Em', 'Em'] },
  { chords: ['C', 'D'], section: 'B' }, { chords: ['G', 'D/F#'] }, { chords: ['Am', 'B7'] }, { chords: ['Em', 'C', 'D', 'B7'], barline: 'final' },
];

const neoFunk: DemoBar[] = [
  { chords: ['Dm9', 'G13'], section: 'A' }, { chords: ['Cmaj9', 'Am7'] }, { chords: ['Dm9', 'G13'] }, { chords: ['Bbmaj7', 'A7b9'] },
  { chords: ['Dm9', 'G13'] }, { chords: ['Cmaj9', 'Am7'] }, { chords: ['Bbmaj7', 'A7b9'] }, { chords: ['Dm9', 'D7alt'] },
  { chords: ['G13', 'Cmaj9'], section: 'B' }, { chords: ['Fmaj9', 'Bbmaj7'] }, { chords: ['Em7b5', 'A7b9'] }, { chords: ['Dm9', 'G13'], barline: 'final' },
];

const bossa: DemoBar[] = [
  { chords: ['Fmaj7', 'Gm7'], section: 'A' }, { chords: ['C7', 'Fmaj7'] }, { chords: ['Bbmaj7', 'Bbm7'] }, { chords: ['Eb7', 'Am7'] },
  { chords: ['D7', 'Gm7'] }, { chords: ['C7b9', 'Fmaj7'] }, { chords: ['Fmaj7', 'D7'] }, { chords: ['Gm7', 'C7'] },
  { chords: ['Am7', 'D7'], section: 'B' }, { chords: ['Gm7', 'C7'] }, { chords: ['Fmaj7', 'D7'] }, { chords: ['Gm7', 'C7'], barline: 'final' },
];

const synthwave: DemoBar[] = [
  { chords: ['C#m', 'A'], section: 'A' }, { chords: ['E', 'B'] }, { chords: ['C#m', 'A'] }, { chords: ['E', 'B'] },
  { chords: ['F#m', 'A'] }, { chords: ['C#m', 'B'] }, { chords: ['F#m', 'A'] }, { chords: ['B', 'C#m'] },
  { chords: ['A', 'E'], section: 'B' }, { chords: ['B', 'C#m'] }, { chords: ['A', 'E'] }, { chords: ['B', 'C#m'], barline: 'final' },
];

const folk: DemoBar[] = [
  { chords: 'G', section: 'A' }, { chords: 'D/F#' }, { chords: 'Em7' }, { chords: 'C' },
  { chords: 'G/B' }, { chords: 'C' }, { chords: 'D' }, { chords: 'G', barline: 'final' },
];

function buildStressBars(count: number): DemoBar[] {
  const progA = ['C', 'G/B', 'Am7', 'F', 'C/E', 'Dm7', 'G7', 'C'];
  const progB = ['Am7', 'Fmaj7', 'C', 'G', 'Am7', 'Dm7', 'G7sus4', 'G7'];
  const progC = ['F', 'G', 'Em7', 'Am7', 'Dm7', 'G7', 'Cmaj7', 'C7'];
  const progD = ['Am7', 'Dm7', 'G7', 'Cmaj7', 'Fmaj7', 'Bm7b5', 'E7alt', 'Am7'];
  const sets = [progA, progB, progC, progD];
  const sections = ['A', 'B', 'C', 'D', 'V'];
  const bars: DemoBar[] = [];
  for (let i = 0; i < count; i += 1) {
    const set = sets[Math.floor(i / 16) % sets.length];
    const c = set[i % 8];
    const spec: DemoBar = { chords: ['', ''] };
    // Mostly half-bar changes; every 4th bar gets a pushed chord and a slash bass.
    let tokens: string[];
    if (i % 16 === 15) tokens = [c, '^G7'];
    else if (i % 9 === 8) tokens = [c, '%'];
    else if (i % 7 === 3) tokens = [c, i % 2 === 0 ? 'Dm7/G' : 'G7/B'];
    else tokens = [c];
    spec.chords = tokens;
    if (i % 16 === 0) spec.section = sections[(i / 16) % sections.length];
    // Sprinkle rest / shot / hold markings and meter changes to exercise the engine.
    if (i % 64 === 30) spec.chords = ['Em7...'];
    else if (i % 64 === 46) spec.chords = ['G7..'];
    else if (i % 64 === 58) { spec.chords = ['C.']; }
    if (i === 48) spec.timeSig = '3/4';
    if (i === 49) { spec.timeSig = '3/4'; spec.chords = ['F', 'G']; }
    if (i === 96) spec.timeSig = '5/4';
    if (i === 144) spec.timeSig = '12/8';
    if (i === 145) { spec.timeSig = '12/8'; spec.chords = ['C', 'Am7']; }
    if (i === 190) spec.timeSig = '2/4';
    if (i === 191) { spec.timeSig = '2/4'; spec.chords = ['G7', 'C']; }
    if (i === count - 1) spec.barline = 'final';
    bars.push(spec);
  }
  return bars;
}

export const DEMO_SONGS: readonly DemoSong[] = [
  make({ id: 'blues-in-bb', title: 'Blue Hour Blues', composer: 'ChordBand Web', description: 'Bb 爵士布鲁斯 12 小节，Walking Bass 与摇摆钢琴声部连接。', badge: 'Jazz Blues', key: { tonic: 10, mode: 'major' }, bpm: 120, styleId: 'medium-swing', formNote: 'intro-A-A-B-A' }, blues),
  make({ id: 'ii-v-i-etude', title: 'Autumn Walk', composer: 'ChordBand Web', description: 'II-V-I 爵士练习：全曲围绕大调 II-V-I、副属与变化属七展开。', badge: 'II-V-I', key: { tonic: 0, mode: 'major' }, bpm: 132, styleId: 'medium-swing', formNote: 'A-A-B-A' }, iiVI),
  make({ id: 'jpop-power-ballad', title: 'Rain Letter', composer: 'ChordBand Web', description: '日系力量抒情摇滚范例：钢琴柱式与分解、弦乐铺底、斜杠低音与密集抢拍。', badge: 'J-Pop Ballad', key: { tonic: 2, mode: 'major' }, bpm: 80, styleId: 'jpop-power-ballad', formNote: 'intro-A-A-B-A-B-C(solo)-A-B' }, jpop),
  make({ id: 'city-pop', title: 'Midnight Avenue', composer: 'ChordBand Web', description: 'City Pop 律动范例：清脆放克电吉他切分、电钢与灵动八度贝斯。', badge: 'City Pop', key: { tonic: 9, mode: 'major' }, bpm: 112, styleId: 'city-pop', formNote: 'intro-A-A-B-A-B' }, cityPop),
  make({ id: 'j-rock', title: 'Blaze Runner', composer: 'ChordBand Web', description: 'J-Rock 高速抢拍演示：失真强力和弦、八分底鼓与 ^ / ^^ 密集切分。', badge: 'J-Rock', key: { tonic: 4, mode: 'minor' }, bpm: 172, styleId: 'j-rock', formNote: 'intro-A-A-B-A-B' }, jrock),
  make({ id: 'funk-neo-soul', title: 'Velvet Steps', composer: 'ChordBand Web', description: 'Funk / Neo-Soul：九和弦与十三和弦、醇厚电钢和带微延迟感的律动。', badge: 'Funk · Neo-Soul', key: { tonic: 2, mode: 'minor' }, bpm: 88, styleId: 'rnb-neo-soul', formNote: 'A-A-B-A' }, neoFunk),
  make({ id: 'bossa-nova', title: 'Tidal Breeze', composer: 'ChordBand Web', description: 'Bossa Nova：钢琴切分与尼龙吉他拨奏，标准 II-V 进行。', badge: 'Bossa Nova', key: { tonic: 5, mode: 'major' }, bpm: 132, styleId: 'bossa-nova', formNote: 'A-A-B-A' }, bossa),
  make({ id: 'synthwave', title: 'Neon Highway', composer: 'ChordBand Web', description: 'Electronic Synthwave：琶音复音合成、锯齿贝斯与门限混响鼓组。', badge: 'Synthwave', key: { tonic: 1, mode: 'minor' }, bpm: 108, styleId: 'synthwave', formNote: 'intro-A-A-B-A-B' }, synthwave),
  make({ id: 'folk-ballad', title: 'Paper Kite', composer: 'ChordBand Web', description: '原声民谣小品：钢弦扫弦、尼龙分解与斜杠低音。', badge: 'Acoustic Folk', key: { tonic: 7, mode: 'major' }, bpm: 92, styleId: 'acoustic-folk', formNote: 'A-A-B-A' }, folk),
  make({ id: 'stress-200', title: 'Long Road (200 Bars)', composer: 'ChordBand Web', description: '200 小节长曲目压测模板：含 3/4、2/4、5/4、12/8 临时拍号、休止/短奏/长音、抢拍和 64 小节循环曲式。', badge: '200-Bar Stress', key: { tonic: 0, mode: 'major' }, bpm: 122, styleId: 'pop-rock', formNote: 'intro-A-B-C-D-V × 3 (200 bars)' }, buildStressBars(200)),
];

export function getDemoSong(id: string): DemoSong | undefined {
  return DEMO_SONGS.find((s) => s.id === id);
}

export const DEMO_SONG_COUNT = DEMO_SONGS.length;
export const STRESS_SONG_ID = 'stress-200';
