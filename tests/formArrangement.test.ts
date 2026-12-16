import { describe, expect, it } from 'vitest';
import { analyzeFormArrangement, describeFormArrangement } from '../src/core/formArrangement';
import { compileTimeline } from '../src/core/timelineCompiler';
import { createBar, createEmptyScore } from '../src/core/scoreUtils';
import { PPQ, type Score } from '../src/core/types';
import { compileBand } from '../src/styles/engine';
import { createStarterScore, createDefaultMixer } from '../src/store/useAppStore';
import { getDemoSong } from '../src/songs';

function makeScore(
  formNote: string,
  bars: Array<{ cells: string[]; section?: string; repeatStart?: boolean; repeatEnd?: boolean }>,
  styleId = 'pop-rock',
): Score {
  const score = createEmptyScore(0, {
    title: 'Form Test', composer: 'ChordBand Web', key: { tonic: 0, mode: 'major' }, bpm: 120,
    styleId, timeSig: '4/4', formNote,
  });
  score.bars = bars.map((spec) => {
    const bar = createBar(spec.cells);
    if (spec.section) bar.section = spec.section;
    if (spec.repeatStart) bar.repeatStart = true;
    if (spec.repeatEnd) bar.repeatEnd = true;
    return bar;
  });
  return score;
}

/** Two-bar A section + two-bar B section, written once. */
function abScore(formNote: string): Score {
  return makeScore(formNote, [
    { cells: ['C', '', '', ''], section: 'A' },
    { cells: ['Am7', '', '', ''] },
    { cells: ['F', '', '', ''], section: 'B' },
    { cells: ['G7', '', '', ''] },
  ]);
}

const BAR = 4 * PPQ;

