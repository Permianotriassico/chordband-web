/**
 * Transport facade consumed by the UI. Delegates to the Lookahead Web Audio
 * scheduler in `engine.ts` while keeping the original Phase 1 API stable.
 */
export {
  togglePlayback,
  startPlayback,
  stopPlayback,
  syncAudioSettings,
  preloadCurrentMixer,
  getSchedulerDebug,
} from './engine';
