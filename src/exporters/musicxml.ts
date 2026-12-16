/**
 * MusicXML 4.0 Partwise exporter (chord chart with slash notation).
 *
 * - Standard <harmony> elements: <root>, <kind>, <bass> and <degree> for every
 *   altered / added colour tone.
 * - Slash notation (unpitched B4 noteheads with <notehead>slash</notehead>),
 *   time signatures, key, tempo, barlines, repeats, endings and rehearsal marks.
 * - No <!DOCTYPE> / remote DTD, so MuseScore, Dorico, Sibelius, Band-in-a-Box
 *   and JJazzLab can open the file offline without network fetches.
 */
import { parseChord, type ChordAlteration, type ParsedChord } from '../core/chordParser';
import { clamp, keySignatureAccidentals, type AccidentalPreference } from '../core/pitch';
import { slotCountFor, timeSigInfo, type Score, type TimeSignature } from '../core/types';
import { transposeKey } from '../core/transposer';
import { APP_EXPORT_NAME, APP_VERSION } from './constants';
import { sanitizeFilename, stripChordModifiers, transposedScoreForExport } from './common';

export interface MusicXmlOptions {
  keyOffset?: number;
  spelling?: AccidentalPreference;
}

/** Escape text for XML 1.0 and remove code points that are illegal in XML. */
export function xmlEscape(value: string): string {
  return String(value ?? '')
    // Illegal XML 1.0 control characters + non-characters.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function splitSpelling(spelling: string, pc: number): { step: string; alter: number } {
  const m = /^([A-Ga-g])([#b]*)$/.exec((spelling || '').trim());
  if (m) {
    let alter = 0;
    for (const ch of m[2]) alter += ch === '#' ? 1 : ch === 'b' ? -1 : 0;
    return { step: m[1].toUpperCase(), alter };
  }
  const fallback = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'][((pc % 12) + 12) % 12];
  const [, step, acc] = /^([A-G])([#b]?)$/.exec(fallback) ?? ['C', 'C', ''];
  return { step, alter: acc === '#' ? 1 : acc === 'b' ? -1 : 0 };
}

function pitchElement(tag: 'root' | 'bass', spelling: string, pc: number): string {
  const { step, alter } = splitSpelling(spelling, pc);
  const alterXml = alter !== 0 ? `<${tag}-alter>${alter}</${tag}-alter>` : '';
  return `<${tag}><${tag}-step>${step}</${tag}-step>${alterXml}</${tag}>`;
}

interface KindInfo {
  kind: string;
  suffix: string;
}

function kindInfo(chord: ParsedChord, base: string): KindInfo {
  const ext = new Set(chord.extensions);
  const has = (n: number) => ext.has(n);
  const major7 = chord.major7th;
  const triple = (has(13) ? 13 : has(11) ? 11 : has(9) ? 9 : 0);
  // 6/9 chords have extensions [6, 9] but no seventh: treat as a sixth kind + added 9th degree.
  const sixNine = has(6) && has(9) && !has(7) && !has(11) && !has(13);
  let kind = 'major';
  switch (chord.quality) {
    case 'min':
      if (sixNine) kind = 'minor-sixth';
      else if (major7) kind = 'major-minor';
      else if (has(13)) kind = 'minor-13th';
      else if (has(11)) kind = 'minor-11th';
      else if (has(9)) kind = 'minor-ninth';
      else if (has(7)) kind = 'minor-seventh';
      else if (has(6)) kind = 'minor-sixth';
      else kind = 'minor';
      break;
    case 'dim':
      kind = has(7) ? 'diminished-seventh' : 'diminished';
      break;
    case 'aug':
      kind = 'augmented';
      break;
    case 'halfdim':
      kind = 'half-diminished';
      break;
    case 'sus2':
      kind = 'suspended-second';
      break;
    case 'sus4':
      kind = 'suspended-fourth';
      break;
    case 'power':
      kind = 'power';
      break;
    case 'maj':
    default:
      if (sixNine) kind = 'major-sixth';
      else if (major7) {
        if (has(13)) kind = 'major-13th';
        else if (has(11)) kind = 'major-11th';
        else if (has(9)) kind = 'major-ninth';
        else kind = 'major-seventh';
      } else if (has(13)) kind = 'dominant-13th';
      else if (has(11)) kind = 'dominant-11th';
      else if (has(9)) kind = 'dominant-ninth';
      else if (has(7)) kind = 'dominant';
      else if (has(6)) kind = 'major-sixth';
      else kind = 'major';
      break;
  }
  let suffix = base;
  if (chord.rootSpelling && suffix.startsWith(chord.rootSpelling)) suffix = suffix.slice(chord.rootSpelling.length);
  suffix = suffix.split('/')[0];
  // Sanity: when the canonical string does not start with the spelled root (e.g. unicode input) strip heuristically.
  if (suffix === base) {
    const slash = suffix.indexOf('/');
    if (slash > 0) suffix = suffix.slice(0, slash);
    suffix = suffix.slice(1);
  }
  void triple;
  return { kind, suffix };
}

interface Degree {
  value: number;
  alter: number;
  type: 'add' | 'alter';
}

const ALTERATION_DEGREES: Record<ChordAlteration, Degree[]> = {
  b5: [{ value: 5, alter: -1, type: 'add' }],
  '#5': [{ value: 5, alter: 1, type: 'add' }],
  b9: [{ value: 9, alter: -1, type: 'add' }],
  '#9': [{ value: 9, alter: 1, type: 'add' }],
  '#11': [{ value: 11, alter: 1, type: 'add' }],
  b13: [{ value: 13, alter: -1, type: 'add' }],
  alt: [
    { value: 9, alter: -1, type: 'add' },
    { value: 9, alter: 1, type: 'add' },
    { value: 5, alter: -1, type: 'add' },
    { value: 13, alter: -1, type: 'add' },
  ],
};

function collectDegrees(chord: ParsedChord): Degree[] {
  const ext = new Set(chord.extensions);
  const out: Degree[] = [];
  const add = (d: Degree) => {
    if (!out.some((x) => x.value === d.value && x.alter === d.alter)) out.push(d);
  };
  // Alterations are explicit colour tones.
  for (const a of chord.alterations) ALTERATION_DEGREES[a]?.forEach(add);
  // Added tones (9, 11, 13) not already implied by the kind.
  const kindImplies: Record<string, number[]> = {
    'major-ninth': [9], 'major-11th': [9, 11], 'major-13th': [9, 11, 13],
    'minor-ninth': [9], 'minor-11th': [9, 11], 'minor-13th': [9, 11, 13],
    'dominant-ninth': [9], 'dominant-11th': [9, 11], 'dominant-13th': [9, 11, 13],
  };
  void kindImplies;
  // 6/9: sixth kind plus an added ninth.
  if (ext.has(6) && ext.has(9) && !ext.has(7) && !ext.has(11) && !ext.has(13)) add({ value: 9, alter: 0, type: 'add' });
  // 7sus4: suspended-fourth kind plus a minor seventh.
  if (chord.quality === 'sus4' && ext.has(7)) add({ value: 7, alter: -1, type: 'add' });
  for (const n of chord.added) {
    if (n === 9 || n === 11 || n === 13) add({ value: n, alter: 0, type: 'add' });
  }
  // Extensions that the selected kind does NOT already imply (e.g. 9 over a major-sixth).
  const impliedByKind: Record<string, number[]> = {
    major: [], minor: [], diminished: [], augmented: [], 'half-diminished': [], power: [], 'suspended-second': [], 'suspended-fourth': [],
    'major-seventh': [7], 'minor-seventh': [7], dominant: [7], 'major-minor': [7], 'diminished-seventh': [7],
    'major-sixth': [6], 'minor-sixth': [6],
    'major-ninth': [7, 9], 'major-11th': [7, 9, 11], 'major-13th': [7, 9, 11, 13],
    'minor-ninth': [7, 9], 'minor-11th': [7, 9, 11], 'minor-13th': [7, 9, 11, 13],
    'dominant-ninth': [7, 9], 'dominant-11th': [7, 9, 11], 'dominant-13th': [7, 9, 11, 13],
  };
  void impliedByKind;
  return out;
}

function buildHarmonyXml(chord: ParsedChord, base: string): string {
  const { kind, suffix } = kindInfo(chord, base);
  const rootPc = chord.root ?? 0;
  const root = pitchElement('root', chord.rootSpelling, rootPc);
  const kindAttr = suffix ? ` text="${xmlEscape(suffix)}"` : '';
  const kindXml = `<kind${kindAttr} use-symbols="no">${kind}</kind>`;
  const bassXml = chord.bass !== null && chord.bassSpelling
    ? pitchElement('bass', chord.bassSpelling, chord.bass)
    : '';
  // Degrees for alterations / added tones not implied by the kind.
  const implied = new Set<string>();
  const impliedMap: Record<string, Degree[]> = {
    'major-ninth': [{ value: 9, alter: 0, type: 'add' }],
    'major-11th': [{ value: 9, alter: 0, type: 'add' }, { value: 11, alter: 0, type: 'add' }],
    'major-13th': [{ value: 9, alter: 0, type: 'add' }, { value: 11, alter: 0, type: 'add' }, { value: 13, alter: 0, type: 'add' }],
    'minor-ninth': [{ value: 9, alter: 0, type: 'add' }],
    'minor-11th': [{ value: 9, alter: 0, type: 'add' }, { value: 11, alter: 0, type: 'add' }],
    'minor-13th': [{ value: 9, alter: 0, type: 'add' }, { value: 11, alter: 0, type: 'add' }, { value: 13, alter: 0, type: 'add' }],
    'dominant-ninth': [{ value: 9, alter: 0, type: 'add' }],
    'dominant-11th': [{ value: 9, alter: 0, type: 'add' }, { value: 11, alter: 0, type: 'add' }],
    'dominant-13th': [{ value: 9, alter: 0, type: 'add' }, { value: 11, alter: 0, type: 'add' }, { value: 13, alter: 0, type: 'add' }],
  };
  for (const d of impliedMap[kind] ?? []) implied.add(`${d.value}:${d.alter}`);
  const degrees = collectDegrees(chord).filter((d) => d.type === 'add');
  const degreeXml = degrees
    .filter((d) => !implied.has(`${d.value}:${d.alter}`))
    .slice(0, 8)
    .map((d) => `<degree><degree-value>${d.value}</degree-value><degree-alter>${d.alter}</degree-alter><degree-type>add</degree-type></degree>`)
    .join('');
  return `<harmony>${root}${kindXml}${bassXml}${degreeXml}</harmony>`;
}

function slashNoteXml(slotTicks: number): string {
  const dottedQuarter = slotTicks === 720;
  let type = 'quarter';
  if (slotTicks === 1920) type = 'whole';
  else if (slotTicks === 960) type = 'half';
  else if (slotTicks === 480 || dottedQuarter) type = 'quarter';
  else if (slotTicks === 240) type = 'eighth';
  else if (slotTicks === 120) type = '16th';
  const dot = dottedQuarter ? '<dot/>' : '';
  return `<note><unpitched><display-step>B</display-step><display-octave>4</display-octave></unpitched><duration>${slotTicks}</duration><voice>1</voice><type>${type}</type>${dot}<stem>none</stem><notehead>slash</notehead></note>`;
}

function sectionLabel(section: string): string {
  return section;
}

function timeSigXml(ts: TimeSignature): string {
  const [beats, beatType] = ts.split('/');
  return `<time><beats>${parseInt(beats, 10)}</beats><beat-type>${parseInt(beatType, 10)}</beat-type></time>`;
}

/** Export a full Partwise MusicXML 4.0 document for the chart. */
export function exportMusicXml(score: Score, options: MusicXmlOptions = {}): string {
  const keyOffset = options.keyOffset ?? 0;
  const s = transposedScoreForExport(score, keyOffset, options.spelling ?? 'auto');
  const soundingKey = transposeKey(score.key, keyOffset);
  const globalTs: TimeSignature = s.timeSig;
  const totalBars = s.bars.length;
  const xml: string[] = [];
  xml.push('<?xml version="1.0" encoding="UTF-8"?>');
  xml.push('<score-partwise version="4.0">');
  xml.push(`  <work><work-title>${xmlEscape(s.title || 'Untitled')}</work-title></work>`);
  xml.push('  <identification>');
  if (s.composer.trim()) xml.push(`    <creator type="composer">${xmlEscape(s.composer)}</creator>`);
  xml.push(`    <encoding><software>${xmlEscape(APP_EXPORT_NAME)} ${APP_VERSION}</software><encoding-date>${new Date().toISOString().slice(0, 10)}</encoding-date></encoding>`);
  xml.push('  </identification>');
  xml.push('  <part-list><score-part id="P1"><part-name>Chord Chart</part-name><part-abbreviation>Chords</part-abbreviation></score-part></part-list>');
  xml.push('  <part id="P1">');

  let prevTs: TimeSignature | null = null;
  for (let i = 0; i < totalBars; i += 1) {
    const bar = s.bars[i];
    const ts: TimeSignature = bar.timeSig ?? globalTs;
    const slots = slotCountFor(ts);
    const slotTicks = timeSigInfo(ts).slotTicks;
    const next = s.bars[i + 1];
    xml.push(`    <measure number="${i + 1}">`);

    // ── Left barline: endings + repeat start ──
    const endingStart = bar.ending !== undefined && (!s.bars[i - 1] || s.bars[i - 1].ending !== bar.ending);
    if (endingStart || bar.repeatStart) {
      xml.push('      <barline location="left">');
      if (endingStart) xml.push(`        <ending number="${bar.ending}" type="start">${bar.ending}.</ending>`);
      if (bar.repeatStart) {
        xml.push('        <bar-style>heavy-light</bar-style>');
        xml.push('        <repeat direction="forward"/>');
      }
      xml.push('      </barline>');
    }

    // ── Attributes (divisions/key/time/clef on bar 1; time on changes) ──
    if (i === 0) {
      xml.push('      <attributes>');
      xml.push('        <divisions>480</divisions>');
      xml.push(`        <key><fifths>${keySignatureAccidentals(soundingKey.tonic, soundingKey.mode)}</fifths><mode>${soundingKey.mode}</mode></key>`);
      xml.push(`        ${timeSigXml(ts)}`);
      xml.push('        <clef><sign>G</sign><line>2</line></clef>');
      xml.push('      </attributes>');
    } else if (ts !== prevTs) {
      xml.push(`      <attributes>${timeSigXml(ts)}</attributes>`);
    }
    prevTs = ts;

    // ── Tempo (bar 1) ──
    if (i === 0) {
      xml.push(`      <direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${Math.round(clamp(s.bpm, 20, 400))}</per-minute></metronome></direction-type><sound tempo="${s.bpm}"/></direction>`);
    }

    // ── Rehearsal mark / section ──
    if (bar.section) {
      xml.push(`      <direction placement="above"><direction-type><rehearsal>${xmlEscape(sectionLabel(bar.section))}</rehearsal></direction-type></direction>`);
    }

    // ── Slots: harmony + slash note ──
    for (let slot = 0; slot < slots; slot += 1) {
      const cell = (bar.cells[slot] ?? '').trim();
      if (cell) {
        const { base } = stripChordModifiers(cell);
        const parsedMods = (() => { try { return parseChord(cell); } catch { return null; } })();
        if (parsedMods && parsedMods.special === 'repeat') {
          xml.push('      <direction><direction-type><words>%</words></direction-type></direction>');
        } else if (parsedMods && parsedMods.special === 'nc') {
          xml.push('      <harmony><kind text="N.C.">none</kind></harmony>');
        } else if (base) {
          try {
            const chord = parseChord(base);
            if (chord.special === 'nc' || chord.root === null) {
              xml.push('      <harmony><kind text="N.C.">none</kind></harmony>');
            } else if (chord.special === 'none') {
              xml.push(`      ${buildHarmonyXml(chord, base)}`);
            }
          } catch {
            // Unparseable cell: leave as a plain slash beat.
          }
        }
      }
      xml.push(`      ${slashNoteXml(slotTicks)}`);
    }

    // ── Right barline: ending stop / repeat end / final / double ──
    const endingStop = bar.ending !== undefined && (!next || next.ending !== bar.ending);
    const isLast = i === totalBars - 1;
    let barStyle = '';
    if (bar.repeatEnd) barStyle = 'light-heavy';
    else if (bar.barline === 'double') barStyle = 'light-light';
    else if (bar.barline === 'final' || isLast) barStyle = 'light-heavy';
    if (endingStop || bar.repeatEnd || barStyle) {
      xml.push('      <barline location="right">');
      if (endingStop) xml.push(`        <ending number="${bar.ending}" type="stop"/>`);
      if (barStyle) xml.push(`        <bar-style>${barStyle}</bar-style>`);
      if (bar.repeatEnd) xml.push('        <repeat direction="backward"/>');
      xml.push('      </barline>');
    }
    xml.push('    </measure>');
  }
  xml.push('  </part>');
  xml.push('</score-partwise>');
  return `${xml.join('\n')}\n`;
}

export function musicXmlFilename(score: Score): string {
  return `${sanitizeFilename(score.title)}.musicxml`;
}
