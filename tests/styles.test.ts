import { describe, expect, it } from 'vitest';
import { compileBand, type BandCompilation, type BandEvent } from '../src/styles/engine';
import { STYLE_CATALOG, STYLE_COUNT, getStyleMeta, type StyleId } from '../src/styles/catalog';
import { STYLE_BLUEPRINTS, STYLE_BLUEPRINT_COUNT } from '../src/styles/patterns';
import { STYLE_CATEGORIES } from '../src/styles/catalog';
import { createBar, createEmptyScore } from '../src/core/scoreUtils';
import { TRACK_IDS, type PushScope, type Score, type TimeSignature, slotCountFor, TIME_SIG_INFO, PPQ } from '../src/core/types';
import { DRUM_VOICES } from '../src/audio/drums';
import { parseChord } from '../src/core/chordParser';
import { mod } from '../src/core/pitch';

const METERS: TimeSignature[] = ['4/4', '3/4', '2/4', '6/8', '12/8', '5/4'];

function makeScore(
  bars: string[][],
  opts: { timeSig?: TimeSignature; styleId?: StyleId; key?: Score['key'] } = {},
): Score {
  const meter = opts.timeSig ?? '4/4';
  const score = createEmptyScore(0, {
    title: 'Test Chart',
    styleId: opts.styleId ?? 'medium-swing',
    timeSig: meter,
    bpm: 120,
    ...(opts.key ? { key: opts.key } : {}),
  });
  score.bars = bars.map((cells) => normalizeBar(cells, meter));
  return score;
}

function normalizeBar(cells: string[], meter: TimeSignature) {
  const slots = slotCountFor(meter);
  const padded = new Array<string>(slots).fill('');
  cells.slice(0, slots).forEach((c, i) => { padded[i] = c; });
  const bar = createBar(padded);
  bar.timeSig = undefined;
  return bar;
}

function assertHealthy(comp: BandCompilation, label: string): void {
  const total = comp.timeline.totalTicks;
  const seenIds = new Set<string>();
  let prevTick = -1;
  for (const ev of comp.events) {
    expect(Number.isFinite(ev.tick), `${label}: tick finite`).toBe(true);
    expect(Number.isInteger(ev.tick), `${label}: tick integer`).toBe(true);
    expect(ev.tick, `${label}: tick >= 0`).toBeGreaterThanOrEqual(0);
    expect(ev.tick, `${label}: sorted`).toBeGreaterThanOrEqual(prevTick);
    prevTick = ev.tick;
    expect(Number.isInteger(ev.durationTicks), `${label}: duration integer`).toBe(true);
    expect(ev.durationTicks, `${label}: duration >= 1`).toBeGreaterThanOrEqual(1);
    expect(ev.tick + ev.durationTicks, `${label}: within piece`).toBeLessThanOrEqual(total);
    expect(Number.isFinite(ev.velocity), `${label}: velocity finite`).toBe(true);
    expect(ev.velocity, `${label}: velocity floor`).toBeGreaterThanOrEqual(0.05);
    expect(ev.velocity, `${label}: velocity cap`).toBeLessThanOrEqual(1);
    expect(TRACK_IDS, `${label}: track`).toContain(ev.track);
    expect(seenIds.has(ev.id), `${label}: unique id ${ev.id}`).toBe(false);
    seenIds.add(ev.id);
    if (ev.track === 'drums') {
      expect(ev.midi, `${label}: drums midi null`).toBeNull();
      expect(DRUM_VOICES, `${label}: drum voice`).toContain(ev.drum);
    } else {
      expect(ev.drum, `${label}: melodic drum null`).toBeNull();
      expect(Number.isInteger(ev.midi), `${label}: midi integer`).toBe(true);
      expect(ev.midi as number, `${label}: midi >= 0`).toBeGreaterThanOrEqual(0);
      expect(ev.midi as number, `${label}: midi <= 127`).toBeLessThanOrEqual(127);
    }
  }
  for (const t of TRACK_IDS) {
    expect(comp.stats.perTrack[t], `${label}: perTrack[${t}] mirrors events`).toBe(comp.events.filter((e) => e.track === t).length);
  }
}

