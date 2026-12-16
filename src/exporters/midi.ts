/**
 * Standard MIDI File (SMF Type-1) exporter.
 *
 * Tracks: Conductor (tempo/meter/key map), Comping, Pad, Bass, Drums.
 * Repeats/sections are expanded by the shared timeline compiler, and every
 * `^` / `^^` push keeps its exact tick offset from the style engine.
 */
import { PPQ, type Score } from '../core/types';
import { clamp, keySignatureAccidentals, mod } from '../core/pitch';
import { DRUM_GM_NOTE } from '../audio/drums';
import { getInstrument, resolveInstrument } from '../audio/instruments';
import { compileBand } from '../styles/engine';
import type { MixerState } from '../store/useAppStore';
import { APP_EXPORT_NAME } from './constants';

export interface MidiExportOptions {
  swing?: number;
  keyOffset?: number;
  mixer?: MixerState;
  defaultPushScope?: 'all' | 'rhythm' | 'harmony';
}

const MELODIC_CHANNEL: Record<string, number> = { comping: 0, pad: 1, bass: 2, drums: 9 };
const TRACK_NAMES: Record<string, string> = { comping: 'Comping', pad: 'Pad', bass: 'Bass', drums: 'Drums' };
const TRACK_ORDER = ['comping', 'pad', 'bass', 'drums'] as const;

class ByteWriter {
  private bytes: number[] = [];
  get length(): number { return this.bytes.length; }
  u8(v: number): void { this.bytes.push(v & 0xff); }
  u16(v: number): void { this.bytes.push((v >> 8) & 0xff, v & 0xff); }
  u32(v: number): void { this.bytes.push((v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff); }
  varLen(v: number): void {
    let value = Math.max(0, Math.floor(v));
    const buf = [value & 0x7f];
    value >>>= 7;
    while (value > 0) {
      buf.unshift((value & 0x7f) | 0x80);
      value >>>= 7;
    }
    this.bytes.push(...buf);
  }
  ascii(s: string): void {
    for (let i = 0; i < s.length; i += 1) this.bytes.push(s.charCodeAt(i) & 0x7f);
  }
  raw(data: number[]): void { this.bytes.push(...data); }
  toUint8Array(): Uint8Array { return Uint8Array.from(this.bytes); }
}

interface MidiEvent {
  tick: number;
  /** Lower order is written first at the same tick (note-off before note-on). */
  order: number;
  data: number[];
}

function sortEvents(events: MidiEvent[]): MidiEvent[] {
  return events.sort((a, b) => a.tick - b.tick || a.order - b.order || a.data[0] - b.data[0] || (a.data[1] ?? 0) - (b.data[1] ?? 0));
}

function encodeTrack(events: MidiEvent[], endTick: number): Uint8Array {
  const sorted = sortEvents(events);
  const w = new ByteWriter();
  let lastTick = 0;
  for (const ev of sorted) {
    const tick = Math.max(lastTick, Math.min(endTick, Math.floor(ev.tick)));
    w.varLen(tick - lastTick);
    w.raw(ev.data);
    lastTick = tick;
  }
  // End of track meta event.
  w.varLen(Math.max(0, endTick - lastTick));
  w.raw([0xff, 0x2f, 0x00]);
  const out = new ByteWriter();
  out.ascii('MTrk');
  out.u32(w.length);
  out.raw(Array.from(w.toUint8Array()));
  return out.toUint8Array();
}

function metaText(type: number, text: string): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i += 1) bytes.push(text.charCodeAt(i) & 0x7f);
  return [0xff, type, bytes.length, ...bytes];
}

function metaTempo(bpm: number): number[] {
  const mpqn = Math.round(60000000 / clamp(bpm, 20, 400));
  return [0xff, 0x51, 0x03, (mpqn >> 16) & 0xff, (mpqn >> 8) & 0xff, mpqn & 0xff];
}

function metaTimeSig(beats: number, beatType: number): number[] {
  let denomPow = 0;
  let d = beatType;
  while (d > 1 && d % 2 === 0) { d /= 2; denomPow += 1; }
  return [0xff, 0x58, 0x04, beats, denomPow, 24, 8];
}

function metaKey(sf: number, minor: boolean): number[] {
  const signed = Math.max(-7, Math.min(7, sf));
  return [0xff, 0x59, 0x02, signed < 0 ? 256 + signed : signed, minor ? 1 : 0];
}

function sanitizeMidiText(s: string): string {
  return (s || '').replace(/[^\x20-\x7e]/g, '?').slice(0, 120);
}

