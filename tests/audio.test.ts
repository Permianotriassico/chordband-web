import { describe, expect, it } from 'vitest';
import {
  INSTRUMENTS, INSTRUMENT_GROUPS, INSTRUMENT_COUNTS, INSTRUMENT_COUNT, ACOUSTIC_INSTRUMENT_COUNT,
  ELECTRONIC_INSTRUMENT_COUNT, SOUNDFONT_INSTRUMENTS, SYNTH_INSTRUMENTS, getInstrument, resolveInstrument,
  isInstrumentId, instrumentsByGroup, groupOfInstrument, DEFAULT_INSTRUMENT_ID,
} from '../src/audio/instruments';
import { SYNTH_PATCH_NAMES, instrumentHasSynthFallback } from '../src/audio/synth';
import { sampleNoteName, sampleUrl, isSampleCapable, computeSampleNormalization } from '../src/audio/sampler';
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

describe('SoundFont loudness compensation', () => {
  const makeBuffer = (fill: (i: number, sr: number) => number, seconds = 3, sr = 44100) => {
    const length = Math.floor(seconds * sr);
    const data = new Float32Array(length);
    for (let i = 0; i < length; i += 1) data[i] = fill(i, sr);
    return { sampleRate: sr, numberOfChannels: 1, length, getChannelData: (_ch: number) => data };
  };
  const stats = (buf: ReturnType<typeof makeBuffer>, gain: number, frames = 44100) => {
    const d = buf.getChannelData(0);
    let peak = 0;
    let sum = 0;
    const n = Math.min(frames, d.length);
    for (let i = 0; i < n; i += 1) {
      const v = d[i] * gain;
      if (Math.abs(v) > peak) peak = Math.abs(v);
      sum += v * v;
    }
    return { peak, rms: Math.sqrt(sum / n) };
  };

  it('boosts very quiet MusyngKite-style samples (piano peak ~0.03) into the synth level range', () => {
    // A 440 Hz sine with peak 0.03 for one second, then a decaying tail — like the quiet piano MP3 samples.
    const buf = makeBuffer((i, sr) => {
      const t = i / sr;
      return t < 1 ? 0.03 * Math.sin(2 * Math.PI * 440 * t) : 0;
    });
    const gain = computeSampleNormalization(buf);
    expect(gain).toBeGreaterThan(5);
    expect(gain).toBeLessThan(12); // RMS measured on the first second, not diluted over the 3s buffer
    const s = stats(buf, gain, 44100);
    expect(s.rms).toBeGreaterThan(0.2);
    expect(s.rms).toBeLessThan(0.24);
    expect(s.peak).toBeLessThanOrEqual(0.9);
    // After the playback level 0.36 * velocity (~0.7) the peaks match the synth fallback (~0.2).
    expect(s.peak * 0.36 * 0.7).toBeGreaterThan(0.06);
    expect(s.peak * 0.36 * 0.7).toBeLessThan(0.3);
  });

  it('normalises bass / strings samples by RMS while respecting the 0.9 peak ceiling', () => {
    // Bass-like: peak 0.093, RMS ~0.0384 → RMS-limited gain ≈ 5.7, peak after boost ≈ 0.53.
    const bass = makeBuffer((i, sr) => (i < sr ? 0.093 * Math.sin(2 * Math.PI * 82 * i / sr) : 0));
    const gb = computeSampleNormalization(bass);
    expect(gb).toBeGreaterThan(3);
    expect(gb).toBeLessThan(8);
    const sb = stats(bass, gb, 44100);
    expect(sb.rms).toBeGreaterThan(0.18);
    expect(sb.peak).toBeLessThanOrEqual(0.9);
    // Strings-like sine (peak 0.157, RMS 0.111): RMS-limited gain ≈ 1.98, normalised RMS ≈ 0.22.
    const strings = makeBuffer((i, sr) => (i < sr ? 0.157 * Math.sin(2 * Math.PI * 220 * i / sr) : 0));
    const gs = computeSampleNormalization(strings);
    const ss = stats(strings, gs, 44100);
    expect(gs).toBeGreaterThan(1.5);
    expect(gs).toBeLessThan(4);
    expect(ss.peak).toBeLessThanOrEqual(0.9001);
    expect(ss.rms).toBeGreaterThan(0.19);
    expect(ss.rms).toBeLessThan(0.24);
    // High-crest spiky sample: the 0.9 peak ceiling wins over the RMS target.
    const spiky = makeBuffer((i) => (i % 1000 === 0 ? 0.8 : 0), 1);
    const gsp = computeSampleNormalization(spiky);
    const ssp = stats(spiky, gsp, 44100);
    expect(gsp).toBeGreaterThan(1);
    expect(gsp).toBeLessThan(1.2);
    expect(ssp.peak).toBeLessThanOrEqual(0.9001);
    expect(ssp.peak).toBeGreaterThan(0.89);
  });

  it('handles multi-channel buffers, caps extreme boosts and leaves silence untouched', () => {
    const sr = 44100;
    const n = sr * 2;
    const left = new Float32Array(n);
    const right = new Float32Array(n);
    for (let i = 0; i < n; i += 1) {
      left[i] = 0.05 * Math.sin(2 * Math.PI * 330 * i / sr);
      right[i] = 0.025 * Math.sin(2 * Math.PI * 330 * i / sr + 0.4);
    }
    const stereo = { sampleRate: sr, numberOfChannels: 2, length: n, getChannelData: (ch: number) => (ch === 0 ? left : right) };
    const g = computeSampleNormalization(stereo);
    expect(g).toBeGreaterThan(1);
    expect(g).toBeLessThan(40);
    const peak = Math.max(0.05, 0.025) * g;
    expect(peak).toBeLessThanOrEqual(0.9001);
    // Near-silent file: boost is capped, never Infinity/NaN.
    const quiet = makeBuffer((i, sr2) => 0.0001 * Math.sin(2 * Math.PI * 440 * i / sr2), 1);
    const gq = computeSampleNormalization(quiet);
    expect(Number.isFinite(gq)).toBe(true);
    expect(gq).toBeLessThanOrEqual(40);
    // Digital silence → unity gain.
    const silent = makeBuffer(() => 0, 1);
    expect(computeSampleNormalization(silent)).toBe(1);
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