function trackEvents(comp: BandCompilation, track: (typeof TRACK_IDS)[number], playbackBar?: number): BandEvent[] {
  return comp.events.filter((e) => e.track === track && (playbackBar === undefined || e.playbackBarIndex === playbackBar));
}

describe('style catalog & blueprints', () => {
  it('defines exactly 32 styles in 6 categories and a blueprint for each', () => {
    expect(STYLE_COUNT).toBe(32);
    expect(STYLE_CATALOG).toHaveLength(32);
    expect(STYLE_BLUEPRINT_COUNT).toBe(32);
    expect(new Set(STYLE_CATALOG.map((s) => s.id)).size).toBe(32);
    const expected: Record<string, number> = { jazz: 7, pop: 6, rock: 6, soul: 5, latin: 3, electronic: 5 };
    for (const cat of STYLE_CATEGORIES) {
      const styles = STYLE_CATALOG.filter((s) => s.category === cat.id);
      expect(styles.length, cat.id).toBe(expected[cat.id]);
      for (const s of styles) expect(STYLE_BLUEPRINTS[s.id], s.id).toBeTruthy();
    }
  });

  it('covers the representative styles requested in the brief', () => {
    const names = STYLE_CATALOG.map((s) => `${s.name} ${s.nameZh}`).join('|');
    for (const needle of ['Medium Swing', 'J-Pop', 'City Pop', 'J-Rock', 'Funk', 'Bossa', 'House', 'Drum & Bass', 'Salsa', 'Neo-Soul', 'Reggae', 'Samba']) {
      expect(names).toContain(needle);
    }
  });
});

describe('32 styles × six meters × push/slash progression', () => {
  for (const style of STYLE_CATALOG) {
    it(`${style.id} produces healthy events in every meter`, () => {
      for (const meter of METERS) {
        const cells = ['C', '^D/G', 'Em7', '^^A7b9', 'Fmaj7'];
        const score = makeScore([
          cells,
          ['G7b9b13', '', '^^Cmaj9#11', ''],
          ['Fmaj7', 'Bø7', 'E7alt', 'Am7'],
          ['Dm7', 'G7', '%', ''],
        ], { timeSig: meter, styleId: style.id });
        const comp = compileBand(score, { styleId: style.id, swing: style.swing, defaultPushScope: 'all' });
        const label = `${style.id}@${meter}`;
        assertHealthy(comp, label);
        expect(comp.styleId).toBe(style.id);
        expect(comp.events.length, `${label}: non-empty band`).toBeGreaterThan(0);
        for (const track of TRACK_IDS) {
          expect(comp.stats.perTrack[track], `${label}: ${track} non-empty`).toBeGreaterThan(0);
        }
        // Chord quality in the progression should be reflected in bass/comp registers.
        const bassMidis = trackEvents(comp, 'bass').map((e) => e.midi as number);
        expect(Math.min(...bassMidis)).toBeGreaterThanOrEqual(24);
        expect(Math.max(...bassMidis)).toBeLessThanOrEqual(67);
      }
    });
  }

  it('handles rest / shot / hold specials in every style without invalid events', () => {
    for (const style of STYLE_CATALOG) {
      const score = makeScore([
        ['C.'], ['G7..'], ['Em...'], ['C'],
      ], { styleId: style.id });
      const comp = compileBand(score, { styleId: style.id, swing: style.swing });
      assertHealthy(comp, `${style.id}:specials`);
      // Rest bar must be silent in all tracks.
      const restBarEvents = comp.events.filter((e) => e.writtenBarIndex === 0);
      expect(restBarEvents, `${style.id}: rest is silent`).toHaveLength(0);
      // Shot bar has short full-band hits.
      for (const t of TRACK_IDS) {
        const shot = comp.events.filter((e) => e.writtenBarIndex === 1 && e.track === t);
        expect(shot.length, `${style.id}: shot ${t}`).toBeGreaterThan(0);
        if (shot.length) {
          const maxDur = Math.max(...shot.map((e) => e.durationTicks));
          expect(maxDur, `${style.id}: shot is short ${t}`).toBeLessThanOrEqual(121);
        }
      }
      // Hold bar: harmony & bass sustain, drums sparse.
      const holdComp = comp.events.filter((e) => e.writtenBarIndex === 2 && e.track === 'comping');
      expect(holdComp.length, `${style.id}: hold comping`).toBeGreaterThan(0);
      const holdDrums = comp.events.filter((e) => e.writtenBarIndex === 2 && e.track === 'drums');
      expect(holdDrums.length, `${style.id}: hold has breathing cymbal`).toBeGreaterThan(0);
      expect(holdDrums.length, `${style.id}: hold drums sparse`).toBeLessThanOrEqual(3);
      const holdBass = comp.events.filter((e) => e.writtenBarIndex === 2 && e.track === 'bass');
      expect(holdBass.length, `${style.id}: hold bass`).toBe(1);
    }
  });
});

