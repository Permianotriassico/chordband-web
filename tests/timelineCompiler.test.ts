import { describe, expect, it } from 'vitest';
import type { Bar, Score, TimeSignature } from '../src/core/types';
import {
  compileTimeline,
  eighthSwingRatio,
  findEventAtTick,
  findPlaybackBarAtTick,
  pushOffsetTicks,
  ticksToSeconds,
} from '../src/core/timelineCompiler';

function scoreOf(rows: string[][], extra: Partial<Score> = {}): Score {
  const bars: Bar[] = rows.map((cells, i) => ({ id: `b${i + 1}`, cells }));
  return {
    version: 1,
    title: 'Test',
    composer: 'Test',
    key: { tonic: 0, mode: 'major' },
    bpm: 120,
    styleId: 'medium-swing',
    timeSig: '4/4',
    bars,
    formNote: '',
    ...extra,
  };
}

function barsOf(bars: Bar[], extra: Partial<Score> = {}): Score {
  return {
    version: 1,
    title: 'Test',
    composer: 'Test',
    key: { tonic: 0, mode: 'major' },
    bpm: 120,
    styleId: 'medium-swing',
    timeSig: '4/4',
    bars,
    formNote: '',
    ...extra,
  };
}

describe('push tick math — straight & swing', () => {
  it('maps swing values smoothly (0 → straight 0.5, 67 → triplet 0.6675, 75 → 0.6875)', () => {
    expect(eighthSwingRatio(0)).toBe(0.5);
    expect(eighthSwingRatio(67)).toBeCloseTo(0.6675, 6);
    expect(eighthSwingRatio(75)).toBe(0.6875);
    expect(eighthSwingRatio(999)).toBe(0.6875);
    expect(eighthSwingRatio(-5)).toBe(0.5);
  });

  it('4/4 — ^ is one swung 8th before the beat, ^^ is one 16th (120) regardless of swing', () => {
    expect(pushOffsetTicks('4/4', 0, 0)).toBe(0);
    expect(pushOffsetTicks('4/4', 1, 0)).toBe(240);
    expect(pushOffsetTicks('4/4', 1, 67)).toBe(320);
    expect(pushOffsetTicks('4/4', 1, 75)).toBe(330);
    expect(pushOffsetTicks('4/4', 2, 0)).toBe(120);
    expect(pushOffsetTicks('4/4', 2, 67)).toBe(120);
    expect(pushOffsetTicks('4/4', 2, 75)).toBe(120);
  });

  it('3/4 — same quarter-note beat math as 4/4', () => {
    expect(pushOffsetTicks('3/4', 1, 0)).toBe(240);
    expect(pushOffsetTicks('3/4', 1, 67)).toBe(320);
    expect(pushOffsetTicks('3/4', 2, 0)).toBe(120);
    expect(pushOffsetTicks('3/4', 2, 67)).toBe(120);
  });

  it('12/8 — dotted-quarter beat (720): ^ lands on the last triplet 8th (240), ^^ is 120', () => {
    expect(pushOffsetTicks('12/8', 1, 0)).toBe(240);
    expect(pushOffsetTicks('12/8', 1, 67)).toBe(240);
    expect(pushOffsetTicks('12/8', 2, 0)).toBe(120);
    expect(pushOffsetTicks('12/8', 2, 67)).toBe(120);
  });

  it('6/8 — compound beat behaves like 12/8', () => {
    expect(pushOffsetTicks('6/8', 1, 0)).toBe(240);
    expect(pushOffsetTicks('6/8', 1, 67)).toBe(240);
    expect(pushOffsetTicks('6/8', 2, 0)).toBe(120);
  });
});

