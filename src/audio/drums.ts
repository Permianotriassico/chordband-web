/**
 * Drum voice vocabulary shared by the style engine, synth renderer and MIDI exporter.
 * Each voice maps to a General MIDI percussion key when exported as SMF.
 */
export type DrumVoice =
  | 'kick'
  | 'kickSoft'
  | 'snare'
  | 'rim'
  | 'sideStick'
  | 'clap'
  | 'closedHat'
  | 'openHat'
  | 'pedalHat'
  | 'ride'
  | 'rideBell'
  | 'crash'
  | 'shaker'
  | 'congaHi'
  | 'congaMid'
  | 'congaLo'
  | 'cowbell'
  | 'clave'
  | 'tambourine'
  | 'tomHi'
  | 'tomMid'
  | 'tomLo'
  | 'brush';

export const DRUM_VOICES: readonly DrumVoice[] = [
  'kick', 'kickSoft', 'snare', 'rim', 'sideStick', 'clap', 'closedHat', 'openHat', 'pedalHat',
  'ride', 'rideBell', 'crash', 'shaker', 'congaHi', 'congaMid', 'congaLo', 'cowbell', 'clave',
  'tambourine', 'tomHi', 'tomMid', 'tomLo', 'brush',
];

/** General MIDI percussion key numbers (channel 10). */
export const DRUM_GM_NOTE: Record<DrumVoice, number> = {
  kick: 36,
  kickSoft: 36,
  snare: 38,
  rim: 37,
  sideStick: 37,
  clap: 39,
  closedHat: 42,
  openHat: 46,
  pedalHat: 44,
  ride: 51,
  rideBell: 53,
  crash: 49,
  shaker: 82,
  congaHi: 63,
  congaMid: 62,
  congaLo: 64,
  cowbell: 56,
  clave: 75,
  tambourine: 54,
  tomHi: 50,
  tomMid: 47,
  tomLo: 45,
  brush: 39,
};

/** Human-readable labels (used in tests/docs). */
export const DRUM_LABELS: Record<DrumVoice, string> = {
  kick: 'Kick',
  kickSoft: 'Soft Kick',
  snare: 'Snare',
  rim: 'Rimshot',
  sideStick: 'Side Stick',
  clap: 'Clap',
  closedHat: 'Closed Hat',
  openHat: 'Open Hat',
  pedalHat: 'Pedal Hat',
  ride: 'Ride',
  rideBell: 'Ride Bell',
  crash: 'Crash',
  shaker: 'Shaker',
  congaHi: 'Hi Conga',
  congaMid: 'Mid Conga',
  congaLo: 'Lo Conga',
  cowbell: 'Cowbell',
  clave: 'Clave',
  tambourine: 'Tambourine',
  tomHi: 'Hi Tom',
  tomMid: 'Mid Tom',
  tomLo: 'Lo Tom',
  brush: 'Brush Swish',
};
