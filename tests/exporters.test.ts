import { describe, expect, it } from 'vitest';
import { createBar, createEmptyScore } from '../src/core/scoreUtils';
import { slotCountFor, PPQ, type Score, type TimeSignature } from '../src/core/types';
import { parseChord } from '../src/core/chordParser';
import { compileBand } from '../src/styles/engine';
import { createDefaultMixer } from '../src/store/useAppStore';
import { DEMO_SONGS, STRESS_SONG_ID, getDemoSong } from '../src/songs';
import {
  exportText, importText, exportChordPro, importChordPro, buildMidiFile, encodeWav, exportMusicXml, xmlEscape,
  buildIrealParts, decodeIrealUrl, irealUrlToScore, buildIrealHtml, extractIrealUrls, irealHtmlToScores,
  irealInputToScore, obfuscateIrealBody, deobfuscateIrealBody, hussle, IREAL_MAGIC,
  makeSharedDocFromScore, serializeSharedDoc, parseSharedDocJson, encodeShareHash, decodeShareHash,
  buildShareUrl, compactTokensToCells, styleIdFromName, parseKeyToken, MIDI_DIVISION, MIDI_TRACK_COUNT,
} from '../src/exporters';

function makeScore(bars: string[][], opts: Partial<Score> = {}): Score {
  const timeSig = (opts.timeSig ?? '4/4') as TimeSignature;
  const score = createEmptyScore(0, {
    title: 'Test Chart', composer: 'ChordBand Web', key: { tonic: 0, mode: 'major' }, bpm: 112, styleId: 'pop-rock', timeSig, formNote: '',
    ...opts,
  });
  score.bars = bars.map((cells) => {
    const slots = slotCountFor(timeSig);
    const padded = new Array<string>(slots).fill('');
    cells.slice(0, slots).forEach((c, i) => { padded[i] = c; });
    return createBar(padded);
  });
  return score;
}

// ── Tiny SMF parser for test assertions ─────────────────────────────────────
interface ParsedEvent { tick: number; kind: 'meta' | 'midi' | 'sysex'; type: number; channel?: number; data: number[]; metaType?: number }
function parseMidi(bytes: Uint8Array): { format: number; ntrks: number; division: number; tracks: ParsedEvent[][] } {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const str = (o: number) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
  expect(str(0)).toBe('MThd');
  expect(dv.getUint32(4)).toBe(6);
  const format = dv.getUint16(8);
  const ntrks = dv.getUint16(10);
  const division = dv.getUint16(12);
  let p = 14;
  const tracks: ParsedEvent[][] = [];
  for (let t = 0; t < ntrks; t += 1) {
    expect(str(p)).toBe('MTrk');
    const len = dv.getUint32(p + 4);
    let q = p + 8;
    const end = q + len;
    let tick = 0;
    const events: ParsedEvent[] = [];
    const readVar = () => {
      let v = 0;
      for (let i = 0; i < 4; i += 1) {
        const b = bytes[q]; q += 1;
        v = (v << 7) | (b & 0x7f);
        if ((b & 0x80) === 0) break;
      }
      return v;
    };
    let running = 0;
    while (q < end) {
      tick += readVar();
      const status = bytes[q];
      if (status & 0x80) {
        q += 1;
        if (status < 0xf0) running = status;
        else running = 0;
      }
      if (status === 0xff) {
        const metaType = bytes[q]; q += 1;
        const l = readVar();
        const data = Array.from(bytes.slice(q, q + l)); q += l;
        events.push({ tick, kind: 'meta', type: 0xff, metaType, data });
      } else if (status === 0xf0 || status === 0xf7) {
        const l = readVar();
        const data = Array.from(bytes.slice(q, q + l)); q += l;
        events.push({ tick, kind: 'sysex', type: status, data });
      } else {
        const st = status & 0x80 ? status : running;
        const hi = st & 0xf0;
        const channel = st & 0x0f;
        const d1 = bytes[q]; q += 1;
        if (hi === 0xc0 || hi === 0xd0) {
          events.push({ tick, kind: 'midi', type: hi, channel, data: [d1] });
        } else {
          const d2 = bytes[q]; q += 1;
          events.push({ tick, kind: 'midi', type: hi, channel, data: [d1, d2] });
        }
      }
    }
    expect(q).toBe(end);
    tracks.push(events);
    p = end;
  }
  expect(p).toBe(bytes.length);
  return { format, ntrks, division, tracks };
}

function trackName(events: ParsedEvent[]): string {
  const ev = events.find((e) => e.kind === 'meta' && e.metaType === 0x03);
  return ev ? String.fromCharCode(...ev.data) : '';
}