describe('timelineCompiler — empty-slot sustain & timing', () => {
  it('empty slots extend the previous chord to the bar end (4/4)', () => {
    const tl = compileTimeline(scoreOf([['G', '', 'D/G', '']]));
    expect(tl.events).toHaveLength(2);
    expect(tl.events[0]).toMatchObject({ kind: 'chord', startTick: 0, endTick: 960, nominalTick: 0, pushTicks: 0 });
    expect(tl.events[0].chord?.canonical).toBe('G');
    expect(tl.events[1]).toMatchObject({ startTick: 960, endTick: 1920, nominalTick: 960 });
    expect(tl.events[1].chord?.canonical).toBe('D/G');
    expect(tl.events[1].chord?.bass).toBe(7);
    expect(tl.totalTicks).toBe(1920);
    expect(tl.playbackBars).toHaveLength(1);
    expect(tl.playbackBars[0]).toMatchObject({ startTick: 0, endTick: 1920, ticks: 1920, writtenIndex: 0 });
  });

  it('C on beat 1 with three empty cells lasts four beats; four filled cells change every beat', () => {
    const sustained = compileTimeline(scoreOf([['C', '', '', '']]));
    expect(sustained.events).toHaveLength(1);
    expect(sustained.events[0]).toMatchObject({ startTick: 0, endTick: 1920 });

    const everyBeat = compileTimeline(scoreOf([['C', 'Am', 'F', 'G']]));
    expect(everyBeat.events.map((e) => [e.startTick, e.endTick])).toEqual([
      [0, 480], [480, 960], [960, 1440], [1440, 1920],
    ]);
  });

  it('an empty first slot lets the previous bar’s chord ring into the new bar', () => {
    const tl = compileTimeline(scoreOf([['C', '', '', ''], ['', '', 'F', '']]));
    expect(tl.events).toHaveLength(2);
    expect(tl.events[0]).toMatchObject({ writtenBarIndex: 0, startTick: 0, endTick: 2880 });
    expect(tl.events[1]).toMatchObject({ writtenBarIndex: 1, startTick: 2880, endTick: 3840 });
  });

  it('adapts to 3/4 (3 slots, 1440 ticks)', () => {
    const tl = compileTimeline(scoreOf([['G', '', 'D']], { timeSig: '3/4' }));
    expect(tl.events).toHaveLength(2);
    expect(tl.events[0]).toMatchObject({ slotTicks: 480, barTicks: 1440, startTick: 0, endTick: 960 });
    expect(tl.events[1]).toMatchObject({ startTick: 960, endTick: 1440 });
    expect(tl.totalTicks).toBe(1440);
  });

  it('adapts to 2/4, 5/4, 6/8 and 12/8', () => {
    const two = compileTimeline(scoreOf([['C', 'G']], { timeSig: '2/4' }));
    expect(two.events.map((e) => [e.startTick, e.endTick])).toEqual([[0, 480], [480, 960]]);

    const five = compileTimeline(scoreOf([['C', '', '', '', 'G']], { timeSig: '5/4' }));
    expect(five.events.map((e) => [e.startTick, e.endTick])).toEqual([[0, 1920], [1920, 2400]]);
    expect(five.totalTicks).toBe(2400);

    const six = compileTimeline(scoreOf([['C', 'G']], { timeSig: '6/8' }));
    expect(six.events.map((e) => [e.startTick, e.endTick])).toEqual([[0, 720], [720, 1440]]);
    expect(six.events[0]).toMatchObject({ slotTicks: 720, barTicks: 1440 });
    expect(six.totalTicks).toBe(1440);

    const twelve = compileTimeline(scoreOf([['G', '', 'D', '']], { timeSig: '12/8' }));
    expect(twelve.events.map((e) => [e.startTick, e.endTick])).toEqual([[0, 1440], [1440, 2880]]);
    expect(twelve.events[0]).toMatchObject({ slotTicks: 720, barTicks: 2880 });
    expect(twelve.totalTicks).toBe(2880);
  });

  it('supports a per-bar meter override', () => {
    const bars: Bar[] = [
      { id: 'a', cells: ['C', '', '', ''] },
      { id: 'b', cells: ['G', '', ''], timeSig: '3/4' },
      { id: 'c', cells: ['F', '', 'G', ''], timeSig: '12/8' },
    ];
    const tl = compileTimeline(barsOf(bars));
    expect(tl.playbackBars.map((b) => [b.timeSig, b.ticks])).toEqual([['4/4', 1920], ['3/4', 1440], ['12/8', 2880]]);
    expect(tl.playbackBars.map((b) => b.startTick)).toEqual([0, 1920, 3360]);
    expect(tl.totalTicks).toBe(6240);
    expect(tl.events.map((e) => [e.chord?.canonical, e.startTick, e.endTick])).toEqual([
      ['C', 0, 1920], ['G', 1920, 3360], ['F', 3360, 4800], ['G', 4800, 6240],
    ]);
  });
});

