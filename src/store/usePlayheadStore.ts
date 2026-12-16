import { create } from 'zustand';

export type PlaybackStatus = 'stopped' | 'playing';

export interface PlayheadState {
  status: PlaybackStatus;
  /** Absolute tick within the compiled timeline (after A-B loop wrapping). */
  tick: number;
  /** Written (score) bar index currently sounding — used for highlight + scroll. */
  writtenBarIndex: number;
  /** Slot index inside the written bar. */
  slotIndex: number;
  /** Playback (expanded) bar index. */
  playbackBarIndex: number;
  /** Completed loop cycles since play started. */
  cycle: number;
  setStatus: (status: PlaybackStatus) => void;
  setPlayhead: (p: Partial<Pick<PlayheadState, 'tick' | 'writtenBarIndex' | 'slotIndex' | 'playbackBarIndex' | 'cycle'>>) => void;
  reset: () => void;
}

/**
 * High-frequency transport store kept SEPARATE from the document store so
 * playhead movement never re-renders the editor tree. Only tiny leaf
 * components (play button, time readout, highlight controller) subscribe.
 */
export const usePlayheadStore = create<PlayheadState>((set) => ({
  status: 'stopped',
  tick: 0,
  writtenBarIndex: 0,
  slotIndex: 0,
  playbackBarIndex: 0,
  cycle: 0,
  setStatus: (status) => set({ status }),
  setPlayhead: (p) => set(p),
  reset: () => set({ status: 'stopped', tick: 0, writtenBarIndex: 0, slotIndex: 0, playbackBarIndex: 0, cycle: 0 }),
}));