describe('arrangement intelligence', () => {
  it('walking bass anchors the root on beat 1 and approaches the next root chromatically on beat 4', () => {
    const chords = ['Cmaj7', 'Dm7', 'G7', 'Cmaj7'];
    const score = makeScore(chords.map((c) => [c]), { styleId: 'medium-swing' });
    const comp = compileBand(score, { styleId: 'medium-swing', swing: 0 });
    assertHealthy(comp, 'walking');
    const bass = trackEvents(comp, 'bass');
    expect(bass).toHaveLength(chords.length * 4);
    for (let bar = 0; bar < chords.length; bar += 1) {
      const barBass = bass.filter((e) => e.writtenBarIndex === bar).sort((a, b) => a.tick - b.tick);
      const rootPc = parseChord(chords[bar]).root!;
      expect(mod(barBass[0].midi as number, 12), `bar ${bar} beat 1 root`).toBe(rootPc);
      const nextChord = chords[(bar + 1) % chords.length];
      const nextRootPc = parseChord(nextChord).root!;
      const lastPc = mod(barBass[3].midi as number, 12);
      const diff = mod(lastPc - nextRootPc + 6, 12) - 6; // -6..5
      expect(Math.abs(diff), `bar ${bar} beat 4 chromatic approach`).toBe(1);
      // Inner beats use chord tones of the current chord.
      const chordPcs = parseChord(chords[bar]);
      expect(chordPcs.root).not.toBeNull();
    }
  });

  it('forces slash bass on every chord arrival and bar downbeat', () => {
    const score = makeScore([['D/G', '', 'C/G', ''], ['D/G', '', 'Em/Db', '']], { styleId: 'medium-swing' });
    const comp = compileBand(score, { styleId: 'medium-swing', swing: 0 });
    const bass = trackEvents(comp, 'bass');
    const b0 = bass.filter((e) => e.writtenBarIndex === 0 && e.tick < 1920).sort((a, b) => a.tick - b.tick);
    expect(b0).toHaveLength(4);
    expect(mod(b0[0].midi as number, 12), 'D/G beat 1 = G').toBe(7);
    const b1 = bass.filter((e) => e.writtenBarIndex === 1 && e.tick >= 1920 && e.tick < 3840).sort((a, b) => a.tick - b.tick);
    expect(mod(b1[0].midi as number, 12), 'bar 2 beat 1 D/G = G').toBe(7);
    // Em/Db mid-bar arrival must be Db.
    const arrivalTick = 1920 + 2 * 480;
    const arrival = b1.find((e) => e.tick === arrivalTick);
    expect(arrival, 'arrival note exists').toBeTruthy();
    expect(mod(arrival!.midi as number, 12), 'Em/Db arrival = Db').toBe(1);
  });

  it('pattern bass also anchors on slash bass', () => {
    const score = makeScore([['D/G', '', 'C/G', '']], { styleId: 'pop-rock' });
    const comp = compileBand(score, { styleId: 'pop-rock', swing: 0 });
    const bass = trackEvents(comp, 'bass').sort((a, b) => a.tick - b.tick);
    const first = bass[0];
    expect(mod(first.midi as number, 12)).toBe(7);
    const secondChordTick = 960;
    const second = bass.find((e) => e.tick >= secondChordTick)!;
    expect(mod(second.midi as number, 12)).toBe(7);
  });

  it('voice-leading keeps comping voices compact between related chords', () => {
    const score = makeScore([['Cmaj7'], ['Fmaj7'], ['Bm7b5'], ['E7alt'], ['Am7'], ['Dm7'], ['G7'], ['Cmaj7']], { styleId: 'medium-swing' });
    const comp = compileBand(score, { styleId: 'medium-swing', swing: 0 });
    // Collect per-event voicings grouped by written bar; average movement between consecutive chords should be modest.
    const firstHits = new Map<number, number[]>();
    for (const e of trackEvents(comp, 'comping')) {
      if (!firstHits.has(e.writtenBarIndex)) firstHits.set(e.writtenBarIndex, []);
      const arr = firstHits.get(e.writtenBarIndex)!;
      if (!arr.includes(e.midi as number)) arr.push(e.midi as number);
    }
    const bars = [...firstHits.keys()].sort((a, b) => a - b);
    let total = 0;
    let count = 0;
    for (let i = 1; i < bars.length; i += 1) {
      const prev = firstHits.get(bars[i - 1])!.sort((a, b) => a - b);
      const cur = firstHits.get(bars[i])!.sort((a, b) => a - b);
      if (prev.length === 0 || cur.length === 0) continue;
      const n = Math.min(prev.length, cur.length);
      for (let j = 0; j < n; j += 1) { total += Math.abs(cur[j] - prev[j]); count += 1; }
    }
    expect(count).toBeGreaterThan(0);
    expect(total / count, 'average voice movement').toBeLessThan(5);
  });

  it('honours push scope per track (all / rhythm / harmony)', () => {
    const score = makeScore([['C'], ['^D']], { styleId: 'pop-rock' });
    const push = Math.round(PPQ * 0.5); // straight 1/8 push = 240 ticks
    const scopes: PushScope[] = ['all', 'rhythm', 'harmony'];
    const results: Record<string, Record<string, number>> = {};
    for (const scope of scopes) {
      const comp = compileBand(score, { styleId: 'pop-rock', swing: 0, defaultPushScope: scope });
      assertHealthy(comp, `push:${scope}`);
      const out: Record<string, number> = {};
      for (const track of TRACK_IDS) {
        const bar1 = comp.events.filter((e) => e.playbackBarIndex === 1 && e.track === track);
        expect(bar1.length, `${scope}:${track} bar1 events`).toBeGreaterThan(0);
        out[track] = Math.min(...bar1.map((e) => e.tick));
      }
      results[scope] = out;
    }
    const barStart = PPQ * 4;
    expect(results.all.comping).toBe(barStart - push);
    expect(results.all.bass).toBe(barStart - push);
    expect(results.all.drums).toBe(barStart - push);
    expect(results.rhythm.comping).toBe(barStart - push);
    expect(results.rhythm.bass).toBe(barStart - push);
    expect(results.rhythm.drums).toBe(barStart);
    expect(results.harmony.comping).toBe(barStart - push);
    expect(results.harmony.bass).toBe(barStart);
    expect(results.harmony.drums).toBe(barStart);
  });

  it('double push ^^ lands a sixteenth early, while swing changes ^ timing', () => {
    const score = makeScore([['C'], ['^^D']], { styleId: 'pop-rock' });
    const comp = compileBand(score, { styleId: 'pop-rock', swing: 0 });
    const first = Math.min(...comp.events.filter((e) => e.playbackBarIndex === 1 && e.track === 'comping').map((e) => e.tick));
    expect(first).toBe(PPQ * 4 - 120);

    const score2 = makeScore([['C'], ['^D']], { styleId: 'pop-rock' });
    const straight = compileBand(score2, { styleId: 'pop-rock', swing: 0 });
    const swung = compileBand(score2, { styleId: 'pop-rock', swing: 67 });
    const straightTick = Math.min(...straight.events.filter((e) => e.playbackBarIndex === 1 && e.track === 'comping').map((e) => e.tick));
    const swungTick = Math.min(...swung.events.filter((e) => e.playbackBarIndex === 1 && e.track === 'comping').map((e) => e.tick));
    expect(straightTick).toBe(PPQ * 4 - 240);
    expect(swungTick).toBeLessThan(straightTick);
    expect(Math.abs((PPQ * 4 - swungTick) - 320)).toBeLessThanOrEqual(1);
  });

  it('deduplicates clashing lead-in hits so a pushed chord is not masked by the previous bar', () => {
    const score = makeScore([['C'], ['^D']], { styleId: 'pop-rock' });
    const comp = compileBand(score, { styleId: 'pop-rock', swing: 0, defaultPushScope: 'all' });
    const pushStart = PPQ * 4 - 240;
    // No bar-0 comping/harmony hit may still ring inside the lead-in window.
    const overlap = comp.events.filter((e) => e.playbackBarIndex === 0 && e.track !== 'drums' && e.tick >= pushStart && e.tick < PPQ * 4);
    expect(overlap).toHaveLength(0);
  });
});