describe('timelineCompiler — push placement (^ and ^^)', () => {
  it('4/4 straight: ^G on beat 3 starts at tick 720 (previous chord cut short to 1.5 beats)', () => {
    const tl = compileTimeline(scoreOf([['C', '', '^G', '']]), { swing: 0 });
    expect(tl.events[0]).toMatchObject({ startTick: 0, endTick: 720 });
    expect(tl.events[1]).toMatchObject({ nominalTick: 960, startTick: 720, pushTicks: 240, endTick: 1920 });
  });

  it('4/4 swung (67): ^G starts at 640 — the last triplet eighth', () => {
    const tl = compileTimeline(scoreOf([['C', '', '^G', '']]), { swing: 67 });
    expect(tl.events[1]).toMatchObject({ nominalTick: 960, startTick: 640, pushTicks: 320 });
    expect(tl.events[0].endTick).toBe(640);
  });

  it('4/4 hard swing (75): ^G starts at 630', () => {
    const tl = compileTimeline(scoreOf([['C', '', '^G', '']]), { swing: 75 });
    expect(tl.events[1]).toMatchObject({ startTick: 630, pushTicks: 330 });
  });

  it('4/4: ^^G on beat 3 starts at tick 840 (previous chord lasts 1.75 beats)', () => {
    const tl = compileTimeline(scoreOf([['C', '', '^^G', '']]), { swing: 67 });
    expect(tl.events[1]).toMatchObject({ nominalTick: 960, startTick: 840, pushTicks: 120 });
    expect(tl.events[0].endTick).toBe(840);
  });

  it('3/4: ^ and ^^ push values match straight/swung rules', () => {
    const single = compileTimeline(scoreOf([['C', '^G', '']], { timeSig: '3/4' }), { swing: 0 });
    expect(single.events[1]).toMatchObject({ nominalTick: 480, startTick: 240, pushTicks: 240, endTick: 1440 });
    const swung = compileTimeline(scoreOf([['C', '^G', '']], { timeSig: '3/4' }), { swing: 67 });
    expect(swung.events[1]).toMatchObject({ nominalTick: 480, startTick: 160, pushTicks: 320 });
    const sixteenth = compileTimeline(scoreOf([['C', '^^G', '']], { timeSig: '3/4' }), { swing: 67 });
    expect(sixteenth.events[1]).toMatchObject({ nominalTick: 480, startTick: 360, pushTicks: 120 });
  });

  it('12/8: ^ lands one triplet 8th early (240) independent of the swing slider; ^^ is 120', () => {
    const straightish = compileTimeline(scoreOf([['C', '', '^G', '']], { timeSig: '12/8' }), { swing: 0 });
    expect(straightish.events[1]).toMatchObject({ nominalTick: 1440, startTick: 1200, pushTicks: 240, endTick: 2880 });
    expect(straightish.events[0].endTick).toBe(1200);

    const swung = compileTimeline(scoreOf([['C', '', '^G', '']], { timeSig: '12/8' }), { swing: 67 });
    expect(swung.events[1]).toMatchObject({ startTick: 1200, pushTicks: 240 });

    const dbl = compileTimeline(scoreOf([['C', '', '^^G', '']], { timeSig: '12/8' }), { swing: 67 });
    expect(dbl.events[1]).toMatchObject({ nominalTick: 1440, startTick: 1320, pushTicks: 120 });
  });

  it('6/8: ^ on the second slot starts at 480 instead of 720', () => {
    const tl = compileTimeline(scoreOf([['C', '^G']], { timeSig: '6/8' }));
    expect(tl.events[1]).toMatchObject({ nominalTick: 720, startTick: 480, pushTicks: 240, endTick: 1440 });
  });

  it('a push at the start of a bar reaches back into the previous bar', () => {
    const tl = compileTimeline(scoreOf([['C', '', '', ''], ['^G', '', '', '']]), { swing: 0 });
    expect(tl.events[0]).toMatchObject({ startTick: 0, endTick: 1680 });
    expect(tl.events[1]).toMatchObject({ writtenBarIndex: 1, nominalTick: 1920, startTick: 1680, pushTicks: 240, endTick: 3840 });
  });

  it('clamps a very first push at tick 0 without negative timestamps', () => {
    const tl = compileTimeline(scoreOf([['^C', 'G', '', '']]), { swing: 67 });
    expect(tl.events[0]).toMatchObject({ nominalTick: 0, startTick: 0, pushTicks: 0, endTick: 480 });
    expect(tl.events[1]).toMatchObject({ nominalTick: 480, startTick: 480, pushTicks: 0, endTick: 1920 });
    for (const ev of tl.events) {
      expect(ev.startTick).toBeGreaterThanOrEqual(0);
      expect(ev.endTick).toBeGreaterThan(ev.startTick);
    }
  });

  it('supports consecutive pushes in the same bar without overlap', () => {
    const tl = compileTimeline(scoreOf([['^C', '^D', '^E', '^F']]), { swing: 67 });
    expect(tl.events.map((e) => e.startTick)).toEqual([0, 160, 640, 1120]);
    for (let i = 0; i < tl.events.length - 1; i += 1) {
      expect(tl.events[i].endTick).toBe(tl.events[i + 1].startTick);
    }
    expect(tl.events[3].endTick).toBe(1920);
  });
});