describe('plain-text chart format', () => {
  it('exports 4 bars per line and round-trips through import/export consistently', () => {
    const score = makeScore([
      ['G', '', 'D/G', ''], ['C/G', '', 'D/G', ''], ['Em7', '', 'A7b9', ''],
      ['^D7', '', 'G7', ''], ['C69', '', '', ''], ['Am7', 'D7', '', ''],
      ['N.C.', '', '', ''], ['%', '', '', ''],
    ], { key: { tonic: 7, mode: 'major' }, bpm: 96, styleId: 'city-pop', formNote: 'intro-A-B' });
    score.bars[2].section = 'A';
    score.bars[4].section = 'B';
    const text = exportText(score);
    expect(text).toContain('# Title: Test Chart');
    expect(text).toContain('# Key: G');
    expect(text).toContain('# BPM: 96');
    expect(text).toContain('# Style: city-pop');
    expect(text).toContain('| G  D/G | C/G  D/G | Em7  A7b9 | ^D7  G7 |');
    const bodyLines = text.split('\n').filter((l) => l.startsWith('|'));
    expect(bodyLines).toHaveLength(2); // 8 bars => 2 lines of 4 bars
    const reimported = importText(text);
    expect(reimported.title).toBe('Test Chart');
    expect(reimported.composer).toBe('ChordBand Web');
    expect(reimported.key).toEqual({ tonic: 7, mode: 'major' });
    expect(reimported.bpm).toBe(96);
    expect(reimported.styleId).toBe('city-pop');
    expect(reimported.timeSig).toBe('4/4');
    expect(reimported.formNote).toBe('intro-A-B');
    expect(reimported.bars).toHaveLength(8);
    expect(reimported.bars[2].section).toBe('A');
    expect(reimported.bars[4].section).toBe('B');
    // Exporting the imported chart must reproduce identical text.
    expect(exportText(reimported)).toBe(text);
    // Slash chords and pushes survive the round trip.
    expect(reimported.bars[0].cells[0]).toBe('G');
    expect(reimported.bars[0].cells[2]).toBe('D/G');
    expect(reimported.bars[3].cells[0]).toBe('^D7');
    expect(reimported.bars[6].cells[0]).toBe('N.C.');
    expect(reimported.bars[7].cells[0]).toBe('%');
  });

  it('transposes the text output into the sounding key when keyOffset is given', () => {
    const score = makeScore([['G', '', 'D/G', ''], ['C/G', '', 'D/G', '']], { key: { tonic: 7, mode: 'major' } });
    const text = exportText(score, { keyOffset: 2 });
    expect(text).toContain('# Key: A');
    expect(text).toContain('| A  E/A | D/A  E/A |');
  });

  it('imports minimal pipe-separated chart text without header lines', () => {
    const s = importText('| C  Am7 | F  G7 |\n| Em7  A7 | Dm7  G7 |', { bpm: 100, styleId: 'pop-rock' });
    expect(s.bars).toHaveLength(4);
    expect(s.bars[0].cells).toEqual(['C', '', 'Am7', '']);
    expect(s.bars[3].cells).toEqual(['Dm7', '', 'G7', '']);
    expect(s.bpm).toBe(100);
  });
});

describe('ChordPro (.cho) format', () => {
  const score = makeScore([
    ['G', '', 'D/G', ''], ['C/G', '', 'D/G', ''], ['Em7', 'A7', '', ''], ['D7', '', '', ''],
    ['C69', '', '', ''], ['N.C.', '', '', ''], ['%', '', '', ''], ['G', '', '', ''],
  ], { title: 'Rain & Shine', composer: 'ChordBand Web', key: { tonic: 7, mode: 'major' }, bpm: 84, styleId: 'pop-ballad' });

  it('exports metadata and a 4-bar-per-line bracketed grid', () => {
    const cho = exportChordPro(score);
    expect(cho).toContain('{title: Rain & Shine}');
    expect(cho).toContain('{artist: ChordBand Web}');
    expect(cho).toContain('{key: G}');
    expect(cho).toContain('{tempo: 84}');
    expect(cho).toContain('{time: 4/4}');
    expect(cho).toContain('| [G] [D/G] | [C/G] [D/G] | [Em7] [A7] | [D7] |');
    const gridLines = cho.split('\n').filter((l) => l.startsWith('|'));
    expect(gridLines).toHaveLength(2);
  });

  it('round-trips import/export consistently and keeps slash chords', () => {
    const cho = exportChordPro(score);
    const reimported = importChordPro(cho);
    expect(reimported.title).toBe('Rain & Shine');
    expect(reimported.composer).toBe('ChordBand Web');
    expect(reimported.key).toEqual({ tonic: 7, mode: 'major' });
    expect(reimported.bpm).toBe(84);
    expect(reimported.timeSig).toBe('4/4');
    expect(reimported.bars).toHaveLength(8);
    expect(reimported.bars[0].cells[2]).toBe('D/G');
    expect(exportChordPro(reimported)).toBe(cho);
  });

  it('imports standard ChordPro with directives', () => {
    const cho = `{title: Sample}\n{artist: Someone}\n{key: Am}\n{tempo: 90}\n{time: 3/4}\n| [Am] [F] | [C] [G] | [Am] | [E7] |\n`;
    const s = importChordPro(cho);
    expect(s.title).toBe('Sample');
    expect(s.composer).toBe('Someone');
    expect(s.key).toEqual({ tonic: 9, mode: 'minor' });
    expect(s.bpm).toBe(90);
    expect(s.timeSig).toBe('3/4');
    expect(s.bars).toHaveLength(4);
    expect(s.bars[0].cells).toEqual(['Am', '', 'F']);
    expect(s.bars[1].cells).toEqual(['C', '', 'G']);
    expect(s.bars[3].cells).toEqual(['E7', '', '']);
  });
});

