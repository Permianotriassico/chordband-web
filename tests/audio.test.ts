import { describe, expect, it } from 'vitest';
import {
  INSTRUMENTS, INSTRUMENT_GROUPS, INSTRUMENT_COUNTS, INSTRUMENT_COUNT, ACOUSTIC_INSTRUMENT_COUNT,
  ELECTRONIC_INSTRUMENT_COUNT, SOUNDFONT_INSTRUMENTS, SYNTH_INSTRUMENTS, getInstrument, resolveInstrument,
  isInstrumentId, instrumentsByGroup, groupOfInstrument, DEFAULT_INSTRUMENT_ID,
} from '../src/audio/instruments';
import { SYNTH_PATCH_NAMES, instrumentHasSynthFallback } from '../src/audio/synth';
import { sampleNoteName, sampleUrl, isSampleCapable } from '../src/audio/sampler';
import { STYLE_CATALOG, STYLE_COUNT } from '../src/styles/catalog';
import { DRUM_VOICES, DRUM_GM_NOTE } from '../src/audio/drums';
import { createDefaultMixer } from '../src/store/useAppStore';

describe('45-voice instrument registry', () => {
  it('contains exactly 25 acoustic/electric + 20 electronic voices with unique ids', () => {
    expect(INSTRUMENT_COUNT).toBe(45);
    expect(INSTRUMENTS).toHaveLength(45);
    expect(ACOUSTIC_INSTRUMENT_COUNT).toBe(25);
    expect(ELECTRONIC_INSTRUMENT_COUNT).toBe(20);
    expect(SOUNDFONT_INSTRUMENTS).toHaveLength(25);
    expect(SYNTH_INSTRUMENTS).toHaveLength(20);
    expect(new Set(INSTRUMENTS.map((i) => i.id)).size).toBe(45);
    expect(new Set(INSTRUMENTS.map((i) => i.name)).size).toBe(45);
    expect(new Set(INSTRUMENTS.map((i) => i.nameZh)).size).toBe(45);
    for (const i of INSTRUMENTS) {
      expect(i.engine === 'soundfont' || i.engine === 'synth').toBe(true);
      expect(i.program).toBeGreaterThanOrEqual(0);
      expect(i.program).toBeLessThanOrEqual(127);
      expect(i.trim).toBeGreaterThan(0);
    }
  });

  it('has the exact category counts', () => {
    expect(INSTRUMENT_GROUPS).toHaveLength(9);
    const expected: Record<string, number> = {
      keys: 5, guitars: 5, basses: 5, orchestral: 6, 'acoustic-drums': 4,
      'synth-bass': 5, 'synth-pads': 5, 'synth-plucks': 6, 'drum-machines': 4,
    };
    expect(INSTRUMENT_COUNTS).toMatchObject(expected);
    let total = 0;
    for (const g of INSTRUMENT_GROUPS) {
      const list = instrumentsByGroup(g.id);
      expect(list, g.id).toHaveLength(expected[g.id]);
      expect(list.filter((i) => i.engine === 'soundfont').length + list.filter((i) => i.engine === 'synth').length).toBe(list.length);
      total += list.length;
      for (const i of list) expect(groupOfInstrument(i.id)?.id).toBe(g.id);
    }
    expect(total).toBe(45);
  });

  it('covers the named acoustic and electronic voices from the brief', () => {
    const zh = INSTRUMENTS.map((i) => i.nameZh).join('|');
    for (const needle of [
      '三角钢琴', '立式钢琴', 'Rhodes', 'Wurlitzer', 'Hammond', '尼龙', '钢弦', '空心', 'Strat', '失真',
      '低音提琴', '指弹电贝斯', '拨片电贝斯', 'Slap', '弦乐', '颤音琴', '马林巴', '铜管', '萨克斯', 'Clavinet',
      '爵士刷', '爵士鼓棒', '流行/摇滚', '拉丁', '808', 'Acid 303', 'FM', '锯齿', 'Reese', '模拟复音', '梦幻',
      'Juno', 'Lo-Fi', 'Future Bass', '拨弦琶音', '钟琴', '复古合成风琴', '8-bit', 'Wobble', '人声', 'TR-808', 'TR-909', '破碎', 'Synthwave',
    ]) {
      expect(zh, needle).toContain(needle);
    }
  });

  it('maps every instrument to a known synth patch (guaranteed fallback voice)', () => {
    expect(SYNTH_PATCH_NAMES).toHaveLength(45);
    expect(new Set(SYNTH_PATCH_NAMES).size).toBe(45);
    for (const i of INSTRUMENTS) {
      expect(SYNTH_PATCH_NAMES, `${i.id} -> ${i.synthPatch}`).toContain(i.synthPatch);
      expect(instrumentHasSynthFallback(i.id), i.id).toBe(true);
    }
    // Every melodic acoustic voice has SoundFont metadata for the lazy sample bank.
    for (const i of SOUNDFONT_INSTRUMENTS) {
      expect(i.sfInstrument, i.id).toBeTruthy();
      if (i.kind === 'drums') expect(i.sampledDrums, i.id).toBe(true);
      else expect(isSampleCapable(i.id), i.id).toBe(true);
    }
    expect(INSTRUMENTS.filter((i) => isSampleCapable(i.id))).toHaveLength(21);
    for (const i of SYNTH_INSTRUMENTS) expect(i.engine).toBe('synth');
  });

  it('resolves ids safely and falls back on unknown values', () => {
    expect(DEFAULT_INSTRUMENT_ID).toBe('acoustic-grand-piano');
    expect(isInstrumentId('rock-distortion')).toBe(true);
    expect(isInstrumentId('does-not-exist')).toBe(false);
    expect(getInstrument('nope')).toBeUndefined();
    const fallback = resolveInstrument('nope');
    expect(fallback.id).toBe(DEFAULT_INSTRUMENT_ID);
    const customFallback = resolveInstrument('nope', 'jazz-brush-kit');
    expect(customFallback.id).toBe('jazz-brush-kit');
  });

  it('every default instrument referenced by all 32 styles exists in the registry', () => {
    expect(STYLE_CATALOG).toHaveLength(STYLE_COUNT);
    for (const style of STYLE_CATALOG) {
      for (const track of ['comping', 'pad', 'bass', 'drums'] as const) {
        const id = style.instruments[track];
        expect(isInstrumentId(id), `${style.id}.${track} -> ${id}`).toBe(true);
        const def = getInstrument(id)!;
        if (track === 'drums') expect(def.kind).toBe('drums');
        else expect(def.kind).toBe('melodic');
      }
      const mixer = createDefaultMixer(style.id);
      for (const track of ['comping', 'pad', 'bass', 'drums'] as const) {
        expect(mixer[track].instrumentId).toBe(style.instruments[track]);
        expect(mixer[track].volume).toBeGreaterThan(0);
        expect(mixer[track].pan).toBeGreaterThanOrEqual(-1);
        expect(mixer[track].pan).toBeLessThanOrEqual(1);
        expect(mixer[track].reverb).toBeGreaterThanOrEqual(0);
        expect(mixer[track].reverb).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('SoundFont sample mapping', () => {
  it('uses C4 = MIDI 60 note naming and flat black keys', () => {
    expect(sampleNoteName(60)).toBe('C4');
    expect(sampleNoteName(61)).toBe('Db4');
    expect(sampleNoteName(69)).toBe('A4');
    expect(sampleNoteName(21)).toBe('A0');
    expect(sampleNoteName(108)).toBe('C8');
    expect(sampleNoteName(127)).toBe('G9');
    expect(sampleUrl('acoustic_grand_piano', 60)).toBe('https://gleitz.github.io/midi-js-soundfonts/MusyngKite/acoustic_grand_piano-mp3/C4.mp3');
    expect(sampleUrl('electric_piano_1', 63)).toBe('https://gleitz.github.io/midi-js-soundfonts/MusyngKite/electric_piano_1-mp3/Eb4.mp3');
  });

  it('covers all 23 drum voices with GM percussion keys', () => {
    expect(DRUM_VOICES).toHaveLength(23);
    for (const d of DRUM_VOICES) {
      expect(DRUM_GM_NOTE[d], d).toBeGreaterThanOrEqual(27);
      expect(DRUM_GM_NOTE[d], d).toBeLessThanOrEqual(87);
    }
  });
});