describe('timelineCompiler — rest / shot / hold', () => {
  it('rest (.) silences the band from its slot; later chords resume', () => {
    const tl = compileTimeline(scoreOf([['C', '.', '', 'G']]));
    expect(tl.events.map((e) => [e.kind, e.chord?.canonical ?? null, e.startTick, e.endTick])).toEqual([
      ['chord', 'C', 0, 480],
      ['rest', null, 480, 1440],
      ['chord', 'G', 1440, 1920],
    ]);
  });

  it('N.C. is a full-band rest entry', () => {
    const tl = compileTimeline(scoreOf([['C', 'N.C.', '', 'Dm7']]));
    expect(tl.events[1]).toMatchObject({ kind: 'rest', chord: null, startTick: 480, endTick: 1440 });
    expect(tl.events[2].chord?.canonical).toBe('Dm7');
  });

  it('C. turns a chord cell into a rest', () => {
    const tl = compileTimeline(scoreOf([['C.', 'G']]));
    expect(tl.events[0]).toMatchObject({ kind: 'rest', chord: null, startTick: 0, endTick: 480 });
    expect(tl.events[1]).toMatchObject({ kind: 'chord', startTick: 480 });
  });

  it('shot (..) and hold (...) are distinct event kinds that keep their chord', () => {
    const tl = compileTimeline(scoreOf([['C', '', 'G7..', 'Em...']]));
    expect(tl.events.map((e) => [e.kind, e.chord?.canonical ?? null, e.startTick, e.endTick])).toEqual([
      ['chord', 'C', 0, 960],
      ['shot', 'G7..', 960, 1440],
      ['hold', 'Em...', 1440, 1920],
    ]);
  });

  it('shots and holds can be pushed like ordinary chords', () => {
    const tl = compileTimeline(scoreOf([['C', '', '^G7..', 'Em...']]), { swing: 0 });
    expect(tl.events[1]).toMatchObject({ kind: 'shot', startTick: 720, endTick: 1440, pushTicks: 240 });
    expect(tl.events[2]).toMatchObject({ kind: 'hold', startTick: 1440, endTick: 1920, pushTicks: 0 });
  });
});

