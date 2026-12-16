/**
 * Offline WAV rendering (OfflineAudioContext) + 16-bit PCM WAV encoding.
 * Applies the same style arrangement, transposition and mixer settings as
 * realtime playback. Stems can be rendered by limiting the audible tracks.
 */
import { PPQ, TRACK_IDS, type PushScope, type Score, type TrackId } from '../core/types';
import { clamp } from '../core/pitch';
import { compileBand } from '../styles/engine';
import { AudioGraph } from '../audio/engine';
import { SynthEngine } from '../audio/synth';
import { resolveInstrument, getInstrument } from '../audio/instruments';
import type { BarLength, MixerState } from '../store/useAppStore';

export interface OfflineRenderOptions {
  bpm?: number;
  keyOffset?: number;
  swing?: number;
  defaultPushScope?: PushScope;
  barLength?: BarLength;
  mixer: MixerState;
  /** When set, only these tracks are rendered (stems). */
  tracks?: TrackId[];
  sampleRate?: number;
}

export interface OfflineRenderResult {
  wav: ArrayBuffer;
  durationSec: number;
  sampleRate: number;
  frames: number;
}

/** Encode channel data as a RIFF/WAVE PCM 16-bit little-endian file. */
export function encodeWav(channels: Float32Array[], sampleRate: number): ArrayBuffer {
  const numChannels = Math.max(1, channels.length);
  const frames = channels[0]?.length ?? 0;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = frames * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i += 1) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < frames; i += 1) {
    for (let ch = 0; ch < numChannels; ch += 1) {
      let sample = channels[ch][i] ?? 0;
      if (!Number.isFinite(sample)) sample = 0;
      sample = Math.max(-1, Math.min(1, sample));
      view.setInt16(offset, sample < 0 ? Math.round(sample * 0x8000) : Math.round(sample * 0x7fff), true);
      offset += 2;
    }
  }
  return buffer;
}

/** Normalise a rendered AudioBuffer and encode it as 16-bit stereo WAV. */
export function audioBufferToWav(buffer: AudioBuffer): ArrayBuffer {
  const channels: Float32Array[] = [];
  const count = Math.min(2, Math.max(1, buffer.numberOfChannels));
  const frames = buffer.length;
  let peak = 0;
  for (let ch = 0; ch < count; ch += 1) {
    const data = buffer.getChannelData(ch);
    const copy = new Float32Array(data.length);
    copy.set(data);
    channels.push(copy);
    for (let i = 0; i < data.length; i += 1) {
      const a = Math.abs(data[i]);
      if (a > peak) peak = a;
    }
  }
  if (peak > 0.995) {
    const gain = 0.98 / peak;
    for (const ch of channels) {
      for (let i = 0; i < frames; i += 1) ch[i] *= gain;
    }
  }
  return encodeWav(channels, buffer.sampleRate);
}

function getOfflineCtor(): typeof OfflineAudioContext | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { OfflineAudioContext?: typeof OfflineAudioContext; webkitOfflineAudioContext?: typeof OfflineAudioContext };
  return w.OfflineAudioContext ?? w.webkitOfflineAudioContext ?? null;
}

/** Render a full mix or a stem offline into a WAV buffer. */
export async function renderOfflineWav(score: Score, options: OfflineRenderOptions): Promise<OfflineRenderResult> {
  const Ctor = getOfflineCtor();
  if (!Ctor) throw new Error('当前浏览器不支持 OfflineAudioContext 离线渲染');
  const bpm = clamp(options.bpm ?? score.bpm, 20, 400);
  const keyOffset = options.keyOffset ?? 0;
  const barLength = options.barLength ?? 1;
  const speed = barLength === 0.5 ? 0.5 : barLength === 2 ? 2 : 1;
  const secPerTick = 60 / (bpm * PPQ * speed);
  const comp = compileBand(score, { swing: options.swing, defaultPushScope: options.defaultPushScope });
  const totalTicks = comp.timeline.totalTicks;
  const sampleRate = options.sampleRate ?? 44100;
  const tailSec = 1.9;
  const durationSec = totalTicks * secPerTick + 0.08 + tailSec;
  const frames = Math.max(1, Math.ceil(durationSec * sampleRate));
  const ctx = new Ctor(2, frames, sampleRate);

  const effectiveMixer: MixerState = {} as MixerState;
  const audibleSet = options.tracks && options.tracks.length > 0 ? new Set(options.tracks) : null;
  for (const t of TRACK_IDS) {
    const m = options.mixer[t];
    effectiveMixer[t] = {
      ...m,
      mute: audibleSet ? !audibleSet.has(t) : m.mute,
      solo: audibleSet ? audibleSet.has(t) && !m.mute : m.solo,
    };
  }
  const graph = new AudioGraph(ctx, effectiveMixer, undefined, { simpleReverb: true });
  graph.applyMixer(effectiveMixer, 0);
  const synth = new SynthEngine(ctx, graph.master, { lite: true });

  for (const ev of comp.events) {
    if (audibleSet && !audibleSet.has(ev.track)) continue;
    // Respect mute/solo of the original mixer too (stems already filtered).
    if (!audibleSet) {
      const anySolo = TRACK_IDS.some((t) => options.mixer[t].solo);
      const m = options.mixer[ev.track];
      const audible = anySolo ? m.solo : !m.mute;
      if (!audible) continue;
    }
    const at = 0.08 + ev.tick * secPerTick;
    const dur = Math.max(0.035, ev.durationTicks * secPerTick);
    const def = resolveInstrument(options.mixer[ev.track].instrumentId);
    if (ev.track === 'drums') {
      if (!ev.drum) continue;
      const kit = def.kind === 'drums' ? def.synthPatch : 'kitPopRock';
      synth.playDrumKit(kit, ev.drum, at, dur, ev.velocity, def.trim);
    } else {
      if (ev.midi === null) continue;
      const inst = def.kind === 'melodic' ? def : (getInstrument('acoustic-grand-piano') ?? def);
      const midi = clamp(Math.round(ev.midi + keyOffset), 0, 127);
      synth.playInstrument(inst, { midi }, at, dur, ev.velocity);
    }
  }

  const rendered = await ctx.startRendering();
  const wav = audioBufferToWav(rendered);
  return { wav, durationSec: rendered.duration, sampleRate, frames: rendered.length };
}

/** WAV Blob helper for browser download. */
export function wavBlob(wav: ArrayBuffer): Blob {
  return new Blob([wav], { type: 'audio/wav' });
}