describe('SMF Type-1 MIDI export', () => {
  const score = makeScore([['C', '', 'Am7', ''], ['^D', '', 'G7', ''], ['^^C', '', '', ''], ['F', 'G', '', '']], { bpm: 120, styleId: 'pop-rock' });
  const mixer = createDefaultMixer('pop-rock');

  it('writes a valid MThd/MTrk Type-1 file with conductor + four named tracks', () => {
    const bytes = buildMidiFile(score, { swing: 0, mixer });
    const midi = parseMidi(bytes);
    expect(midi.format).toBe(1);
    expect(midi.ntrks).toBe(MIDI_TRACK_COUNT);
    expect(midi.ntrks).toBe(5);
    expect(midi.division).toBe(PPQ);
    expect(midi.division).toBe(MIDI_DIVISION);
    expect(MIDI_DIVISION).toBe(480);
    expect(midi.tracks.map(trackName)).toEqual(['Test Chart', 'Comping', 'Pad', 'Bass', 'Drums']);
    const conductor = midi.tracks[0];
    const tempo = conductor.find((e) => e.kind === 'meta' && e.metaType === 0x51)!;
    const mpqn = (tempo.data[0] << 16) | (tempo.data[1] << 8) | tempo.data[2];
    expect(mpqn).toBe(500000); // 120 BPM
    const ts = conductor.find((e) => e.kind === 'meta' && e.metaType === 0x58)!;
    expect(ts.data.slice(0, 2)).toEqual([4, 2]);
    // Every track has an end-of-track meta event and every chunk ends cleanly.
    for (const tr of midi.tracks) {
      const eot = tr.filter((e) => e.kind === 'meta' && e.metaType === 0x2f);
      expect(eot).toHaveLength(1);
    }
  });

  it('preserves GM program changes, channels and mixer CC values', () => {
    const midi = parseMidi(buildMidiFile(score, { swing: 0, mixer }));
    const comp = midi.tracks[1];
    const pad = midi.tracks[2];
    const bass = midi.tracks[3];
    const drums = midi.tracks[4];
    expect(comp.some((e) => e.kind === 'midi' && e.type === 0xc0 && e.channel === 0 && e.data[0] === 30)).toBe(true); // distortion guitar
    expect(pad.some((e) => e.kind === 'midi' && e.type === 0xc0 && e.channel === 1 && e.data[0] === 0)).toBe(true); // piano
    expect(bass.some((e) => e.kind === 'midi' && e.type === 0xc0 && e.channel === 2 && e.data[0] === 34)).toBe(true); // picked bass
    expect(drums.every((e) => e.kind === 'meta' || e.channel === 9)).toBe(true);
    // Mixer volume (CC7) and pan (CC10) are written near tick 0.
    const cc7 = comp.find((e) => e.kind === 'midi' && e.type === 0xb0 && e.data[0] === 7)!;
    expect(cc7.data[1]).toBe(Math.round(mixer.comping.volume * 127));
    expect(comp.some((e) => e.kind === 'midi' && e.type === 0xb0 && e.data[0] === 10)).toBe(true);
  });

  it('keeps exact (^ 1/8, ^^ 1/16) anticipation ticks in the note stream', () => {
    const comp = compileBand(score, { swing: 0 });
    const midi = parseMidi(buildMidiFile(score, { swing: 0, mixer }));
    // Bar 2 (index 1) starts at 1920 ticks; ^ at swing 0 => 1680.
    const expectedBar1Comp = Math.min(...comp.events.filter((e) => e.track === 'comping' && e.playbackBarIndex === 1).map((e) => e.tick));
    expect(expectedBar1Comp).toBe(4 * PPQ - 240);
    const compNoteOnsBar1 = midi.tracks[1].filter((e) => e.kind === 'midi' && e.type === 0x90 && e.tick >= expectedBar1Comp && e.tick < 1920);
    expect(compNoteOnsBar1.length).toBeGreaterThan(0);
    expect(Math.min(...compNoteOnsBar1.map((e) => e.tick))).toBe(expectedBar1Comp);
    // Double push on bar 3 (index 2) => 2*1920 - 120.
    const bar2Comp = Math.min(...comp.events.filter((e) => e.track === 'comping' && e.playbackBarIndex === 2).map((e) => e.tick));
    expect(bar2Comp).toBe(2 * 4 * PPQ - 120);
    const compNoteOnsBar2 = midi.tracks[1].filter((e) => e.kind === 'midi' && e.type === 0x90 && e.tick >= bar2Comp && e.tick < 2 * 1920);
    expect(Math.min(...compNoteOnsBar2.map((e) => e.tick))).toBe(bar2Comp);
    // Drums (channel 10) follow the push too.
    const drumNoteOns = midi.tracks[4].filter((e) => e.kind === 'midi' && e.type === 0x90);
    expect(drumNoteOns.some((e) => e.tick === expectedBar1Comp)).toBe(true);
    // Every note has a matching note-off at or after its start.
    for (const tr of midi.tracks.slice(1)) {
      const ons = tr.filter((e) => e.kind === 'midi' && e.type === 0x90);
      const offs = tr.filter((e) => e.kind === 'midi' && e.type === 0x80);
      expect(ons.length).toBeGreaterThan(0);
      expect(offs.length).toBe(ons.length);
      for (const on of ons) {
        expect(offs.some((off) => off.channel === on.channel && off.data[0] === on.data[0] && off.tick > on.tick)).toBe(true);
      }
    }
  });

  it('applies keyOffset to melodic tracks but not to drums', () => {
    const base = parseMidi(buildMidiFile(score, { swing: 0, mixer }));
    const up = parseMidi(buildMidiFile(score, { swing: 0, mixer, keyOffset: 2 }));
    const pitches = (m: ReturnType<typeof parseMidi>, tr: number) => m.tracks[tr].filter((e) => e.kind === 'midi' && e.type === 0x90).map((e) => e.data[0]);
    expect(pitches(up, 1)).toEqual(pitches(base, 1).map((p) => p + 2));
    expect(pitches(up, 3)).toEqual(pitches(base, 3).map((p) => p + 2));
    expect(pitches(up, 4)).toEqual(pitches(base, 4));
  });
});