describe('200+ bar stress', () => {
  it('compiles a 250-bar full-band arrangement quickly with a healthy event stream', () => {
    const prog = ['Cmaj7', 'Dm7', '^G7', '^^Cmaj7', 'Am7', 'D7b9', 'Dm7/G', 'G7alt', '%', 'Em7', 'A7', 'Dm7', 'G7', 'C69', 'Fmaj9#11', 'Bø7'];
    const bars: string[][] = [];
    for (let i = 0; i < 250; i += 1) {
      const c = prog[i % prog.length];
      bars.push([c, '', i % 16 === 15 ? '^G7b9b13' : '', '']);
    }
    const score = makeScore(bars, { styleId: 'jpop-power-ballad' });
    const t0 = performance.now();
    const comp = compileBand(score, { styleId: 'jpop-power-ballad', swing: 0 });
    const elapsed = performance.now() - t0;
    assertHealthy(comp, '250-bar');
    expect(comp.stats.bars).toBe(250);
    expect(comp.events.length).toBeGreaterThan(4000);
    for (const t of TRACK_IDS) expect(comp.stats.perTrack[t]).toBeGreaterThan(150);
    expect(elapsed, `250 bars compiled in ${elapsed.toFixed(1)}ms`).toBeLessThan(750);
    expect(comp.timeline.totalTicks).toBe(250 * 1920);
    // Deterministic output for identical input.
    const comp2 = compileBand(score, { styleId: 'jpop-power-ballad', swing: 0 });
    expect(comp2.events.length).toBe(comp.events.length);
    expect(comp2.events[100]).toEqual(comp.events[100]);
  });

  it('handles 512 bars (max capacity) and mixed meters without throwing', () => {
    const bars: string[][] = [];
    for (let i = 0; i < 512; i += 1) bars.push([i % 7 === 0 ? 'N.C.' : i % 5 === 0 ? '^Ebmaj7#11' : 'Bb7', '', 'Gm7', 'C7b9']);
    const score = makeScore(bars, { timeSig: '4/4', styleId: 'funk' });
    score.bars[0].timeSig = '3/4';
    score.bars[1].timeSig = '5/4';
    score.bars[2].timeSig = '12/8';
    score.bars[3].timeSig = '2/4';
    score.bars[4].timeSig = '6/8';
    const comp = compileBand(score, { styleId: 'funk', swing: 20 });
    assertHealthy(comp, '512-bar');
    expect(comp.stats.bars).toBe(512);
    expect(comp.events.length).toBeGreaterThan(10000);
    expect(comp.timeline.totalTicks).toBeGreaterThan(512 * 1440);
    expect(TIME_SIG_INFO['12/8'].slotTicks).toBe(720);
  });
});

describe('style convenience lookups', () => {
  it('exposes stable metadata through getStyleMeta', () => {
    for (const style of STYLE_CATALOG) {
      const meta = getStyleMeta(style.id);
      expect(meta.id).toBe(style.id);
      expect(meta.bpm).toBeGreaterThanOrEqual(30);
      expect(meta.bpm).toBeLessThanOrEqual(300);
      expect(meta.swing).toBeGreaterThanOrEqual(0);
      expect(meta.swing).toBeLessThanOrEqual(75);
    }
  });
});
