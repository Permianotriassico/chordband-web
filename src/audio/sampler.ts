/**
 * Lazy Web SoundFont sample bank.
 *
 * Uses the open-source MusyngKite soundfont samples published as per-note MP3s
 * (midi-js-soundfonts), decoded with Web Audio and cached in IndexedDB. Samples
 * are requested on demand; until (or unless) a sample arrives, callers use the
 * always-available SynthEngine so playback is never silent and never blocks.
 */
import { getInstrument } from './instruments';

const REMOTE_BASE = 'https://gleitz.github.io/midi-js-soundfonts/MusyngKite';
const DB_NAME = 'chordband-web-samples';
const STORE = 'samples';
const DB_VERSION = 1;

const NOTE_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

export function sampleNoteName(midi: number): string {
  const m = Math.max(0, Math.min(127, Math.round(midi)));
  const pc = m % 12;
  const octave = Math.floor(m / 12) - 1;
  return `${NOTE_NAMES[pc]}${octave}`;
}

export function sampleUrl(sfInstrument: string, midi: number): string {
  return `${REMOTE_BASE}/${encodeURIComponent(sfInstrument)}-mp3/${sampleNoteName(midi)}.mp3`;
}

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet(key: string): Promise<ArrayBuffer | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result instanceof ArrayBuffer ? req.result : null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbPut(key: string, data: ArrayBuffer): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(data, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

interface CachedSample {
  buffer: AudioBuffer;
  /** MIDI note of the original sample (for nearest-sample pitch-shift fallback). */
  rootMidi: number;
  /** Loudness compensation so quiet SoundFont MP3s match the synth fallback level. */
  normGain: number;
}

/**
 * The open-source MusyngKite MP3s are mastered very quietly (acoustic piano
 * peaks around 0.03, vibraphone around 0.05). Playing them at the same gain as
 * our synth makes every sampled instrument collapse in volume as soon as the
 * first samples finish loading. Normalise each sample so its first second
 * reaches a healthy RMS while keeping headroom (peak ceiling 0.9).
 */
export function computeSampleNormalization(buffer: {
  sampleRate: number;
  numberOfChannels: number;
  length: number;
  getChannelData(channel: number): Float32Array;
}): number {
  const channels = Math.max(1, buffer.numberOfChannels || 1);
  const sr = buffer.sampleRate || 44100;
  const headFrames = Math.min(buffer.length, Math.max(1, Math.floor(sr * 1.0)));
  let peak = 0;
  let sumSq = 0;
  let count = 0;
  for (let ch = 0; ch < channels; ch += 1) {
    const data = buffer.getChannelData(ch);
    const n = Math.min(buffer.length, data.length);
    for (let i = 0; i < n; i += 1) {
      const v = data[i];
      if (!Number.isFinite(v)) continue;
      const a = Math.abs(v);
      if (a > peak) peak = a;
      if (i < headFrames) {
        sumSq += v * v;
        count += 1;
      }
    }
  }
  if (peak < 1e-5) return 1;
  const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
  const TARGET_RMS = 0.22;
  const PEAK_CEILING = 0.9;
  const rmsGain = rms > 1e-6 ? TARGET_RMS / rms : Infinity;
  const peakGain = PEAK_CEILING / peak;
  // Clamp to avoid boosting mp3 noise floor absurdly; samples needing > 40× are effectively silent files.
  return Math.max(0.25, Math.min(40, Math.min(rmsGain, peakGain)));
}

export class SampleBank {
  private readonly ctx: BaseAudioContext;
  private readonly cache = new Map<string, CachedSample>();
  private readonly pending = new Set<string>();
  private readonly failedInstruments = new Map<string, number>();
  private readonly instrumentFailures = new Set<string>();
  private readonly instrumentSampleNotes = new Map<string, number[]>();
  private readonly maxConcurrent = 6;
  private activeLoads = 0;
  private readonly queue: Array<{ key: string; sf: string; midi: number; resolve: (v: AudioBuffer | null) => void }> = [];

  constructor(ctx: BaseAudioContext) {
    this.ctx = ctx;
  }

  /** Number of decoded samples currently in memory. */
  get loadedCount(): number {
    return this.cache.size;
  }

  private isDisabled(sf: string): boolean {
    return this.instrumentFailures.has(sf);
  }

  /** Try to play a cached/loaded sample for this note. Returns false when the caller should synth instead. */
  playSample(sfInstrument: string, midi: number, startTime: number, durationSec: number, velocity: number, destination: AudioNode, level = 0.24): boolean {
    if (this.isDisabled(sfInstrument)) return false;
    const hit = this.findNearest(sfInstrument, midi);
    if (!hit) {
      this.request(sfInstrument, midi);
      return false;
    }
    const { buffer, rootMidi, normGain } = hit;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = Math.pow(2, (midi - rootMidi) / 12);
    const g = this.ctx.createGain();
    const t = Math.max(0, startTime);
    const dur = Math.max(0.04, durationSec);
    const peak = Math.max(0.0002, level * normGain * Math.max(0.05, Math.min(1, velocity)));
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.006);
    g.gain.setValueAtTime(peak, Math.max(t + 0.007, t + dur));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.1);
    src.connect(g);
    g.connect(destination);
    src.start(t);
    src.stop(t + dur + 0.14);
    return true;
  }

  private findNearest(sfInstrument: string, midi: number): CachedSample | null {
    let best: CachedSample | null = null;
    let bestDist = Infinity;
    for (const [key, sample] of this.cache) {
      if (!key.startsWith(`${sfInstrument}:`)) continue;
      const dist = Math.abs(sample.rootMidi - midi);
      // Only pitch-shift within 2 semitones to keep the timbre natural.
      if (dist <= 2 && dist < bestDist) {
        best = sample;
        bestDist = dist;
      }
    }
    return best;
  }

  request(sfInstrument: string, midi: number): void {
    if (this.isDisabled(sfInstrument)) return;
    const key = `${sfInstrument}:${midi}`;
    if (this.cache.has(key) || this.pending.has(key)) return;
    this.pending.add(key);
    this.enqueue({ key, sf: sfInstrument, midi, resolve: () => undefined });
  }

  /** Helper for the mixer: eagerly warm a handful of notes around the middle register. */
  warmupInstrument(instrumentId: string): void {
    const def = getInstrument(instrumentId);
    if (!def || def.engine !== 'soundfont' || def.kind !== 'melodic' || !def.sfInstrument || def.sampledDrums) return;
    const sf = def.sfInstrument;
    let notes = this.instrumentSampleNotes.get(sf);
    if (!notes) {
      notes = [48, 55, 60, 64, 67, 72];
      this.instrumentSampleNotes.set(sf, notes);
    }
    for (const n of notes) this.request(sf, n);
  }

  private enqueue(task: { key: string; sf: string; midi: number; resolve: (v: AudioBuffer | null) => void }): void {
    this.queue.push(task);
    this.drain();
  }

  private drain(): void {
    while (this.activeLoads < this.maxConcurrent && this.queue.length > 0) {
      const task = this.queue.shift()!;
      this.activeLoads += 1;
      void this.load(task.key, task.sf, task.midi).then((buf) => {
        task.resolve(buf);
      }).finally(() => {
        this.activeLoads -= 1;
        this.pending.delete(task.key);
        this.drain();
      });
    }
  }

  private async load(key: string, sf: string, midi: number): Promise<AudioBuffer | null> {
    try {
      let data = await idbGet(key);
      if (!data) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 7000);
        try {
          const res = await fetch(sampleUrl(sf, midi), { signal: controller.signal, mode: 'cors', cache: 'force-cache' });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          data = await res.arrayBuffer();
          void idbPut(key, data);
        } finally {
          clearTimeout(timer);
        }
      }
      const buffer = await this.decode(data);
      const normGain = computeSampleNormalization(buffer);
      const sample: CachedSample = { buffer, rootMidi: midi, normGain };
      this.cache.set(key, sample);
      return buffer;
    } catch {
      // Fallback path: after a few failures, stop requesting this instrument for the session.
      const count = (this.failedInstruments.get(sf) ?? 0) + 1;
      this.failedInstruments.set(sf, count);
      if (count >= 3) this.instrumentFailures.add(sf);
      return null;
    }
  }

  private decode(data: ArrayBuffer): Promise<AudioBuffer> {
    // decodeAudioData detaches the buffer in some browsers, so pass a copy.
    const copy = data.slice(0);
    return new Promise((resolve, reject) => {
      try {
        const p = this.ctx.decodeAudioData(copy, resolve, (err) => reject(err ?? new Error('decode failed')));
        if (p && typeof p.catch === 'function') p.catch(reject);
      } catch (e) {
        reject(e);
      }
    });
  }

  /** True when at least one sample for this instrument has been decoded. */
  hasInstrumentLoaded(instrumentId: string): boolean {
    const def = getInstrument(instrumentId);
    if (!def?.sfInstrument) return false;
    for (const key of this.cache.keys()) if (key.startsWith(`${def.sfInstrument}:`)) return true;
    return false;
  }
}

/** IDs that can actually use remote samples (melodic soundfont instruments). */
export function isSampleCapable(instrumentId: string): boolean {
  const def = getInstrument(instrumentId);
  return !!def && def.engine === 'soundfont' && def.kind === 'melodic' && !!def.sfInstrument && !def.sampledDrums;
}