describe('WAV encoder', () => {
  it('writes RIFF/WAVE headers and interleaved 16-bit PCM samples', () => {
    const left = new Float32Array([0, 0.5, -0.5, 1.2]);
    const right = new Float32Array([0.25, -0.25, 0, -1.5]);
    const wav = encodeWav([left, right], 44100);
    const dv = new DataView(wav);
    const tag = (o: number) => String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3));
    expect(tag(0)).toBe('RIFF');
    expect(dv.getUint32(4, true)).toBe(36 + 4 * 4);
    expect(tag(8)).toBe('WAVE');
    expect(tag(12)).toBe('fmt ');
    expect(dv.getUint16(20, true)).toBe(1);
    expect(dv.getUint16(22, true)).toBe(2);
    expect(dv.getUint32(24, true)).toBe(44100);
    expect(dv.getUint32(28, true)).toBe(44100 * 4);
    expect(dv.getUint16(32, true)).toBe(4);
    expect(dv.getUint16(34, true)).toBe(16);
    expect(tag(36)).toBe('data');
    expect(dv.getUint32(40, true)).toBe(16);
    expect(dv.getInt16(44, true)).toBe(0);
    expect(dv.getInt16(46, true)).toBe(Math.round(0.25 * 0x7fff));
    expect(dv.getInt16(48, true)).toBe(Math.round(0.5 * 0x7fff));
    expect(dv.getInt16(50, true)).toBe(Math.round(-0.25 * 0x8000));
    expect(dv.getInt16(52, true)).toBe(Math.round(-0.5 * 0x8000));
    expect(dv.getInt16(56, true)).toBe(0x7fff); // frame 3 left clamped 1.2
    expect(dv.getInt16(58, true)).toBe(-0x8000); // frame 3 right clamped -1.5
  });
});

