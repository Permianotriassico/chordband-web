/**
 * Rhythmic blueprints for the 32 accompaniment styles.
 *
 * Simple meters use a 16-step grid (sixteenth notes over four beats).
 * Compound meters use a 12-step grid (eighth notes over four dotted-quarter beats).
 * Step lengths are expressed on the same grid (`len: 2` = one eighth in simple time).
 */
import type { StyleId } from './catalog';
import type { VoicingStyle } from './voicings';
import type { DrumVoice } from '../audio/drums';

export type CompMode = 'all' | 'arp';
export type BassNote = 'root' | 'fifth' | 'octave' | 'octaveUp' | 'third' | 'seventh';

export interface CompHit {
  step: number;
  len?: number;
  vel?: number;
  mode?: CompMode;
}
export interface BassHit {
  step: number;
  len?: number;
  vel?: number;
  note?: BassNote;
}
export interface DrumHit {
  step: number;
  drum: DrumVoice;
  len?: number;
  vel?: number;
}
export type PadHit = CompHit;

export interface BarPatterns {
  comp: CompHit[];
  bass: BassHit[];
  drums: DrumHit[];
  pad?: PadHit[];
}

export interface StyleBlueprint {
  compVoicing: VoicingStyle;
  padVoicing: VoicingStyle;
  bassMode: 'walking' | 'pattern';
  /** Absolute MIDI note of C in the bass register (36 = C2). */
  bassOctave: number;
  padMode: 'sustain' | 'pattern';
  simple: BarPatterns;
  compound?: BarPatterns;
}

const c = (step: number, len = 1, vel = 0.75, mode: CompMode = 'all'): CompHit => ({ step, len, vel, mode });
const b = (step: number, len = 1, vel = 0.82, note: BassNote = 'root'): BassHit => ({ step, len, vel, note });
const d = (step: number, drum: DrumVoice, vel = 0.78, len = 0.6): DrumHit => ({ step, drum, vel, len });
const arp = (steps: number[], len = 1, vel = 0.58): CompHit[] => steps.map((s, i) => c(s, len, vel + (i % 2 === 0 ? 0.04 : 0), 'arp'));

/** Four-beat ride pattern used by several jazz styles. */
const RIDE_8 = [0, 2, 4, 6, 8, 10, 12, 14].map((s) => d(s, 'ride', s % 4 === 0 ? 0.64 : 0.54));
const HAT_8 = [0, 2, 4, 6, 8, 10, 12, 14].map((s) => d(s, 'closedHat', s % 4 === 0 ? 0.46 : 0.38));