describe('timelineCompiler — % bar repeat & repeat endings', () => {
  it('% repeats the whole previous bar', () => {
    const tl = compileTimeline(scoreOf([
      ['C', '', 'Am7', ''],
      ['%', '', '', ''],
      ['%', '', '', ''],
    ]));
    expect(tl.events.map((e) => [e.chord?.canonical, e.startTick, e.endTick])).toEqual([
      ['C', 0, 960], ['Am7', 960, 1920],
      ['C', 1920, 2880], ['Am7', 2880, 3840],
      ['C', 3840, 4800], ['Am7', 4800, 5760],
    ]);
    expect(tl.writtenTicks).toBe(5760);
    expect(tl.expandedTicks).toBe(5760);
  });

  it('% in a later slot copies that slot of the previous bar', () => {
    const tl = compileTimeline(scoreOf([['C', 'F', 'G', ''], ['Am', '%', '%', '']]));
    expect(tl.events.map((e) => [e.chord?.canonical, e.startTick, e.endTick])).toEqual([
      ['C', 0, 480], ['F', 480, 960], ['G', 960, 1920],
      ['Am', 1920, 2400], ['F', 2400, 2880], ['G', 2880, 3840],
    ]);
  });

  it('% in the very first bar is ignored with a warning', () => {
    const tl = compileTimeline(scoreOf([['%', '', '', ''], ['C', '', '', '']]));
    expect(tl.events.map((e) => e.chord?.canonical)).toEqual(['C']);
    expect(tl.warnings.join()).toContain('没有可重复');
  });

  it('simple repeat plays twice', () => {
    const bars: Bar[] = [
      { id: 'a', cells: ['C', '', '', ''], repeatStart: true },
      { id: 'b', cells: ['G', '', '', ''], repeatEnd: true },
      { id: 'c', cells: ['F', '', '', ''] },
    ];
    const tl = compileTimeline(barsOf(bars));
    expect(tl.playbackBars.map((b) => b.writtenIndex)).toEqual([0, 1, 0, 1, 2]);
    expect(tl.events.map((e) => e.chord?.canonical)).toEqual(['C', 'G', 'C', 'G', 'F']);
    expect(tl.totalTicks).toBe(5 * 1920);
  });

  it('first and second endings: |: A | B | 1. C :| 2. D | E → A B C A B D E', () => {
    const bars: Bar[] = [
      { id: 'a', cells: ['C', '', '', ''], repeatStart: true },
      { id: 'b', cells: ['Am', '', '', ''] },
      { id: 'c', cells: ['F', '', '', ''], ending: 1, repeatEnd: true },
      { id: 'd', cells: ['G', '', '', ''], ending: 2 },
      { id: 'e', cells: ['C', '', '', ''] },
    ];
    const tl = compileTimeline(barsOf(bars));
    expect(tl.playbackBars.map((b) => b.writtenIndex)).toEqual([0, 1, 2, 0, 1, 3, 4]);
    expect(tl.playbackBars.map((b) => b.pass)).toEqual([1, 1, 1, 2, 2, 2, 2]);
    expect(tl.events.map((e) => e.chord?.canonical)).toEqual(['C', 'Am', 'F', 'C', 'Am', 'G', 'C']);
    expect(tl.events.map((e) => e.writtenBarIndex)).toEqual([0, 1, 2, 0, 1, 3, 4]);
    expect(tl.totalTicks).toBe(7 * 1920);
  });

  it('repeatEnd without repeatStart repeats from the beginning', () => {
    const bars: Bar[] = [
      { id: 'a', cells: ['C', '', '', ''], repeatEnd: true },
      { id: 'b', cells: ['G', '', '', ''] },
    ];
    const tl = compileTimeline(barsOf(bars));
    expect(tl.playbackBars.map((b) => b.writtenIndex)).toEqual([0, 0, 1]);
  });

  it('handles two sequential repeats independently', () => {
    const bars: Bar[] = [
      { id: 'a', cells: ['C', '', '', ''], repeatStart: true },
      { id: 'b', cells: ['D', '', '', ''], repeatEnd: true },
      { id: 'c', cells: ['E', '', '', ''], repeatStart: true },
      { id: 'd', cells: ['F', '', '', ''], repeatEnd: true },
    ];
    const tl = compileTimeline(barsOf(bars));
    expect(tl.playbackBars.map((b) => b.writtenIndex)).toEqual([0, 1, 0, 1, 2, 3, 2, 3]);
    expect(tl.events.map((e) => e.chord?.canonical)).toEqual(['C', 'D', 'C', 'D', 'E', 'F', 'E', 'F']);
  });

  it('copies pushed chords from a % bar (anticipation survives)', () => {
    const tl = compileTimeline(scoreOf([['C', '', '^G', ''], ['%', '', '', '']]), { swing: 0 });
    expect(tl.events.map((e) => [e.chord?.canonical, e.startTick, e.endTick])).toEqual([
      ['C', 0, 720], ['^G', 720, 1920], ['C', 1920, 2640], ['^G', 2640, 3840],
    ]);
  });
});