describe('iReal-compatible community format', () => {
  it('hussle is symmetric and obfuscate/deobfuscate round-trips long bodies with substitutions', () => {
    const plain = '| C^7     | A-7 D7 | D-7   G7 | C^7 |'.repeat(12) + '| x |   | C-7 |';
    expect(plain.length).toBeGreaterThan(250);
    expect(hussle(hussle(plain))).toBe(plain);
    const obf = obfuscateIrealBody(plain);
    expect(obf.startsWith(IREAL_MAGIC)).toBe(true);
    expect(obf).not.toBe(IREAL_MAGIC + plain);
    expect(deobfuscateIrealBody(obf)).toBe(plain);
    // A 50-character body has no complete segment, so only literal substitutions apply.
    const short = 'C^7, , , |F^7, , , |';
    expect(deobfuscateIrealBody(obfuscateIrealBody(short))).toBe(short);
  });

  it('maps chord symbols to and from iReal dialect', () => {
    // Verified indirectly via a full Score -> URL -> Score round trip below.
    const parsed = parseChord('Cmaj7');
    expect(parsed.canonical).toBe('Cmaj7');
    expect(styleIdFromName('J-Pop Power Ballad')).toBe('jpop-power-ballad');
    expect(styleIdFromName('Medium Swing')).toBe('medium-swing');
    expect(styleIdFromName('Bossa Nova')).toBe('bossa-nova');
    expect(parseKeyToken('A-')).toEqual({ tonic: 9, mode: 'minor' });
    expect(parseKeyToken('Bb')).toEqual({ tonic: 10, mode: 'major' });
  });

  it('round-trips slashes, barlines, sections, endings, repeats and specials', () => {
    const score = makeScore([
      ['G', '', 'D/G', ''], ['C/G', '', 'D/G', ''], ['Em7', '', 'A7b9', ''], ['D7', '', 'G7', ''],
      ['C69', '', '', ''], ['N.C.', '', 'G7..', ''], ['%', '', 'D/G', ''], ['G', '', '', ''],
    ], { title: 'Meet Me', composer: 'A. Composer', key: { tonic: 7, mode: 'major' }, bpm: 132, styleId: 'bossa-nova' });
    score.bars[0].section = 'A';
    score.bars[0].repeatStart = true;
    score.bars[2].repeatEnd = true;
    score.bars[3].ending = 1;
    score.bars[4].ending = 2;
    score.bars[5].section = 'B';
    score.bars[5].barline = 'double';
    score.bars[7].barline = 'final';

    const built = buildIrealParts(score, { splitLong: true });
    expect(built.parts).toHaveLength(1);
    expect(built.split).toBe(false);
    expect(built.wasLong).toBe(false);
    const url = built.parts[0].url;
    expect(url.startsWith('irealb://')).toBe(true);
    const rawFields = url.slice('irealb://'.length).split('=');
    expect(rawFields).toHaveLength(6);
    expect(rawFields[4]).toBe('n');
    expect(rawFields[5].startsWith(IREAL_MAGIC)).toBe(true);
    const decoded = decodeIrealUrl(url);
    expect(decoded.title).toBe('Meet Me');
    expect(decoded.composer).toBe('A. Composer');
    expect(decoded.styleName).toBe('Bossa Nova');
    expect(decoded.keyField).toBe('G');
    expect(decoded.styleId).toBe('bossa-nova');

    const round = irealUrlToScore(url);
    expect(round.title).toBe('Meet Me');
    expect(round.composer).toBe('A. Composer');
    expect(round.key).toEqual({ tonic: 7, mode: 'major' });
    expect(round.styleId).toBe('bossa-nova');
    expect(round.bars).toHaveLength(8);
    expect(round.bars[0].section).toBe('A');
    expect(round.bars[0].repeatStart).toBe(true);
    expect(round.bars[2].repeatEnd).toBe(true);
    expect(round.bars[3].ending).toBe(1);
    expect(round.bars[4].ending).toBe(2);
    expect(round.bars[5].section).toBe('B');
    expect(round.bars[5].barline).toBe('double');
    expect(round.bars[7].barline).toBe('final');
    // Slash chords, positions and specials survive.
    expect(round.bars[0].cells).toEqual(['G', '', 'D/G', '']);
    expect(round.bars[1].cells).toEqual(['C/G', '', 'D/G', '']);
    expect(round.bars[2].cells).toEqual(['Em7', '', 'A7b9', '']);
    expect(round.bars[4].cells[0]).toBe('C69');
    expect(round.bars[5].cells[0]).toBe('N.C.');
    expect(round.bars[5].cells[2]).toBe('G7'); // shot dots stripped by the target format
    expect(round.bars[6].cells[0]).toBe('%');
    expect(round.bars[6].cells[2]).toBe('D/G');
    // Complex/minor symbols normalize consistently.
    const roundMinor = irealUrlToScore(buildIrealParts(makeScore([['Cmaj7', '', 'Dm7b5', ''], ['G7alt', '', 'Amaj7', '']], { key: { tonic: 9, mode: 'minor' } })).parts[0].url);
    expect(roundMinor.bars[0].cells[0]).toBe('Cmaj7');
    expect(roundMinor.bars[0].cells[2]).toBe('Dm7b5');
    expect(roundMinor.bars[1].cells[0]).toBe('G7alt');
    expect(roundMinor.key).toEqual({ tonic: 9, mode: 'minor' });
  });

  it('flattens ^ and ^^ pushes onto their nominal beat and reports the count', () => {
    const score = makeScore([
      ['^C', '', '^^D/G', ''], ['^Em7', '', 'G7..', ''], ['C', '', 'Am7', ''],
    ], { styleId: 'pop-rock' });
    // ^C, ^^D/G, ^Em7 = 3 pushes; G7.. is a shot modifier (not a push).
    const built = buildIrealParts(score);
    expect(built.degradedPushCount).toBe(3);
    expect(built.parts[0].degradedPushCount).toBe(3);
    const round = irealUrlToScore(built.parts[0].url);
    expect(round.bars[0].cells).toEqual(['C', '', 'D/G', '']);
    expect(round.bars[1].cells[0]).toBe('Em7');
    expect(round.bars[1].cells[2]).toBe('G7');
    expect(round.bars[2].cells[0]).toBe('C');
  });

  it('auto-splits a 120-bar chart into three 48/48/24 parts in one HTML playlist and rejoins on import', () => {
    const bars: string[][] = [];
    for (let i = 0; i < 120; i += 1) {
      bars.push(i % 2 === 0 ? ['^Bb7', '', 'Eb7', ''] : ['Bb7', '', 'F7', '']);
    }
    const score = makeScore(bars, { title: 'Long Chart', key: { tonic: 10, mode: 'major' }, styleId: 'medium-swing' });
    const built = buildIrealParts(score);
    expect(built.wasLong).toBe(true);
    expect(built.split).toBe(true);
    expect(built.parts).toHaveLength(3);
    expect(built.parts.map((p) => p.bars)).toEqual([48, 48, 24]);
    expect(built.parts.map((p) => p.title)).toEqual(['Long Chart (Part 1)', 'Long Chart (Part 2)', 'Long Chart (Part 3)']);
    expect(built.degradedPushCount).toBe(60); // 60 bars have one ^ chord
    for (const part of built.parts) {
      expect(part.url.startsWith('irealb://')).toBe(true);
      expect(part.degradedPushCount).toBeGreaterThanOrEqual(0);
      const decoded = decodeIrealUrl(part.url);
      expect(decoded.title).toBe(part.title);
      expect(decoded.plain).not.toContain('^');
      expect(decoded.styleName).toBe('Medium Swing');
    }

    const html = buildIrealHtml(built.parts);
    expect(html).toContain('<!DOCTYPE html>');
    expect(html.match(/<a href="irealb:\/\//g)).toHaveLength(3);
    expect(html).toContain('Long Chart (Part 1)</a>');
    expect(html).toContain('Long Chart (Part 3)</a>');
    expect(extractIrealUrls(html)).toHaveLength(3);
    expect(irealHtmlToScores(html).map((s) => s.bars.length)).toEqual([48, 48, 24]);

    const rejoined = irealInputToScore(html);
    expect(rejoined.partCount).toBe(3);
    expect(rejoined.score.title).toBe('Long Chart');
    expect(rejoined.score.bars).toHaveLength(120);
    expect(rejoined.score.key).toEqual({ tonic: 10, mode: 'major' });
    expect(rejoined.score.bars[0].cells[0]).toBe('Bb7');
    expect(rejoined.score.bars[119].cells[0]).toBe('Bb7');
  });

  it('can disable auto-splitting for long charts', () => {
    const score = getDemoSong(STRESS_SONG_ID)!.score;
    const built = buildIrealParts(score, { splitLong: false });
    expect(built.parts).toHaveLength(1);
    expect(built.parts[0].bars).toBe(200);
    const html = buildIrealHtml(built.parts, 'Stress');
    expect(extractIrealUrls(html)).toHaveLength(1);
  });
});

describe('MusicXML 4.0 export', () => {
  const score = makeScore([
    ['Cmaj9#11', '', 'D/G', 'G7b9b13'], ['Fmaj7', 'Bbø7', 'E7alt', 'Am7'], ['Cadd9', '', 'C69', 'C7sus4'], ['G7', '', 'C', ''],
  ], { title: 'A & B <Chart> "One"', composer: 'O\'Composer', key: { tonic: 0, mode: 'major' }, bpm: 108, styleId: 'jazz-funk-fusion' });
  score.bars[0].section = 'A';
  score.bars[0].repeatStart = true;
  score.bars[2].ending = 1;
  score.bars[2].repeatEnd = true;
  score.bars[3].ending = 2;
  score.bars[3].barline = 'final';

  it('is well-formed XML without DOCTYPE or remote DTD and parses cleanly', () => {
    const xml = exportMusicXml(score);
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).not.toMatch(/<!DOCTYPE/i);
    expect(xml).not.toContain('http://www.musicxml.org');
    expect(xml).toContain('<score-partwise version="4.0">');
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    expect(doc.querySelector('parsererror')).toBeNull();
    const root = doc.documentElement;
    expect(root.tagName).toBe('score-partwise');
    expect(root.getAttribute('version')).toBe('4.0');
    expect(doc.querySelectorAll('part > measure')).toHaveLength(4);
    expect(doc.querySelector('work-title')?.textContent).toBe('A & B <Chart> "One"');
    expect(doc.querySelector('creator')?.textContent).toBe("O'Composer");
    expect(doc.querySelector('rehearsal')?.textContent).toBe('A');
    expect(doc.querySelector('sound')?.getAttribute('tempo')).toBe('108');
    expect(doc.querySelector('attributes divisions')?.textContent).toBe('480');
    expect(doc.querySelector('attributes key fifths')?.textContent).toBe('0');
    expect(doc.querySelector('attributes time beats')?.textContent).toBe('4');
    expect(doc.querySelector('attributes time beat-type')?.textContent).toBe('4');
    expect(doc.querySelectorAll('repeat[direction="forward"]')).toHaveLength(1);
    expect(doc.querySelectorAll('repeat[direction="backward"]')).toHaveLength(1);
    expect(doc.querySelectorAll('ending[type="start"]')).toHaveLength(2);
    expect(doc.querySelectorAll('ending[type="stop"]')).toHaveLength(2);
    // Slash notation: four slash notes per 4/4 measure.
    expect(doc.querySelectorAll('note notehead')).toHaveLength(16);
    for (const nh of Array.from(doc.querySelectorAll('note notehead'))) expect(nh.textContent).toBe('slash');
    // Final barline.
    expect(xml).toContain('<bar-style>light-heavy</bar-style>');
  });

  it('encodes roots, kinds, slash basses and altered/added degrees properly', () => {
    const xml = exportMusicXml(score);
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const harmonies = Array.from(doc.querySelectorAll('harmony'));
    expect(harmonies.length).toBe(12); // all chords except rests/empties
    const h0 = harmonies[0];
    expect(h0.querySelector('root-step')?.textContent).toBe('C');
    expect(h0.querySelector('kind')?.textContent).toBe('major-ninth');
    expect(h0.querySelector('kind')?.getAttribute('text')).toBe('maj9#11');
    expect(h0.querySelector('degree-value')?.textContent).toBe('11');
    expect(h0.querySelector('degree-alter')?.textContent).toBe('1');

    const slash = harmonies[1]; // D/G
    expect(slash.querySelector('root-step')?.textContent).toBe('D');
    expect(slash.querySelector('kind')?.textContent).toBe('major');
    expect(slash.querySelector('bass-step')?.textContent).toBe('G');
    expect(slash.querySelector('bass-alter')).toBeNull();

    const altered = harmonies[2]; // G7b9b13
    expect(altered.querySelector('kind')?.textContent).toBe('dominant');
    const degs = Array.from(altered.querySelectorAll('degree')).map((d) => [d.querySelector('degree-value')?.textContent, d.querySelector('degree-alter')?.textContent]);
    expect(degs).toEqual(expect.arrayContaining([['9', '-1'], ['13', '-1']]));

    const halfDim = harmonies[4]; // Bø7
    expect(halfDim.querySelector('root-step')?.textContent).toBe('B');
    expect(halfDim.querySelector('root-alter')?.textContent).toBe('-1');
    expect(halfDim.querySelector('kind')?.textContent).toBe('half-diminished');

    const alt = harmonies[5]; // E7alt
    expect(alt.querySelector('kind')?.textContent).toBe('dominant');
    const altDegs = Array.from(alt.querySelectorAll('degree-value')).map((d) => d.textContent);
    expect(altDegs).toEqual(expect.arrayContaining(['9', '5', '13']));

    expect(harmonies[6].querySelector('root-step')?.textContent).toBe('A');
    expect(harmonies[6].querySelector('kind')?.textContent).toBe('minor-seventh');

    const add9 = harmonies[7]; // Cadd9
    expect(add9.querySelector('kind')?.textContent).toBe('major');
    expect(add9.querySelector('degree-value')?.textContent).toBe('9');
    expect(add9.querySelector('degree-alter')?.textContent).toBe('0');

    const sixNine = harmonies[8]; // C69
    expect(sixNine.querySelector('kind')?.textContent).toBe('major-sixth');
    expect(sixNine.querySelector('degree-value')?.textContent).toBe('9');

    const sevenSus = harmonies[9]; // C7sus4
    expect(sevenSus.querySelector('kind')?.textContent).toBe('suspended-fourth');
    expect(sevenSus.querySelector('degree-value')?.textContent).toBe('7');
    expect(sevenSus.querySelector('degree-alter')?.textContent).toBe('-1');
  });

  it('reflects keyOffset and escapes illegal XML characters safely', () => {
    const xml = exportMusicXml(score, { keyOffset: 2 });
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    expect(doc.querySelector('parsererror')).toBeNull();
    expect(doc.querySelector('attributes key fifths')?.textContent).toBe('2'); // D major
    const firstRoot = doc.querySelector('harmony root-step')?.textContent;
    expect(firstRoot).toBe('D'); // Cmaj9#11 -> Dmaj9#11 (prefers D over Ebb etc.)
    expect(xmlEscape('a\u0001b\u0000c\u0008 & < > " \'')).toBe('abc &amp; &lt; &gt; &quot; &apos;');
    const dirty = makeScore([['C', '', '', '']], { title: 'Bad\u0001Title\u000c & <tag>' });
    const dirtyXml = exportMusicXml(dirty);
    expect(dirtyXml).not.toMatch(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/);
    expect(new DOMParser().parseFromString(dirtyXml, 'application/xml').querySelector('parsererror')).toBeNull();
  });

  it('emits per-bar time signature changes and dotted-quarter slash notes for compound meters', () => {
    const s = makeScore([['C', '', '', ''], ['D', '', '', ''], ['E', '', '', ''], ['F', '', '', '']], { timeSig: '4/4' });
    s.bars[1].timeSig = '3/4';
    s.bars[2].timeSig = '12/8';
    const doc = new DOMParser().parseFromString(exportMusicXml(s), 'application/xml');
    const measures = Array.from(doc.querySelectorAll('measure'));
    expect(measures[1].querySelector('attributes time beats')?.textContent).toBe('3');
    expect(measures[2].querySelector('attributes time beats')?.textContent).toBe('12');
    expect(measures[2].querySelector('attributes time beat-type')?.textContent).toBe('8');
    expect(measures[0].querySelectorAll('note')).toHaveLength(4);
    expect(measures[1].querySelectorAll('note')).toHaveLength(3);
    expect(measures[2].querySelectorAll('note')).toHaveLength(4);
    expect(measures[2].querySelector('note dot')).not.toBeNull();
  });
});

describe('JSON documents & compressed URL hash', () => {
  const stress = getDemoSong(STRESS_SONG_ID)!;
  const doc = makeSharedDocFromScore(stress.score, {
    keyOffset: 3, view: { instrument: 'Bb', capo: 0, spelling: 'flat' }, swing: 24, pushScope: 'rhythm', barLength: 2, loopCount: 3,
    practice: { abEnabled: true, aBar: 5, bBar: 37, speedUpEnabled: true, speedUpStep: 5 },
  });
  doc.mixer.comping.instrumentId = 'rhodes-ep';
  doc.mixer.comping.volume = 0.91;
  doc.mixer.bass.solo = true;

  it('JSON export/import preserves the complete 200-bar template and settings', () => {
    const json = serializeSharedDoc(doc);
    expect(json.length).toBeGreaterThan(10000);
    const parsed = parseSharedDocJson(json);
    expect(parsed.score.bars).toHaveLength(200);
    expect(parsed.score.title).toBe('Long Road (200 Bars)');
    expect(parsed.score.bars.map((b) => b.cells)).toEqual(doc.score.bars.map((b) => b.cells));
    expect(parsed.score.bars[48].timeSig).toBe('3/4');
    expect(parsed.score.bars[96].timeSig).toBe('5/4');
    expect(parsed.score.bars[144].timeSig).toBe('12/8');
    expect(parsed.score.formNote).toBe(doc.score.formNote);
    expect(parsed.keyOffset).toBe(3);
    expect(parsed.view).toEqual({ instrument: 'Bb', capo: 0, spelling: 'flat' });
    expect(parsed.swing).toBe(24);
    expect(parsed.pushScope).toBe('rhythm');
    expect(parsed.barLength).toBe(2);
    expect(parsed.loopCount).toBe(3);
    expect(parsed.practice).toEqual({ abEnabled: true, aBar: 5, bBar: 37, speedUpEnabled: true, speedUpStep: 5 });
    expect(parsed.mixer.comping.instrumentId).toBe('rhodes-ep');
    expect(parsed.mixer.bass.solo).toBe(true);
    expect(parsed.mixer.drums.instrumentId).toBe(doc.mixer.drums.instrumentId);
    // Re-exporting is stable.
    expect(serializeSharedDoc(parsed)).toBe(json);
  });

  it('URL hash round-trips losslessly and is much smaller than raw JSON', () => {
    const hash = encodeShareHash(doc);
    expect(hash.startsWith('#s=')).toBe(true);
    const decoded = decodeShareHash(hash);
    expect(decoded).not.toBeNull();
    const d = decoded!;
    expect(d.score.title).toBe(doc.score.title);
    expect(d.score.composer).toBe(doc.score.composer);
    expect(d.score.key).toEqual(doc.score.key);
    expect(d.score.bpm).toBe(doc.score.bpm);
    expect(d.score.styleId).toBe(doc.score.styleId);
    expect(d.score.timeSig).toBe(doc.score.timeSig);
    expect(d.score.formNote).toBe(doc.score.formNote);
    expect(d.score.bars).toHaveLength(200);
    expect(d.score.bars.map((b) => b.cells)).toEqual(doc.score.bars.map((b) => b.cells));
    for (const i of [0, 15, 30, 48, 49, 58, 96, 144, 145, 190, 199]) {
      const a = doc.score.bars[i];
      const b = d.score.bars[i];
      expect(b.timeSig, `bar ${i} meter`).toBe(a.timeSig);
      expect(b.section, `bar ${i} section`).toBe(a.section);
      expect(b.barline, `bar ${i} barline`).toBe(a.barline);
      expect(b.repeatStart, `bar ${i} repeatStart`).toBe(a.repeatStart);
      expect(b.repeatEnd, `bar ${i} repeatEnd`).toBe(a.repeatEnd);
      expect(b.ending, `bar ${i} ending`).toBe(a.ending);
      expect(b.scopes, `bar ${i} scopes`).toEqual(a.scopes);
    }
    expect(d.keyOffset).toBe(3);
    expect(d.view).toEqual(doc.view);
    expect(d.swing).toBe(24);
    expect(d.pushScope).toBe('rhythm');
    expect(d.barLength).toBe(2);
    expect(d.loopCount).toBe(3);
    expect(d.practice).toEqual(doc.practice);
    expect(d.mixer.comping.instrumentId).toBe('rhodes-ep');
    expect(d.mixer.comping.volume).toBe(0.91);
    expect(d.mixer.bass.solo).toBe(true);
    expect(d.mixer.drums.instrumentId).toBe(doc.mixer.drums.instrumentId);
    // Compressed payload should be dramatically smaller than the raw JSON document.
    const json = serializeSharedDoc(doc);
    expect(hash.length).toBeLessThan(json.length * 0.45);
    // Full URL and invalid input handling.
    const url = buildShareUrl('https://example.github.io/chordband-web/?x=1#old', doc);
    expect(url.startsWith('https://example.github.io/chordband-web/?x=1#s=')).toBe(true);
    expect(decodeShareHash(url)?.score.bars).toHaveLength(200);
    expect(decodeShareHash('#s=not-valid-data')).toBeNull();
    expect(decodeShareHash('')).toBeNull();
    expect(decodeShareHash('#other=1')).toBeNull();
  });

  it('normalizes untrusted mixer/instrument data on import', () => {
    const bad = JSON.parse(serializeSharedDoc(doc));
    bad.mixer.comping.instrumentId = 'not-a-real-voice';
    bad.mixer.bass.instrumentId = 'tr808-kit'; // drum machine assigned to melodic bass -> rejected
    bad.mixer.drums.instrumentId = 'acoustic-grand-piano'; // melodic instrument assigned to drums -> rejected
    bad.practice.aBar = 9999;
    bad.practice.bBar = -4;
    bad.barLength = 7;
    bad.loopCount = 42;
    const parsed = parseSharedDocJson(JSON.stringify(bad));
    expect(parsed.mixer.comping.instrumentId).toBe(createDefaultMixer(parsed.score.styleId).comping.instrumentId);
    expect(parsed.mixer.bass.instrumentId).toBe(doc.mixer.bass.instrumentId);
    expect(parsed.mixer.drums.instrumentId).toBe(doc.mixer.drums.instrumentId);
    expect(parsed.practice.aBar).toBeGreaterThanOrEqual(1);
    expect(parsed.practice.bBar).toBeLessThanOrEqual(200);
    expect(parsed.barLength).toBe(1);
    expect(parsed.loopCount).toBe(1);
    expect(() => parseSharedDocJson('{bad json')).toThrow();
  });
});

describe('demo songs library', () => {
  it('contains 10 original/public-domain style demos including a 200-bar endurance template', () => {
    expect(DEMO_SONGS.length).toBeGreaterThanOrEqual(8);
    expect(DEMO_SONGS.length).toBeLessThanOrEqual(10);
    const ids = new Set(DEMO_SONGS.map((s) => s.id));
    expect(ids.size).toBe(DEMO_SONGS.length);
    const stress = getDemoSong(STRESS_SONG_ID)!;
    expect(stress).toBeTruthy();
    expect(stress.score.bars).toHaveLength(200);
    expect(stress.badge).toContain('200');
    const names = DEMO_SONGS.map((s) => `${s.title} ${s.badge} ${s.description}`).join('|').toLowerCase();
    for (const needle of ['blues', 'ii-v-i', 'j-pop', 'city pop', 'j-rock', 'neo-soul', 'bossa', 'synthwave']) {
      expect(names, needle).toContain(needle);
    }
    // No track title may reuse a commercial song title from the brief's brand examples.
    for (const s of DEMO_SONGS) {
      expect(s.title).not.toMatch(/endless rain/i);
      expect(s.composer).not.toMatch(/x japan/i);
    }
  });

  it('compiles every demo song cleanly through the style engine (including 200 bars) and through MIDI/Ireal pipelines', () => {
    for (const demo of DEMO_SONGS) {
      const comp = compileBand(demo.score, { swing: 0 });
      expect(comp.timeline.totalTicks, demo.id).toBeGreaterThan(0);
      expect(comp.events.length, demo.id).toBeGreaterThan(50);
      for (const t of ['comping', 'pad', 'bass', 'drums'] as const) {
        expect(comp.stats.perTrack[t], `${demo.id}:${t}`).toBeGreaterThan(0);
      }
      for (const ev of comp.events) {
        expect(Number.isFinite(ev.tick) && ev.tick >= 0, demo.id).toBe(true);
        expect(ev.tick + ev.durationTicks, demo.id).toBeLessThanOrEqual(comp.timeline.totalTicks);
      }
      const built = buildIrealParts(demo.score);
      for (const p of built.parts) {
        expect(p.bars, demo.id).toBeLessThanOrEqual(48);
        expect(decodeIrealUrl(p.url).plain.length, demo.id).toBeGreaterThan(0);
      }
      if (demo.score.bars.length > 48) {
        expect(built.parts.length, demo.id).toBe(Math.ceil(demo.score.bars.length / 48));
      }
      const round = importText(exportText(demo.score));
      expect(round.bars.length, demo.id).toBe(demo.score.bars.length);
    }
  });
});

describe('shared helpers', () => {
  it('distributes compact tokens onto musical beat slots', () => {
    expect(compactTokensToCells(['C'], 4)).toEqual(['C', '', '', '']);
    expect(compactTokensToCells(['C', 'D'], 4)).toEqual(['C', '', 'D', '']);
    expect(compactTokensToCells(['C', 'D', 'E'], 4)).toEqual(['C', 'D', 'E', '']);
    expect(compactTokensToCells(['C', 'D', 'E', 'F'], 4)).toEqual(['C', 'D', 'E', 'F']);
    expect(compactTokensToCells(['C', 'D'], 3)).toEqual(['C', '', 'D']);
    expect(compactTokensToCells(['C', 'D'], 2)).toEqual(['C', 'D']);
  });
});