function buildConductor(score: Score, comp: ReturnType<typeof compileBand>, keyOffset: number, mixer?: MixerState, bpmOverride?: number): Uint8Array {
  const events: MidiEvent[] = [];
  const total = comp.timeline.totalTicks;
  const bpm = clamp(bpmOverride ?? score.bpm, 20, 400);
  const key = { tonic: mod(score.key.tonic + keyOffset), mode: score.key.mode };
  events.push({ tick: 0, order: 1, data: metaText(0x03, sanitizeMidiText(score.title || 'ChordBand Web')) });
  events.push({ tick: 0, order: 1, data: metaText(0x01, sanitizeMidiText(`${APP_EXPORT_NAME} export`)) });
  events.push({ tick: 0, order: 1, data: metaTempo(bpm) });
  events.push({ tick: 0, order: 1, data: metaKey(keySignatureAccidentals(key.tonic, key.mode), key.mode === 'minor') });
  const seen = new Set<string>();
  for (const pb of comp.timeline.playbackBars) {
    const [beats, beatType] = pb.timeSig.split('/').map((x) => parseInt(x, 10));
    const marker = `${pb.startTick}:${pb.timeSig}`;
    if (seen.has(marker)) continue;
    // Only emit when the signature differs from the previous bar's signature.
    const prevSig = pb.playbackIndex > 0 ? comp.timeline.playbackBars[pb.playbackIndex - 1]?.timeSig : null;
    if (pb.playbackIndex === 0 || prevSig !== pb.timeSig) {
      events.push({ tick: pb.startTick, order: 1, data: metaTimeSig(beats, beatType) });
    }
    seen.add(marker);
  }
  void mixer;
  return encodeTrack(events, total);
}

function buildInstrumentTrack(
  track: (typeof TRACK_ORDER)[number],
  comp: ReturnType<typeof compileBand>,
  keyOffset: number,
  mixer?: MixerState,
): Uint8Array {
  const events: MidiEvent[] = [];
  const total = comp.timeline.totalTicks;
  const channel = MELODIC_CHANNEL[track];
  const mix = mixer?.[track];
  const def = mix ? resolveInstrument(mix.instrumentId) : getInstrument(track === 'drums' ? 'pop-rock-kit' : 'acoustic-grand-piano')!;
  events.push({ tick: 0, order: 1, data: metaText(0x03, TRACK_NAMES[track]) });
  // GM program change (melodic tracks use the mixer's instrument program).
  const program = track === 'drums' ? 0 : clamp(def.program, 0, 127);
  events.push({ tick: 0, order: 2, data: [0xc0 | channel, program] });
  // Mixer CCs: volume (7), pan (10), reverb (91).
  const vol = mix ? clamp(mix.volume, 0, 1) : 0.82;
  const pan = mix ? clamp(mix.pan, -1, 1) : 0;
  const reverb = mix ? clamp(mix.reverb, 0, 1) : 0.15;
  events.push({ tick: 0, order: 2, data: [0xb0 | channel, 7, Math.round(vol * 127)] });
  events.push({ tick: 0, order: 2, data: [0xb0 | channel, 10, Math.round((pan + 1) * 63.5)] });
  events.push({ tick: 0, order: 2, data: [0xb0 | channel, 91, Math.round(reverb * 127)] });

  for (const ev of comp.events) {
    if (ev.track !== track) continue;
    const start = Math.max(0, Math.min(total, Math.round(ev.tick)));
    const dur = Math.max(1, Math.round(ev.durationTicks));
    const end = Math.max(start + 1, Math.min(total, start + dur));
    let note: number;
    if (track === 'drums') {
      if (!ev.drum) continue;
      note = DRUM_GM_NOTE[ev.drum];
    } else {
      if (ev.midi === null) continue;
      note = Math.round(clamp(ev.midi + keyOffset, 0, 127));
    }
    const vel = Math.max(1, Math.min(127, Math.round(clamp(ev.velocity, 0.05, 1) * 127)));
    events.push({ tick: start, order: 3, data: [0x90 | channel, note, vel] });
    events.push({ tick: end, order: 0, data: [0x80 | channel, note, 0] });
  }
  return encodeTrack(events, total);
}

/**
 * Build a complete SMF Type-1 `.mid` file. Optionally pass `bpmOverride`
 * (defaults to score.bpm).
 */
export function buildMidiFile(score: Score, options: MidiExportOptions & { bpmOverride?: number } = {}): Uint8Array {
  const keyOffset = options.keyOffset ?? 0;
  // When swing is undefined compileBand falls back to the style's default swing.
  const compiled = compileBand(score, { swing: options.swing, defaultPushScope: options.defaultPushScope });
  const tracks: Uint8Array[] = [
    buildConductor(score, compiled, keyOffset, options.mixer, options.bpmOverride),
    ...TRACK_ORDER.map((t) => buildInstrumentTrack(t, compiled, keyOffset, options.mixer)),
  ];
  const w = new ByteWriter();
  w.ascii('MThd');
  w.u32(6);
  w.u16(1); // format 1
  w.u16(tracks.length);
  w.u16(PPQ);
  for (const t of tracks) w.raw(Array.from(t));
  return w.toUint8Array();
}

export const MIDI_TRACK_COUNT = 5;
export const MIDI_DIVISION = PPQ;