describe('timelineCompiler — robustness, perf and helpers', () => {
  it('turns invalid cells into a warning + blank slot without throwing', () => {
    const tl = compileTimeline(scoreOf([['C', 'H7xyz', '', 'G']]));
    expect(tl.events.map((e) => e.chord?.canonical)).toEqual(['C', 'G']);
    expect(tl.events[1]).toMatchObject({ startTick: 1440, endTick: 1920 });
    expect(tl.warnings).toHaveLength(1);
    expect(tl.warnings[0]).toContain('H7xyz');
    expect(tl.warnings[0]).toContain('第 1 小节');
  });

  it('keeps non-default push tracks optional via per-slot scope', () => {
    const bars: Bar[] = [
      { id: 'a', cells: ['C', '^G', '', ''], scopes: [undefined, 'harmony', undefined, undefined] },
    ];
    const tl = compileTimeline(barsOf(bars), { defaultPushScope: 'all' });
    expect(tl.events[0].pushScope).toBe('all');
    expect(tl.events[1].pushScope).toBe('harmony');
    const tl2 = compileTimeline(barsOf(bars), { defaultPushScope: 'rhythm' });
    expect(tl2.events[0].pushScope).toBe('rhythm');
    expect(tl2.events[1].pushScope).toBe('harmony');
  });

  it('does not mutate the input score', () => {
    const score = scoreOf([['C', '^G', '', ''], ['%', '', '', '']]);
    const snapshot = JSON.stringify(score);
    compileTimeline(score, { swing: 67 });
    expect(JSON.stringify(score)).toBe(snapshot);
  });

  it('event invariants hold for a dense 12/8 score with pushes, rests and shots', () => {
    const rows = [
      ['^C', '^^G7..', '.', 'Am...'],
      ['%', '', 'N.C.', '^^Fmaj7'],
      ['Dm7', '^G7b9', 'C.', '^Em7b5'],
    ];
    for (const swing of [0, 50, 67, 75]) {
      const tl = compileTimeline(scoreOf(rows, { timeSig: '12/8' }), { swing });
      let prevEnd = 0;
      let prevStart = -1;
      for (const ev of tl.events) {
        expect(Number.isFinite(ev.startTick)).toBe(true);
        expect(Number.isFinite(ev.endTick)).toBe(true);
        expect(Number.isFinite(ev.nominalTick)).toBe(true);
        expect(Number.isFinite(ev.pushTicks)).toBe(true);
        expect(ev.startTick).toBeGreaterThanOrEqual(0);
        expect(ev.nominalTick - ev.startTick).toBe(ev.pushTicks);
        expect(ev.startTick).toBeGreaterThan(prevStart);
        expect(ev.startTick).toBeGreaterThanOrEqual(prevEnd - 1e-9);
        expect(ev.endTick).toBeGreaterThanOrEqual(ev.startTick);
        expect(ev.endTick).toBeLessThanOrEqual(tl.totalTicks);
        for (const n of [ev.startTick, ev.endTick, ev.nominalTick, ev.pushTicks]) {
          expect(Number.isInteger(n)).toBe(true);
        }
        prevEnd = ev.endTick;
        prevStart = ev.startTick;
      }
      expect(tl.warnings).toEqual([]);
    }
  });

  it('findEventAtTick / findPlaybackBarAtTick locate gaps and events', () => {
    const bars: Bar[] = [
      { id: 'a', cells: ['', '', '', ''] },
      { id: 'b', cells: ['C', 'G', '', ''] },
    ];
    const tl = compileTimeline(barsOf(bars));
    expect(findEventAtTick(tl, 0)).toBeNull();
    expect(findEventAtTick(tl, 1919)).toBeNull();
    expect(findEventAtTick(tl, 1920)?.chord?.canonical).toBe('C');
    expect(findEventAtTick(tl, 2879)?.chord?.canonical).toBe('G');
    expect(findEventAtTick(tl, 3840)).toBeNull();
    expect(findPlaybackBarAtTick(tl, 100)?.writtenIndex).toBe(0);
    expect(findPlaybackBarAtTick(tl, 1920)?.writtenIndex).toBe(1);
    expect(findPlaybackBarAtTick(tl, 999999)?.writtenIndex).toBe(1);
  });

  it('converts ticks to seconds at 120 BPM', () => {
    expect(ticksToSeconds(960, 120)).toBe(1);
    expect(ticksToSeconds(1920, 60)).toBe(4);
    expect(ticksToSeconds(1920, 120)).toBe(2); // 1920 ticks = 4 quarters at 120 BPM = 2 s
  });

  it('compiles a 250-bar full-band score in < 50 ms with 1000 healthy events', () => {
    const pool = [
      ['C', 'Am7', 'Dm7', 'G7'],
      ['^Fmaj7', '^^Em7', 'Dm7', '^G7b9'],
      ['C/G', 'Am7/D', 'F#m7b5', 'B7b9'],
      ['C', '', 'Am', ''],
    ];
    const bars: Bar[] = Array.from({ length: 250 }, (_, i) => ({
      id: `b${i}`,
      cells: [...pool[i % pool.length]],
    }));
    const score = barsOf(bars);
    // Warm up JIT & parser cache, then measure a full fresh compile.
    const warm = compileTimeline(score, { swing: 67 });
    const started = performance.now();
    const tl = compileTimeline(score, { swing: 67 });
    const elapsed = performance.now() - started;

    expect(tl.playbackBars).toHaveLength(250);
    expect(tl.totalTicks).toBe(250 * 1920);
    expect(tl.events).toHaveLength(warm.events.length);
    const withChords = bars.reduce((n, b) => n + b.cells.filter((c) => c.trim()).length, 0);
    expect(tl.events).toHaveLength(withChords);
    expect(tl.warnings).toEqual([]);
    expect(elapsed).toBeLessThan(50);
    for (const ev of tl.events) {
      expect(Number.isFinite(ev.startTick)).toBe(true);
      expect(ev.startTick).toBeGreaterThanOrEqual(0);
      expect(ev.endTick).toBeGreaterThan(ev.startTick);
      expect(Number.isFinite(ev.pushTicks)).toBe(true);
      if (ev.chord) expect(ev.chord.canonical).not.toContain('undefined');
    }
    // Signals a complete single pass duration at 120 BPM: 250 bars × 2s = 500s.
    expect(ticksToSeconds(tl.totalTicks, 120, 480)).toBe(500);
  });

  it('scales to the 512-bar hard cap', () => {
    const bars: Bar[] = Array.from({ length: 512 }, (_, i) => ({ id: `b${i}`, cells: ['C', '', 'G', ''] }));
    const tl = compileTimeline(barsOf(bars));
    expect(tl.playbackBars).toHaveLength(512);
    expect(tl.events).toHaveLength(1024);
    expect(tl.totalTicks).toBe(512 * 1920);
  });

  it('type-level: TimeSignature check helper accepts all six meters', () => {
    const sigs: TimeSignature[] = ['4/4', '3/4', '2/4', '6/8', '12/8', '5/4'];
    for (const sig of sigs) {
      const tl = compileTimeline(scoreOf([['C']], { timeSig: sig }));
      expect(tl.totalTicks).toBeGreaterThan(0);
    }
  });
});