export const STYLE_BLUEPRINTS: Record<StyleId, StyleBlueprint> = {
  // 鈹€鈹€ Jazz 鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€
  'medium-swing': {
    compVoicing: 'jazzRootless', padVoicing: 'jazzShell', bassMode: 'walking', bassOctave: 36, padMode: 'sustain',
    simple: {
      comp: [c(0, 3, 0.72), c(6, 2, 0.62), c(11, 2, 0.58), c(14, 1, 0.5)],
      bass: [b(0, 3), b(8, 3)],
      drums: [...RIDE_8, d(4, 'pedalHat', 0.5), d(12, 'pedalHat', 0.52), d(0, 'kickSoft', 0.52), d(4, 'brush', 0.42), d(12, 'brush', 0.46)],
    },
  },
  'up-tempo-swing': {
    compVoicing: 'jazzRootless', padVoicing: 'organ', bassMode: 'walking', bassOctave: 36, padMode: 'sustain',
    simple: {
      comp: [c(0, 2, 0.78), c(3, 1, 0.56), c(6, 2, 0.7), c(9, 1, 0.58), c(12, 2, 0.68), c(14, 1, 0.52)],
      bass: [b(0, 3), b(8, 3)],
      drums: [...RIDE_8.map((h) => ({ ...h, vel: (h.vel ?? 0.5) + 0.06 })), d(0, 'kickSoft', 0.62), d(4, 'pedalHat', 0.55), d(12, 'pedalHat', 0.58), d(4, 'snare', 0.36), d(12, 'snare', 0.42), d(8, 'kickSoft', 0.4)],
    },
  },
  'slow-jazz-ballad': {
    compVoicing: 'jazzRootless', padVoicing: 'stringPad', bassMode: 'walking', bassOctave: 36, padMode: 'sustain',
    simple: {
      comp: [c(0, 5, 0.6), c(6, 4, 0.5), c(12, 3, 0.5)],
      bass: [b(0, 4), b(8, 4)],
      drums: [d(0, 'rideBell', 0.42, 2), d(4, 'brush', 0.4, 1), d(8, 'kickSoft', 0.42), d(12, 'brush', 0.46, 1), d(14, 'closedHat', 0.24)],
    },
  },
  'bossa-nova': {
    compVoicing: 'jazzRootless', padVoicing: 'guitarStrum', bassMode: 'pattern', bassOctave: 36, padMode: 'pattern',
    simple: {
      comp: [c(0, 2, 0.74), c(3, 1, 0.55), c(6, 2, 0.66), c(10, 1, 0.55), c(12, 2, 0.6), c(14, 1, 0.5)],
      bass: [b(0, 3, 0.8, 'root'), b(6, 2, 0.7, 'fifth'), b(8, 2, 0.76, 'root'), b(12, 2, 0.68, 'fifth'), b(14, 1, 0.55, 'octave')],
      drums: [d(0, 'kickSoft', 0.6), d(4, 'kickSoft', 0.5), d(8, 'kickSoft', 0.55), d(12, 'kickSoft', 0.5), d(0, 'clave', 0.46), d(6, 'clave', 0.46), d(12, 'clave', 0.46), ...Array.from({ length: 16 }, (_, i) => d(i, 'shaker', i % 4 === 0 ? 0.38 : 0.27, 0.4))],
      pad: [c(0, 2, 0.54), c(2, 1, 0.42), c(5, 1, 0.46), c(8, 2, 0.52), c(11, 1, 0.44), c(13, 1, 0.46), c(15, 1, 0.4)],
    },
  },
  'jazz-waltz': {
    compVoicing: 'jazzRootless', padVoicing: 'jazzShell', bassMode: 'walking', bassOctave: 36, padMode: 'sustain',
    simple: {
      comp: [c(0, 2, 0.68), c(4, 1, 0.55), c(8, 2, 0.6)],
      bass: [b(0, 3), b(4, 3), b(8, 3)],
      drums: [d(0, 'ride', 0.58), d(2, 'ride', 0.45), d(4, 'ride', 0.52), d(6, 'ride', 0.45), d(8, 'ride', 0.54), d(10, 'ride', 0.46), d(4, 'pedalHat', 0.5), d(8, 'pedalHat', 0.52), d(0, 'kickSoft', 0.5), d(4, 'brush', 0.38)],
    },
  },
  'gypsy-jazz': {
    compVoicing: 'guitarStrum', padVoicing: 'guitarStrum', bassMode: 'walking', bassOctave: 36, padMode: 'sustain',
    simple: {
      comp: [c(0, 1, 0.78), c(2, 1, 0.62), c(4, 1, 0.8), c(6, 1, 0.62), c(8, 1, 0.78), c(10, 1, 0.62), c(12, 1, 0.8), c(14, 1, 0.64)],
      bass: [b(0, 3), b(8, 3)],
      drums: [d(0, 'kickSoft', 0.5), d(4, 'brush', 0.58, 1), d(12, 'brush', 0.64, 1), d(4, 'pedalHat', 0.52), d(12, 'pedalHat', 0.54), d(8, 'closedHat', 0.32)],
    },
  },
  'jazz-funk-fusion': {
    compVoicing: 'funkDyad', padVoicing: 'clavinet', bassMode: 'pattern', bassOctave: 36, padMode: 'pattern',
    simple: {
      comp: [c(0, 1, 0.8), c(2, 1, 0.55), c(3, 1, 0.62), c(6, 1, 0.72), c(8, 1, 0.78), c(10, 1, 0.55), c(11, 1, 0.64), c(14, 1, 0.66)],
      bass: [b(0, 1.5, 0.85, 'root'), b(3, 1, 0.65, 'fifth'), b(6, 1, 0.72, 'octave'), b(8, 1, 0.8, 'root'), b(10, 1, 0.62, 'octave'), b(11, 1, 0.6, 'fifth'), b(14, 1, 0.66, 'octaveUp')],
      drums: [d(0, 'kick', 0.9), d(6, 'kick', 0.66), d(8, 'kick', 0.84), d(11, 'kick', 0.58), d(4, 'snare', 0.86), d(12, 'snare', 0.9), ...HAT_8, d(3, 'closedHat', 0.3), d(7, 'closedHat', 0.3), d(11, 'closedHat', 0.32), d(15, 'closedHat', 0.3), d(14, 'openHat', 0.46)],
      pad: [c(0, 1, 0.55), c(3, 1, 0.45), c(6, 1, 0.5), c(10, 1, 0.45), c(13, 1, 0.5)],
    },
  },

  // 鈹€鈹€ Pop / City / J-Pop 鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€
  'pop-ballad': {
    compVoicing: 'popOpen', padVoicing: 'stringPad', bassMode: 'pattern', bassOctave: 36, padMode: 'sustain',
    simple: {
      comp: arp([0, 1, 2, 3, 4, 6, 8, 10, 12, 14], 1.3, 0.56),
      bass: [b(0, 4, 0.78, 'root'), b(8, 3, 0.62, 'fifth'), b(12, 2, 0.64, 'root')],
      drums: [d(0, 'kick', 0.8, 1), d(8, 'kick', 0.64), d(14, 'kickSoft', 0.46), d(4, 'snare', 0.52, 1), d(12, 'snare', 0.68, 1), ...HAT_8.map((h) => ({ ...h, vel: (h.vel ?? 0.44) - 0.06 })), d(14, 'openHat', 0.38), d(0, 'crash', 0.42, 2)],
    },
  },
  'jpop-power-ballad': {
    compVoicing: 'popOpen', padVoicing: 'stringPad', bassMode: 'pattern', bassOctave: 36, padMode: 'sustain',
    simple: {
      comp: [c(0, 2, 0.88), c(3, 1, 0.6), c(4, 2, 0.78), c(6, 1, 0.56, 'arp'), c(8, 2, 0.85), c(10, 1, 0.64), c(11, 1, 0.58, 'arp'), c(12, 2, 0.82), c(14, 1, 0.68), c(15, 1, 0.55, 'arp')],
      bass: [b(0, 3, 0.86), b(4, 2, 0.7, 'fifth'), b(6, 2, 0.68, 'octave'), b(8, 3, 0.82), b(12, 2, 0.72, 'fifth'), b(14, 1, 0.66, 'octaveUp'), b(15, 1, 0.6, 'fifth')],
      drums: [d(0, 'kick', 0.92, 1), d(6, 'kick', 0.58), d(8, 'kick', 0.86, 1), d(10, 'kick', 0.62), d(4, 'snare', 0.78, 1), d(12, 'snare', 0.9, 1), d(14, 'tomLo', 0.52), d(15, 'tomMid', 0.56), ...HAT_8.map((h) => ({ ...h, vel: (h.vel ?? 0.44) - 0.02 })), d(14, 'openHat', 0.46), d(0, 'crash', 0.58, 2)],
    },
  },
  'city-pop': {
    compVoicing: 'funkDyad', padVoicing: 'popTriad', bassMode: 'pattern', bassOctave: 36, padMode: 'pattern',
    simple: {
      comp: [c(0, 1, 0.82), c(1, 1, 0.5), c(3, 1, 0.62), c(5, 1, 0.56), c(6, 1, 0.72), c(8, 1, 0.8), c(10, 1, 0.6), c(11, 1, 0.66), c(13, 1, 0.55), c(14, 1, 0.7), c(15, 1, 0.5)],
      bass: [b(0, 1, 0.86), b(2, 1, 0.65, 'octaveUp'), b(4, 1, 0.72, 'fifth'), b(6, 1, 0.7, 'octave'), b(8, 1, 0.84), b(10, 1, 0.64, 'octaveUp'), b(12, 1, 0.72, 'fifth'), b(14, 1, 0.68, 'octave')],
      drums: [d(0, 'kick', 0.88), d(6, 'kick', 0.62), d(8, 'kick', 0.82), d(14, 'kick', 0.52), d(4, 'snare', 0.82), d(12, 'snare', 0.86), ...HAT_8.map((h) => ({ ...h, vel: (h.vel ?? 0.42) + 0.04 })), d(3, 'closedHat', 0.3), d(7, 'closedHat', 0.3), d(11, 'closedHat', 0.3), d(15, 'closedHat', 0.32), d(10, 'openHat', 0.46), d(0, 'crash', 0.42, 2)],
      pad: [c(0, 1.5, 0.58), c(3, 1, 0.5), c(6, 1, 0.54), c(10, 1, 0.5), c(13, 1, 0.54)],
    },
  },
  'acoustic-folk': {
    compVoicing: 'guitarStrum', padVoicing: 'guitarStrum', bassMode: 'pattern', bassOctave: 36, padMode: 'pattern',
    simple: {
      comp: [c(0, 3, 0.76), c(4, 2, 0.6), c(6, 2, 0.66), c(8, 2, 0.7), c(10, 2, 0.58), c(12, 2, 0.66), c(14, 2, 0.57)],
      bass: [b(0, 3, 0.78), b(4, 1.5, 0.64, 'fifth'), b(8, 3, 0.72), b(12, 1.5, 0.62, 'fifth'), b(14, 1.5, 0.55, 'octave')],
      drums: [d(0, 'kick', 0.7), d(8, 'kick', 0.58), d(4, 'snare', 0.48, 1), d(12, 'snare', 0.62, 1), ...RIDE_8.map((h) => ({ ...h, drum: 'shaker' as DrumVoice, vel: 0.36 })), d(4, 'tambourine', 0.42), d(12, 'tambourine', 0.46)],
      pad: [c(1, 1, 0.44, 'arp'), c(3, 1, 0.38, 'arp'), c(5, 1, 0.42, 'arp'), c(7, 1, 0.38, 'arp'), c(9, 1, 0.42, 'arp'), c(11, 1, 0.38, 'arp'), c(13, 1, 0.4, 'arp'), c(15, 1, 0.36, 'arp')],
    },
  },
  disco: {
    compVoicing: 'funkDyad', padVoicing: 'stringPad', bassMode: 'pattern', bassOctave: 36, padMode: 'pattern',
    simple: {
      comp: [c(0, 1.6, 0.7), c(2, 0.8, 0.62), c(4, 1.6, 0.55), c(6, 0.8, 0.68), c(8, 1.6, 0.7), c(10, 0.8, 0.62), c(12, 1.6, 0.55), c(14, 0.8, 0.7)],
      bass: [b(0, 0.9, 0.86), b(2, 0.9, 0.7, 'octaveUp'), b(4, 0.9, 0.72, 'fifth'), b(6, 0.9, 0.68, 'octaveUp'), b(8, 0.9, 0.84), b(10, 0.9, 0.7, 'octaveUp'), b(12, 0.9, 0.72, 'fifth'), b(14, 0.9, 0.68, 'octaveUp')],
      drums: [d(0, 'kick', 0.9), d(4, 'kick', 0.9), d(8, 'kick', 0.9), d(12, 'kick', 0.9), d(2, 'openHat', 0.6, 0.8), d(6, 'openHat', 0.62, 0.8), d(10, 'openHat', 0.6, 0.8), d(14, 'openHat', 0.64, 0.8), d(0, 'closedHat', 0.4), d(4, 'closedHat', 0.4), d(8, 'closedHat', 0.4), d(12, 'closedHat', 0.4), d(4, 'snare', 0.8), d(12, 'snare', 0.84), d(4, 'clap', 0.56), d(12, 'clap', 0.62)],
      pad: [c(2, 0.8, 0.55), c(6, 0.8, 0.55), c(10, 0.8, 0.55), c(14, 0.8, 0.58)],
    },
  },
  'indie-pop': {
    compVoicing: 'guitarStrum', padVoicing: 'synthStack', bassMode: 'pattern', bassOctave: 36, padMode: 'pattern',
    simple: {
      comp: [c(0, 1.6, 0.8), c(2, 1, 0.55), c(4, 1.4, 0.68), c(6, 1, 0.6), c(8, 1.6, 0.78), c(10, 1, 0.55), c(12, 1.4, 0.68), c(14, 1, 0.6)],
      bass: [b(0, 1.7, 0.82), b(2, 1, 0.6, 'fifth'), b(4, 1, 0.64, 'octave'), b(6, 1, 0.58, 'fifth'), b(8, 1.7, 0.8), b(10, 1, 0.6, 'octave'), b(12, 1, 0.66, 'fifth'), b(14, 1, 0.58, 'octave')],
      drums: [d(0, 'kick', 0.84), d(6, 'kick', 0.56), d(8, 'kick', 0.8), d(4, 'snare', 0.74, 1), d(12, 'snare', 0.82, 1), ...HAT_8, d(7, 'closedHat', 0.28), d(15, 'closedHat', 0.32), d(4, 'tambourine', 0.44), d(12, 'tambourine', 0.48), d(0, 'crash', 0.34, 2)],
      pad: [c(0, 3, 0.42), c(8, 3, 0.4)],
    },
  },

  // 鈹€鈹€ Rock 鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€
  'classic-rock': {
    compVoicing: 'powerChord', padVoicing: 'organ', bassMode: 'pattern', bassOctave: 36, padMode: 'pattern',
    simple: {
      comp: [c(0, 2, 0.86), c(2, 1, 0.65), c(4, 2, 0.82), c(6, 1, 0.65), c(8, 2, 0.86), c(10, 1, 0.65), c(12, 2, 0.82), c(14, 1, 0.68)],
      bass: [b(0, 1.8, 0.86), b(2, 1, 0.62), b(4, 1.8, 0.76, 'fifth'), b(6, 1, 0.62), b(8, 1.8, 0.86), b(10, 1, 0.65, 'octave'), b(12, 1.8, 0.78, 'fifth'), b(14, 1, 0.68, 'octave')],
      drums: [d(0, 'kick', 0.9), d(4, 'kick', 0.7), d(8, 'kick', 0.88), d(10, 'kick', 0.6), d(4, 'snare', 0.84, 1), d(12, 'snare', 0.9, 1), ...HAT_8.map((h) => ({ ...h, vel: 0.48 })), d(14, 'openHat', 0.44), d(0, 'crash', 0.52, 2)],
      pad: [c(0, 6, 0.42), c(8, 6, 0.42)],
    },
  },
  'pop-rock': {
    compVoicing: 'guitarStrum', padVoicing: 'popTriad', bassMode: 'pattern', bassOctave: 36, padMode: 'pattern',
    simple: {
      comp: [c(0, 2, 0.84), c(2, 1, 0.58), c(4, 1.6, 0.72), c(6, 1, 0.62), c(8, 2, 0.82), c(10, 1, 0.58), c(12, 1.6, 0.72), c(14, 1, 0.64)],
      bass: [b(0, 1.8, 0.86), b(4, 1.5, 0.72, 'fifth'), b(6, 1, 0.62), b(8, 1.8, 0.82), b(12, 1.5, 0.72, 'fifth'), b(14, 1, 0.65, 'octave')],
      drums: [d(0, 'kick', 0.9), d(6, 'kick', 0.64), d(8, 'kick', 0.86), d(4, 'snare', 0.84, 1), d(12, 'snare', 0.9, 1), ...HAT_8.map((h) => ({ ...h, vel: 0.46 })), d(14, 'openHat', 0.48), d(0, 'crash', 0.48, 2)],
      pad: [c(0, 2, 0.66), c(4, 2, 0.55), c(8, 2, 0.64), c(12, 2, 0.55)],
    },
  },
  'j-rock': {
    compVoicing: 'powerChord', padVoicing: 'stringPad', bassMode: 'pattern', bassOctave: 36, padMode: 'pattern',
    simple: {
      comp: [c(0, 1.2, 0.9), c(1, 0.8, 0.55), c(2, 0.9, 0.78), c(3, 0.8, 0.62), c(4, 1.2, 0.86), c(5, 0.8, 0.56), c(6, 0.9, 0.8), c(7, 0.8, 0.64), c(8, 1.2, 0.9), c(9, 0.8, 0.58), c(10, 0.9, 0.78), c(11, 0.8, 0.64), c(12, 1.2, 0.86), c(13, 0.8, 0.58), c(14, 0.9, 0.82), c(15, 0.8, 0.68)],
      bass: [b(0, 0.9, 0.9), b(1, 0.7, 0.55), b(2, 0.9, 0.68), b(4, 0.9, 0.8, 'fifth'), b(6, 0.9, 0.7, 'octave'), b(8, 0.9, 0.88), b(9, 0.7, 0.55), b(10, 0.9, 0.68), b(12, 0.9, 0.8, 'fifth'), b(14, 0.9, 0.72, 'octave'), b(15, 0.8, 0.62, 'fifth')],
      drums: [...Array.from({ length: 8 }, (_, i) => d(i * 2, 'kick', i % 2 === 0 ? 0.88 : 0.74)), d(1, 'kick', 0.52), d(9, 'kick', 0.5), d(4, 'snare', 0.9, 1), d(12, 'snare', 0.92, 1), ...HAT_8.map((h) => ({ ...h, vel: 0.44 })), d(14, 'openHat', 0.5, 0.8), d(0, 'crash', 0.58, 2), d(15, 'tomLo', 0.56)],
      pad: [c(0, 4, 0.45), c(4, 4, 0.4), c(8, 4, 0.45), c(12, 4, 0.4)],
    },
  },
  'rock-12-8': {
    compVoicing: 'powerChord', padVoicing: 'organ', bassMode: 'pattern', bassOctave: 36, padMode: 'pattern',
    simple: {
      comp: [c(0, 2, 0.84), c(3, 1, 0.64), c(6, 2, 0.78), c(8, 1, 0.6), c(11, 1, 0.66), c(14, 2, 0.76)],
      bass: [b(0, 2, 0.86), b(3, 1, 0.7, 'fifth'), b(6, 2, 0.8, 'root'), b(8, 1, 0.66, 'octave'), b(11, 1, 0.66, 'fifth'), b(14, 2, 0.72, 'octave')],
      drums: [d(0, 'kick', 0.88), d(6, 'kick', 0.72), d(8, 'kick', 0.66), d(4, 'snare', 0.76, 1), d(12, 'snare', 0.88, 1), ...HAT_8.map((h) => ({ ...h, vel: 0.4 })), d(0, 'crash', 0.44, 2)],
      pad: [c(0, 5, 0.4), c(8, 5, 0.4)],
    },
    compound: {
      comp: [c(0, 2, 0.86), c(3, 1, 0.66), c(6, 2, 0.8), c(9, 1, 0.66), c(10, 1, 0.62), c(11, 1, 0.68)],
      bass: [b(0, 2, 0.86), b(3, 1, 0.7, 'fifth'), b(6, 2, 0.82), b(9, 1, 0.72, 'fifth'), b(11, 1, 0.66, 'octave')],
      drums: [d(0, 'kick', 0.88), d(6, 'kick', 0.78), d(8, 'kickSoft', 0.5), d(3, 'snare', 0.78, 1), d(9, 'snare', 0.88, 1), ...Array.from({ length: 12 }, (_, i) => d(i, 'closedHat', i % 3 === 0 ? 0.42 : 0.34, 0.5)), d(0, 'crash', 0.44, 2)],
      pad: [c(0, 4, 0.42), c(6, 5, 0.42)],
    },
  },
  'blues-shuffle': {
    compVoicing: 'jazzShell', padVoicing: 'popTriad', bassMode: 'walking', bassOctave: 36, padMode: 'sustain',
    simple: {
      comp: [c(0, 2, 0.74), c(3, 1, 0.55), c(6, 2, 0.68), c(8, 2, 0.64), c(11, 1, 0.6), c(14, 1, 0.52)],
      bass: [b(0, 3), b(8, 3)],
      drums: [...RIDE_8.map((h) => ({ ...h, vel: 0.5 })), d(4, 'brush', 0.46, 1), d(12, 'brush', 0.5, 1), d(4, 'pedalHat', 0.48), d(12, 'pedalHat', 0.5), d(0, 'kickSoft', 0.5)],
    },
  },
  'hard-rock-metal': {
    compVoicing: 'powerChord', padVoicing: 'synthStack', bassMode: 'pattern', bassOctave: 36, padMode: 'pattern',
    simple: {
      comp: [c(0, 0.9, 0.92), c(1, 0.8, 0.65), c(2, 0.9, 0.84), c(3, 0.8, 0.65), c(4, 0.9, 0.9), c(5, 0.8, 0.65), c(6, 0.9, 0.84), c(7, 0.8, 0.68), c(8, 0.9, 0.92), c(9, 0.8, 0.65), c(10, 0.9, 0.84), c(11, 0.8, 0.68), c(12, 0.9, 0.9), c(13, 0.8, 0.68), c(14, 0.9, 0.85), c(15, 0.8, 0.7)],
      bass: [b(0, 0.9, 0.9), b(1, 0.7, 0.6), b(2, 0.9, 0.7), b(3, 0.8, 0.66, 'fifth'), b(4, 0.9, 0.86), b(5, 0.7, 0.6), b(6, 0.9, 0.68), b(7, 0.8, 0.64, 'octave'), b(8, 0.9, 0.9), b(9, 0.7, 0.6), b(10, 0.9, 0.7), b(11, 0.8, 0.66, 'fifth'), b(12, 0.9, 0.86), b(13, 0.7, 0.62), b(14, 0.9, 0.7, 'octave'), b(15, 0.8, 0.66, 'fifth')],
      drums: [d(0, 'kick', 0.94), d(1, 'kick', 0.6), d(2, 'kick', 0.76), d(4, 'kick', 0.9), d(6, 'kick', 0.72), d(8, 'kick', 0.94), d(9, 'kick', 0.6), d(10, 'kick', 0.76), d(12, 'kick', 0.9), d(14, 'kick', 0.74), d(4, 'snare', 0.92, 1), d(12, 'snare', 0.94, 1), ...HAT_8.map((h) => ({ ...h, vel: 0.4 })), d(0, 'crash', 0.6, 2), d(14, 'tomLo', 0.56), d(15, 'tomMid', 0.6)],
      pad: [c(0, 6, 0.32), c(8, 6, 0.32)],
    },
  },

  // 鈹€鈹€ Soul / Funk / Groove 鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€
  funk: {
    compVoicing: 'funkDyad', padVoicing: 'clavinet', bassMode: 'pattern', bassOctave: 36, padMode: 'pattern',
    simple: {
      comp: [c(0, 1, 0.78), c(1, 0.6, 0.5), c(2, 0.8, 0.62), c(3, 0.8, 0.7), c(5, 0.8, 0.55), c(6, 0.8, 0.62), c(7, 0.8, 0.66), c(8, 0.9, 0.78), c(9, 0.6, 0.5), c(10, 0.8, 0.62), c(11, 0.8, 0.7), c(13, 0.8, 0.55), c(14, 0.8, 0.62), c(15, 0.8, 0.68)],
      bass: [b(0, 1.4, 0.88), b(2, 0.8, 0.62, 'octaveUp'), b(3, 0.8, 0.65, 'fifth'), b(6, 0.9, 0.72, 'octave'), b(7, 0.7, 0.6, 'fifth'), b(8, 1.3, 0.84), b(10, 0.8, 0.64, 'octaveUp'), b(11, 0.8, 0.66, 'fifth'), b(13, 0.8, 0.7, 'octave'), b(15, 0.7, 0.62, 'fifth')],
      drums: [d(0, 'kick', 0.9), d(6, 'kick', 0.64), d(8, 'kick', 0.84), d(4, 'snare', 0.92, 1), d(12, 'snare', 0.94, 1), ...Array.from({ length: 16 }, (_, i) => d(i, 'closedHat', i % 4 === 0 ? 0.44 : i % 2 === 0 ? 0.36 : i % 4 === 3 ? 0.3 : 0.24, 0.4)), d(14, 'openHat', 0.5, 0.8), d(12, 'clap', 0.46)],
      pad: [c(0, 1, 0.58), c(3, 1, 0.55), c(6, 1, 0.58), c(10, 1, 0.55), c(13, 1, 0.6)],
    },
  },
  'glam-funk': {
    compVoicing: 'funkDyad', padVoicing: 'brassStab', bassMode: 'pattern', bassOctave: 36, padMode: 'pattern',
    simple: {
      comp: [c(0, 1, 0.84), c(2, 0.9, 0.65), c(3, 0.9, 0.72), c(6, 0.9, 0.68), c(8, 1, 0.84), c(10, 0.9, 0.66), c(11, 0.9, 0.74), c(14, 0.9, 0.68)],
      bass: [b(0, 1.4, 0.88), b(2, 0.9, 0.66, 'octave'), b(4, 0.9, 0.72, 'fifth'), b(6, 0.9, 0.7, 'octave'), b(8, 1.4, 0.86), b(10, 0.9, 0.68, 'octaveUp'), b(12, 0.9, 0.74, 'fifth'), b(14, 0.9, 0.7, 'octave')],
      drums: [d(0, 'kick', 0.9), d(6, 'kick', 0.64), d(8, 'kick', 0.84), d(4, 'snare', 0.9, 1), d(12, 'snare', 0.92, 1), ...HAT_8.map((h) => ({ ...h, vel: 0.46 })), d(14, 'openHat', 0.55, 0.8), d(4, 'clap', 0.42), d(5, 'cowbell', 0.46), d(13, 'cowbell', 0.5)],
      pad: [c(0, 1, 0.72), c(3, 1, 0.62), c(6, 1, 0.68), c(10, 1, 0.62), c(13, 1, 0.64)],
    },
  },
  'rnb-neo-soul': {
    compVoicing: 'popOpen', padVoicing: 'popTriad', bassMode: 'pattern', bassOctave: 36, padMode: 'pattern',
    simple: {
      comp: [c(0, 2, 0.74), c(3, 1, 0.52), c(6, 1, 0.62), c(10, 1, 0.58), c(12, 2, 0.66), c(14, 1, 0.52)],
      bass: [b(0, 2, 0.82), b(3, 1, 0.55, 'octaveUp'), b(6, 1, 0.65, 'fifth'), b(9, 1, 0.6, 'octave'), b(11, 1, 0.55, 'fifth'), b(12, 1.4, 0.74), b(14, 1, 0.58, 'third')],
      drums: [d(0, 'kick', 0.86), d(3, 'kick', 0.54), d(7, 'kick', 0.56), d(8, 'kick', 0.72), d(4, 'snare', 0.72, 1), d(12, 'snare', 0.8, 1), d(7, 'rim', 0.38), d(15, 'rim', 0.4), ...HAT_8.map((h) => ({ ...h, vel: 0.36 })), d(3, 'closedHat', 0.26), d(11, 'closedHat', 0.28), d(14, 'openHat', 0.38, 0.8)],
      pad: [c(0, 2, 0.52), c(6, 1, 0.46), c(10, 1, 0.45), c(14, 1, 0.44)],
    },
  },
  reggae: {
    compVoicing: 'funkDyad', padVoicing: 'organ', bassMode: 'pattern', bassOctave: 36, padMode: 'pattern',
    simple: {
      comp: [c(2, 0.8, 0.76), c(6, 0.8, 0.74), c(10, 0.8, 0.76), c(14, 0.8, 0.78)],
      bass: [b(0, 2, 0.88), b(3, 1, 0.65, 'fifth'), b(6, 1.3, 0.72, 'octave'), b(8, 1.6, 0.8), b(10, 1.2, 0.65, 'octave'), b(12, 1.2, 0.7, 'fifth'), b(14, 1.2, 0.66, 'octave')],
      drums: [d(8, 'kick', 0.9), d(8, 'snare', 0.82, 1), d(0, 'rim', 0.45), d(4, 'rim', 0.42), d(12, 'rim', 0.45), d(2, 'closedHat', 0.58), d(6, 'closedHat', 0.6), d(10, 'closedHat', 0.58), d(14, 'closedHat', 0.62), d(0, 'pedalHat', 0.42), d(4, 'pedalHat', 0.42), d(12, 'pedalHat', 0.42)],
      pad: [c(2, 0.8, 0.5), c(5, 0.8, 0.44), c(6, 0.8, 0.5), c(10, 0.8, 0.5), c(13, 0.8, 0.44), c(14, 0.8, 0.5)],
    },
  },
  'motown-soul': {
    compVoicing: 'popTriad', padVoicing: 'funkDyad', bassMode: 'pattern', bassOctave: 36, padMode: 'pattern',
    simple: {
      comp: [c(0, 1, 0.8), c(2, 1, 0.62), c(4, 1, 0.72), c(6, 1, 0.65), c(8, 1, 0.8), c(10, 1, 0.62), c(12, 1, 0.72), c(14, 1, 0.68)],
      bass: [b(0, 1.6, 0.86), b(2, 1, 0.62, 'fifth'), b(4, 1, 0.7, 'octave'), b(6, 1, 0.62, 'fifth'), b(8, 1.6, 0.84), b(10, 1, 0.64, 'fifth'), b(12, 1, 0.72, 'octave'), b(14, 1, 0.64, 'fifth')],
      drums: [d(0, 'kick', 0.88), d(4, 'kick', 0.62), d(8, 'kick', 0.84), d(4, 'snare', 0.88, 1), d(12, 'snare', 0.92, 1), ...HAT_8.map((h) => ({ ...h, vel: 0.38 })), ...HAT_8.map((h) => ({ ...h, drum: 'tambourine' as DrumVoice, vel: 0.42 }))],
      pad: [c(0, 2, 0.5), c(4, 2, 0.46), c(8, 2, 0.5), c(12, 2, 0.46)],
    },
  },

  // 鈹€鈹€ Latin / World 鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€
  'salsa-montuno': {
    compVoicing: 'popTriad', padVoicing: 'brassStab', bassMode: 'pattern', bassOctave: 36, padMode: 'pattern',
    simple: {
      comp: [c(0, 1, 0.78), c(2, 1, 0.6), c(3, 1, 0.68), c(4, 1, 0.6), c(6, 1, 0.76), c(8, 1, 0.78), c(10, 1, 0.6), c(11, 1, 0.68), c(12, 1, 0.6), c(14, 1, 0.76)],
      bass: [b(0, 1.5, 0.84), b(3, 1, 0.62, 'fifth'), b(6, 1, 0.7, 'octave'), b(8, 1.5, 0.78), b(10, 1, 0.62, 'fifth'), b(12, 1, 0.7, 'octave'), b(14, 1, 0.62, 'fifth')],
      drums: [d(0, 'clave', 0.5), d(6, 'clave', 0.5), d(12, 'clave', 0.5), d(2, 'congaHi', 0.6), d(5, 'congaHi', 0.52), d(8, 'congaHi', 0.6), d(11, 'congaHi', 0.52), d(14, 'congaHi', 0.58), d(4, 'congaLo', 0.62), d(12, 'congaLo', 0.64), ...HAT_8.map((h) => ({ ...h, drum: 'shaker' as DrumVoice, vel: 0.34 })), d(0, 'cowbell', 0.44), d(6, 'cowbell', 0.42), d(12, 'cowbell', 0.44)],
      pad: [c(0, 1, 0.68), c(3, 1, 0.6), c(6, 1, 0.7), c(8, 1, 0.65), c(11, 1, 0.6), c(14, 1, 0.68)],
    },
  },
  samba: {
    compVoicing: 'popOpen', padVoicing: 'jazzShell', bassMode: 'pattern', bassOctave: 36, padMode: 'pattern',
    simple: {
      comp: [c(0, 1, 0.72), c(1, 1, 0.5), c(2, 1, 0.62), c(4, 1, 0.68), c(5, 1, 0.5), c(6, 1, 0.62), c(8, 1, 0.72), c(9, 1, 0.5), c(10, 1, 0.62), c(12, 1, 0.68), c(13, 1, 0.5), c(14, 1, 0.62), c(15, 1, 0.5)],
      bass: [b(0, 1.5, 0.82), b(2, 1, 0.62, 'fifth'), b(4, 1.5, 0.68, 'octave'), b(6, 1, 0.62, 'fifth'), b(8, 1.5, 0.8), b(10, 1, 0.62, 'fifth'), b(12, 1.5, 0.68, 'octave'), b(14, 1, 0.6, 'fifth')],
      drums: [d(0, 'kickSoft', 0.68), d(4, 'kickSoft', 0.6), d(8, 'kickSoft', 0.66), d(12, 'kickSoft', 0.6), ...Array.from({ length: 16 }, (_, i) => d(i, 'shaker', i % 4 === 0 ? 0.46 : i % 2 === 0 ? 0.36 : 0.3, 0.4)), d(3, 'congaHi', 0.5), d(7, 'congaHi', 0.5), d(11, 'congaHi', 0.5), d(15, 'congaHi', 0.52), d(2, 'congaLo', 0.48), d(6, 'congaLo', 0.48), d(10, 'congaLo', 0.48), d(14, 'congaLo', 0.48), d(4, 'tambourine', 0.42), d(12, 'tambourine', 0.44)],
      pad: [c(0, 2, 0.5), c(3, 1, 0.44), c(6, 2, 0.48), c(10, 1, 0.44), c(12, 2, 0.46), c(14, 1, 0.42)],
    },
  },
  'afrobeat-calypso': {
    compVoicing: 'funkDyad', padVoicing: 'brassStab', bassMode: 'pattern', bassOctave: 36, padMode: 'pattern',
    simple: {
      comp: [c(0, 1, 0.8), c(2, 0.9, 0.62), c(3, 0.9, 0.68), c(5, 0.9, 0.58), c(6, 0.9, 0.66), c(8, 1, 0.78), c(9, 0.9, 0.58), c(10, 0.9, 0.66), c(11, 0.9, 0.64), c(13, 0.9, 0.58), c(14, 0.9, 0.68), c(15, 0.9, 0.6)],
      bass: [b(0, 1.6, 0.86), b(3, 1, 0.66, 'fifth'), b(4, 1, 0.62, 'octave'), b(6, 1.2, 0.7), b(8, 1.6, 0.82), b(10, 1, 0.64, 'fifth'), b(11, 1, 0.62, 'octave'), b(12, 1.2, 0.68), b(14, 1, 0.66, 'fifth')],
      drums: [d(0, 'kick', 0.82), d(4, 'kick', 0.62), d(8, 'kick', 0.78), d(10, 'kick', 0.52), d(12, 'kick', 0.64), d(2, 'congaHi', 0.58), d(6, 'congaHi', 0.56), d(10, 'congaHi', 0.58), d(14, 'congaHi', 0.6), d(3, 'congaLo', 0.54), d(7, 'congaLo', 0.54), d(11, 'congaLo', 0.54), d(15, 'congaLo', 0.56), d(0, 'cowbell', 0.46), d(3, 'cowbell', 0.44), d(6, 'cowbell', 0.46), d(8, 'cowbell', 0.44), d(11, 'cowbell', 0.46), d(14, 'cowbell', 0.46), ...HAT_8.map((h) => ({ ...h, drum: 'shaker' as DrumVoice, vel: 0.34 }))],
      pad: [c(0, 1, 0.66), c(2, 1, 0.58), c(5, 1, 0.62), c(8, 1, 0.64), c(10, 1, 0.58), c(13, 1, 0.62), c(14, 1, 0.5)],
    },
  },

  // 鈹€鈹€ Electronic 鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€鈹€
  house: {
    compVoicing: 'popTriad', padVoicing: 'synthStack', bassMode: 'pattern', bassOctave: 36, padMode: 'pattern',
    simple: {
      comp: [c(2, 0.8, 0.7), c(6, 0.8, 0.68), c(10, 0.8, 0.68), c(14, 0.8, 0.7)],
      bass: [b(0, 1, 0.84), b(2, 1, 0.68, 'octaveUp'), b(4, 1, 0.8), b(6, 1, 0.68, 'octaveUp'), b(8, 1, 0.84), b(10, 1, 0.68, 'octaveUp'), b(12, 1, 0.8), b(14, 1, 0.68, 'octaveUp')],
      drums: [d(0, 'kick', 0.92), d(4, 'kick', 0.92), d(8, 'kick', 0.92), d(12, 'kick', 0.92), d(2, 'openHat', 0.62, 0.8), d(6, 'openHat', 0.64, 0.8), d(10, 'openHat', 0.62, 0.8), d(14, 'openHat', 0.66, 0.8), d(0, 'closedHat', 0.36), d(4, 'closedHat', 0.36), d(8, 'closedHat', 0.36), d(12, 'closedHat', 0.36), d(4, 'clap', 0.7), d(12, 'clap', 0.72), ...HAT_8.map((h) => ({ ...h, drum: 'shaker' as DrumVoice, vel: 0.28 }))],
      pad: [c(0, 4, 0.45), c(6, 2, 0.4), c(8, 4, 0.45), c(14, 2, 0.4)],
    },
  },
  synthwave: {
    compVoicing: 'synthStack', padVoicing: 'stringPad', bassMode: 'pattern', bassOctave: 36, padMode: 'pattern',
    simple: {
      comp: arp([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], 0.9, 0.56),
      bass: [b(0, 0.9, 0.86), b(2, 0.9, 0.62), b(4, 0.9, 0.8), b(6, 0.9, 0.62), b(8, 0.9, 0.86), b(10, 0.9, 0.62), b(12, 0.9, 0.78, 'fifth'), b(14, 0.9, 0.68, 'octave')],
      drums: [d(0, 'kick', 0.92), d(4, 'kick', 0.84), d(8, 'kick', 0.92), d(12, 'kick', 0.84), d(4, 'snare', 0.86, 1), d(12, 'snare', 0.88, 1), ...HAT_8.map((h) => ({ ...h, vel: 0.4 })), d(14, 'openHat', 0.42, 0.8), d(0, 'crash', 0.42, 2)],
      pad: [c(0, 6, 0.52), c(8, 6, 0.52)],
    },
  },
  'lofi-hiphop': {
    compVoicing: 'popOpen', padVoicing: 'synthStack', bassMode: 'pattern', bassOctave: 36, padMode: 'pattern',
    simple: {
      comp: [c(0, 2, 0.74), c(3, 1, 0.52), c(6, 1, 0.62), c(10, 1, 0.56), c(12, 2, 0.66), c(14, 1, 0.5)],
      bass: [b(0, 2, 0.82), b(3, 1, 0.58, 'fifth'), b(6, 1.2, 0.62, 'octave'), b(8, 1.6, 0.78), b(11, 1, 0.58, 'fifth'), b(14, 1.2, 0.62, 'octave')],
      drums: [d(0, 'kick', 0.88), d(7, 'kick', 0.6), d(8, 'kick', 0.82), d(10, 'kick', 0.56), d(4, 'snare', 0.86, 1), d(12, 'snare', 0.9, 1), ...HAT_8.map((h) => ({ ...h, vel: 0.38 })), d(3, 'closedHat', 0.28), d(11, 'closedHat', 0.3), d(14, 'openHat', 0.4, 0.8), d(11, 'rim', 0.36)],
      pad: [c(0, 6, 0.42), c(8, 6, 0.42)],
    },
  },
  'future-bass': {
    compVoicing: 'synthStack', padVoicing: 'stringPad', bassMode: 'pattern', bassOctave: 36, padMode: 'pattern',
    simple: {
      comp: [c(0, 3, 0.8), c(4, 1, 0.58), c(6, 3, 0.72), c(10, 1, 0.58), c(12, 3, 0.76), c(14, 1, 0.55)],
      bass: [b(0, 1.8, 0.86), b(2, 1, 0.62, 'octaveUp'), b(4, 1, 0.68, 'fifth'), b(6, 1, 0.66, 'octave'), b(8, 1.8, 0.84), b(10, 1, 0.62, 'octaveUp'), b(12, 1, 0.68, 'fifth'), b(14, 1, 0.66, 'octave')],
      drums: [d(0, 'kick', 0.9), d(4, 'kick', 0.78), d(8, 'kick', 0.88), d(12, 'kick', 0.8), d(4, 'snare', 0.84, 1), d(12, 'snare', 0.88, 1), d(4, 'clap', 0.56), d(12, 'clap', 0.6), ...HAT_8.map((h) => ({ ...h, vel: 0.42 })), d(2, 'openHat', 0.4, 0.8), d(6, 'openHat', 0.4, 0.8), d(10, 'openHat', 0.4, 0.8), d(14, 'openHat', 0.42, 0.8)],
      pad: [c(0, 6, 0.42), c(8, 6, 0.42)],
    },
  },
  'drum-and-bass': {
    compVoicing: 'synthStack', padVoicing: 'stringPad', bassMode: 'pattern', bassOctave: 36, padMode: 'pattern',
    simple: {
      comp: arp([0, 2, 3, 5, 6, 8, 10, 11, 13, 14], 0.85, 0.6),
      bass: [b(0, 3, 0.84), b(4, 1, 0.62, 'octave'), b(6, 1.2, 0.66, 'fifth'), b(8, 3, 0.82), b(12, 1, 0.62, 'octave'), b(14, 1.2, 0.66, 'fifth')],
      drums: [d(0, 'kick', 0.94), d(2, 'kick', 0.66), d(8, 'kick', 0.9), d(10, 'kick', 0.6), d(4, 'snare', 0.94, 1), d(12, 'snare', 0.92, 1), d(5, 'snare', 0.32, 0.4), d(15, 'snare', 0.44, 0.4), ...Array.from({ length: 16 }, (_, i) => d(i, 'closedHat', i % 4 === 0 ? 0.4 : i % 2 === 0 ? 0.32 : 0.24, 0.35)), d(6, 'openHat', 0.46, 0.7), d(14, 'openHat', 0.46, 0.7), d(0, 'ride', 0.36), d(8, 'ride', 0.34)],
      pad: [c(0, 6, 0.4), c(8, 6, 0.4)],
    },
  },
};

export const STYLE_BLUEPRINT_COUNT = Object.keys(STYLE_BLUEPRINTS).length;