describe('form-note arrangement (A-A-B-A etc.)', () => {
  it('plays A → A → B → A when only one A section and one B section are written', () => {
    const score = abScore('A-A-B-A');
    const info = analyzeFormArrangement(score);
    expect(info.applied).toBe(true);
    expect(info.reason).toBe('');
    expect(info.script).toBe('A-A-B-A');
    expect(info.tokens).toEqual(['A', 'A', 'B', 'A']);
    expect(info.writtenBars).toBe(4);
    expect(info.performedBars).toBe(8);
    expect(info.sourceOrder).toEqual([0, 1, 0, 1, 2, 3, 0, 1]);
    expect(info.effectiveScore.bars).toHaveLength(8);
    // Original score is never mutated.
    expect(score.bars).toHaveLength(4);
    expect(score.formNote).toBe('A-A-B-A');

    const timeline = compileTimeline(score);
    expect(timeline.playbackBars).toHaveLength(8);
    expect(timeline.totalTicks).toBe(8 * BAR);
    expect(timeline.form.applied).toBe(true);
    expect(timeline.form.tokens).toEqual(['A', 'A', 'B', 'A']);
    expect(timeline.form.writtenBars).toBe(4);
    expect(timeline.form.performedBars).toBe(8);
    // Playhead highlights the original written bar, not a phantom bar index.
    expect(timeline.playbackBars.map((pb) => pb.writtenIndex)).toEqual([0, 1, 0, 1, 2, 3, 0, 1]);
    expect(timeline.playbackBars.map((pb) => pb.playbackIndex)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    // Section labels live on the first bar of each block; repeated passes keep them at their starts.
    expect(timeline.playbackBars.map((pb) => pb.section)).toEqual(['A', undefined, 'A', undefined, 'B', undefined, 'A', undefined]);
    // Events keep original written bar indices and repeat the right chords.
    expect(timeline.events).toHaveLength(8);
    expect(timeline.events.map((e) => e.writtenBarIndex)).toEqual([0, 1, 0, 1, 2, 3, 0, 1]);
    expect(timeline.events.map((e) => e.playbackBarIndex)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(timeline.events[4].chord?.canonical).toBe('F'); // B section
    expect(timeline.events[6].chord?.canonical).toBe('C'); // final A section
    expect(timeline.events[7].chord?.canonical).toBe('Am7');
    expect(timeline.events[6].startTick).toBe(6 * BAR);
    expect(timeline.events[6].endTick).toBe(7 * BAR);
    expect(timeline.events[7].endTick).toBe(8 * BAR);
  });

  it('makes the style engine (and therefore realtime, MIDI and WAV) follow the form', () => {
    const single = compileBand(abScore(''), { swing: 0 });
    const aaba = compileBand(abScore('A-A-B-A'), { swing: 0 });
    expect(single.timeline.playbackBars).toHaveLength(4);
    expect(aaba.timeline.playbackBars).toHaveLength(8);
    expect(aaba.timeline.totalTicks).toBe(single.timeline.totalTicks * 2);
    expect(aaba.stats.bars).toBe(8);
    // No events may sit beyond the 8-bar performance horizon.
    for (const ev of aaba.events) expect(ev.tick).toBeLessThan(8 * BAR);
    // Every track has events for the repeated A at playback bars 2 and 6.
    for (const track of ['comping', 'pad', 'bass', 'drums'] as const) {
      expect(aaba.events.some((e) => e.track === track && e.playbackBarIndex === 6), track).toBe(true);
    }
    // Repeated A bars are generated identically to the first A bars (deterministic arrangement).
    const compFor = (comp: ReturnType<typeof compileBand>, pb: number) =>
      comp.events.filter((e) => e.track === 'comping' && e.playbackBarIndex === pb).map((e) => e.tick - pb * BAR);
    expect(compFor(aaba, 0)).toEqual(compFor(aaba, 2));
    expect(compFor(aaba, 2)).toEqual(compFor(aaba, 6));
    expect(compFor(aaba, 1)).toEqual(compFor(aaba, 7));
    // B section at playback bar 4 resolves to original written bar 2.
    const bComp = aaba.events.filter((e) => e.track === 'comping' && e.playbackBarIndex === 4);
    expect(bComp.length).toBeGreaterThan(0);
    for (const ev of bComp) expect(ev.writtenBarIndex).toBe(2);
    // AABA = 3 × A + 1 × B, so comping events for the A section repeat identically.
    const comp = aaba.events.filter((e) => e.track === 'comping');
    const aCount = comp.filter((e) => e.playbackBarIndex === 0 || e.playbackBarIndex === 2 || e.playbackBarIndex === 6).length;
    expect(aCount).toBe(compFor(aaba, 0).length * 3);
    expect(comp.length).toBeGreaterThan(single.events.filter((e) => e.track === 'comping').length);
  });

  it('accepts compact letter scripts such as aaba / AABA without separators', () => {
    for (const form of ['AABA', 'aaba', 'Aaba']) {
      const score = abScore(form);
      const info = analyzeFormArrangement(score);
      expect(info.applied, form).toBe(true);
      expect(info.tokens, form).toEqual(['A', 'A', 'B', 'A']);
      expect(info.script, form).toBe('A-A-B-A');
      expect(info.sourceOrder, form).toEqual([0, 1, 0, 1, 2, 3, 0, 1]);
      expect(compileTimeline(score).playbackBars, form).toHaveLength(8);
    }
    // Compact splitting must not break a real longer section name like "Verse" or "in".
    const verse = makeScore('Verse-Bridge-Verse', [
      { cells: ['C', '', '', ''], section: 'Verse' },
      { cells: ['Am7', '', '', ''] },
      { cells: ['F', '', '', ''], section: 'Bridge' },
      { cells: ['G7', '', '', ''] },
    ]);
    const vInfo = analyzeFormArrangement(verse);
    expect(vInfo.applied).toBe(true);
    expect(vInfo.tokens).toEqual(['Verse', 'Bridge', 'Verse']);
    expect(vInfo.performedBars).toBe(6);
    expect(vInfo.sourceOrder).toEqual([0, 1, 2, 3, 0, 1]);
    // "AB" with only sections A and B still splits into A, B.
    const ab = analyzeFormArrangement(abScore('AB'));
    expect(ab.applied).toBe(true);
    expect(ab.tokens).toEqual(['A', 'B']);
    expect(ab.performedBars).toBe(4);
  });

  it('supports repeat counts, parentheses annotations, spaces, case-insensitive names and intro → in', () => {
    const score = makeScore(' intro-A×2-B(solo)-a*2 ', [
      { cells: ['C', '', '', ''], section: 'in' },
      { cells: ['Dm7', '', '', ''], section: 'A' },
      { cells: ['G7', '', '', ''], section: 'B' },
    ]);
    const info = analyzeFormArrangement(score);
    expect(info.applied).toBe(true);
    expect(info.reason).toBe('');
    expect(info.tokens).toEqual(['in', 'A', 'A', 'B', 'A', 'A']);
    expect(info.sourceOrder).toEqual([0, 1, 1, 2, 1, 1]);
    expect(info.performedBars).toBe(6);
    expect(describeFormArrangement({ ...info })).toContain('曲式生效');
    const timeline = compileTimeline(score);
    expect(timeline.playbackBars).toHaveLength(6);
    expect(timeline.playbackBars.map((pb) => pb.section)).toEqual(['in', 'A', 'A', 'B', 'A', 'A']);
    expect(timeline.form.script).toBe('in-A×2-B-A×2');
  });

  it('keeps bars before the first section marker once as a lead-in', () => {
    const score = makeScore('A-B-A', [
      { cells: ['C', '', '', ''] },
      { cells: ['F', '', '', ''], section: 'A' },
      { cells: ['G7', '', '', ''], section: 'B' },
    ]);
    const info = analyzeFormArrangement(score);
    expect(info.applied).toBe(true);
    expect(info.sourceOrder).toEqual([0, 1, 2, 1]);
    expect(info.tokens).toEqual(['A', 'B', 'A']);
    expect(compileTimeline(score).playbackBars.map((pb) => pb.writtenIndex)).toEqual([0, 1, 2, 1]);
  });

  it('resolves repeat signs inside each section pass and reports the real performed bar count', () => {
    const score = makeScore('A-B', [
      { cells: ['C', '', '', ''], section: 'A', repeatStart: true },
      { cells: ['Am7', '', '', ''], repeatEnd: true },
      { cells: ['F', '', '', ''], section: 'B' },
      { cells: ['G7', '', '', ''] },
    ]);
    const info = analyzeFormArrangement(score);
    expect(info.applied).toBe(true);
    expect(info.performedBars).toBe(4); // before repeat expansion
    const timeline = compileTimeline(score);
    expect(timeline.form.applied).toBe(true);
    expect(timeline.form.performedBars).toBe(6); // A(×2 repeats = 4 bars) + B(2 bars)
    expect(timeline.playbackBars.map((pb) => pb.writtenIndex)).toEqual([0, 1, 0, 1, 2, 3]);
    expect(timeline.events.map((e) => e.chord?.canonical)).toEqual(['C', 'Am7', 'C', 'Am7', 'F', 'G7']);
  });
});

describe('form notes that are only descriptive fall back to written order', () => {
  const cases: Array<[string, Score, string]> = [
    ['empty note', abScore(''), 'empty'],
    ['missing section C(solo)', abScore('intro-A-A-B-A-B-C(solo)-A-B'), 'unknown-section'],
    ['unknown token', abScore('A-X-B'), 'unknown-section'],
    ['prose note', abScore('Through-composed · 200 bars'), 'unknown-section'],
    ['repeat count out of range', abScore('A×99-B'), 'invalid-syntax'],
    ['no sections at all', makeScore('A-A', [{ cells: ['C', '', '', ''] }, { cells: ['G7', '', '', ''] }]), 'no-sections'],
    ['duplicate section names', makeScore('A-B-A', [
      { cells: ['C', '', '', ''], section: 'A' }, { cells: ['F', '', '', ''], section: 'B' }, { cells: ['G7', '', '', ''], section: 'A' },
    ]), 'duplicate-sections'],
  ];

  for (const [label, score, expectedReason] of cases) {
    it(`${label} → no expansion, reason=${expectedReason}`, () => {
      const info = analyzeFormArrangement(score);
      expect(info.applied).toBe(false);
      expect(info.reason).toBe(expectedReason);
      expect(info.performedBars).toBe(score.bars.length);
      expect(info.effectiveScore.bars).toHaveLength(score.bars.length);
      const timeline = compileTimeline(score);
      expect(timeline.form.applied).toBe(false);
      expect(timeline.form.reason).toBe(expectedReason);
      expect(timeline.playbackBars).toHaveLength(score.bars.length);
      expect(timeline.playbackBars.map((pb) => pb.writtenIndex)).toEqual(score.bars.map((_, i) => i));
      expect(describeFormArrangement(timeline.form)).not.toContain('曲式生效');
    });
  }

  it('explains missing section tokens to the user', () => {
    const timeline = compileTimeline(abScore('A-A-B-A'));
    expect(timeline.form.applied).toBe(true);
    const missing = compileTimeline(abScore('A-C-A')).form;
    expect(missing.missingToken).toBe('C');
    expect(describeFormArrangement(missing)).toContain('找不到段落「C」');
  });
});

describe('built-in charts and form notes', () => {
  it('expands the starter blues A-A-B-A-C-D-A-B to 64 performance bars mapped onto 32 written bars', () => {
    const starter = createStarterScore();
    const info = analyzeFormArrangement(starter);
    expect(info.applied).toBe(true);
    expect(info.tokens).toEqual(['A', 'A', 'B', 'A', 'C', 'D', 'A', 'B']);
    expect(info.performedBars).toBe(64);
    expect(info.writtenBars).toBe(32);
    const timeline = compileTimeline(starter);
    expect(timeline.playbackBars).toHaveLength(64);
    expect(timeline.form.performedBars).toBe(64);
    // A(0-7), A(0-7), B(8-15), A(0-7), C(16-23), D(24-31), A(0-7), B(8-15)
    expect(timeline.playbackBars[0].writtenIndex).toBe(0);
    expect(timeline.playbackBars[8].writtenIndex).toBe(0);   // A (2nd pass)
    expect(timeline.playbackBars[16].writtenIndex).toBe(8);  // B (1st)
    expect(timeline.playbackBars[24].writtenIndex).toBe(0);  // A (3rd)
    expect(timeline.playbackBars[32].writtenIndex).toBe(16); // C
    expect(timeline.playbackBars[40].writtenIndex).toBe(24); // D
    expect(timeline.playbackBars[48].writtenIndex).toBe(0);  // A (4th)
    expect(timeline.playbackBars[63].writtenIndex).toBe(15); // end of B
    // Playhead highlight indices always stay within the written 32 bars.
    expect(Math.max(...timeline.playbackBars.map((pb) => pb.writtenIndex))).toBeLessThan(32);
  });

  it('keeps the 200-bar stress template at 200 bars (prose form note + duplicated block labels do not expand)', () => {
    const stress = getDemoSong('stress-200')!.score;
    const info = analyzeFormArrangement(stress);
    expect(info.applied).toBe(false);
    expect(['duplicate-sections', 'unknown-section', 'invalid-syntax']).toContain(info.reason);
    const timeline = compileTimeline(stress);
    expect(timeline.form.applied).toBe(false);
    expect(timeline.playbackBars).toHaveLength(200);
    const comp = compileBand(stress, { swing: 0 });
    expect(comp.stats.bars).toBe(200);
  });

  it('keeps Rain Letter at its 16 written bars and expands AABA demos to 28 or 32 bars', () => {
    const rain = getDemoSong('jpop-power-ballad')!.score;
    const rainInfo = analyzeFormArrangement(rain);
    expect(rainInfo.applied).toBe(true);
    expect(rainInfo.tokens).toEqual(['in', 'A', 'B']);
    expect(rainInfo.performedBars).toBe(16);
    expect(compileTimeline(rain).playbackBars).toHaveLength(16);

    const blues = getDemoSong('blues-in-bb')!.score;
    const bluesInfo = analyzeFormArrangement(blues);
    expect(bluesInfo.applied).toBe(true);
    expect(bluesInfo.tokens).toEqual(['A', 'A', 'B', 'A']);
    expect(bluesInfo.performedBars).toBe(8 + 8 + 4 + 8);

    const iiVI = getDemoSong('ii-v-i-etude')!.score;
    expect(analyzeFormArrangement(iiVI).performedBars).toBe(32);

    const folk = getDemoSong('folk-ballad')!.score;
    const folkInfo = analyzeFormArrangement(folk);
    expect(folkInfo.applied).toBe(true);
    expect(folkInfo.tokens).toEqual(['A', 'A']);
    expect(folkInfo.performedBars).toBe(16);
  });

  it('default mixer metadata is unaffected and the starter still builds a full band for its expanded form', () => {
    const starter = createStarterScore();
    const mixer = createDefaultMixer(starter.styleId);
    expect(mixer.bass.instrumentId).toBe('upright-pizz');
    const comp = compileBand(starter, { swing: 0 });
    expect(comp.timeline.totalTicks).toBe(64 * BAR);
    expect(comp.events.length).toBeGreaterThan(1000);
    expect(comp.events.every((e) => e.playbackBarIndex >= 0 && e.playbackBarIndex < 64)).toBe(true);
    expect(comp.events.every((e) => e.writtenBarIndex >= 0 && e.writtenBarIndex < 32)).toBe(true);
  });
});
